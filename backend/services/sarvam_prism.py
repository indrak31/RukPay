"""
Product 6 — Sarvam Prism (Decisions API)
Official endpoint: POST https://api.sarvam.ai/v2/systemone
Model: sarvam-prism (text/JSON state only — never sends images)

Provides calibrated structured purchase assessments for RukPay Decision Engine:
  - needs_review (noul: yes/no probability 0–1)
  - optional_attention (noul: yes/no probability 0–1)
  - decision (choice: proceed_after_review | review_optional | consider_pause | insufficient_info)
  - urgency_score (score: 0–4 ordered scale)
"""

from __future__ import annotations

import os
from typing import Any, Dict, Optional

import httpx

from billing import format_inr
from core.errors import SarvamInvalidOutputError
from core.http import SARVAM_BASE, post_with_key_fallback, raise_safe_http_error
from core.privacy import redact_sensitive_text

DEFAULT_PRISM_MODEL = "sarvam-prism"

DECISION_OPTIONS = {
    "proceed_after_review": "The order fits the budget, fees are clear, and no optional extras need attention.",
    "review_optional": "Confirmed optional add-ons are inflating the total and deserve review before paying.",
    "consider_pause": "The order exceeds the budget or carries high extra charges; a voluntary cooldown pause may help.",
    "insufficient_info": "Critical cart totals, subtotal, or budget information are missing or conflicting.",
}

DECISION_LABELS = {
    "proceed_after_review": "Proceed after review",
    "review_optional": "Review optional expenses",
    "consider_pause": "Consider a pause",
    "insufficient_info": "Insufficient information",
}


def validate_prism_response(data: Any) -> Dict[str, Any]:
    """Validate Decisions API response probabilities & ranges strictly."""
    if not isinstance(data, dict):
        raise SarvamInvalidOutputError("Prism response was not a JSON object.")
    answers = data.get("answers")
    if not isinstance(answers, dict):
        raise SarvamInvalidOutputError("Prism response missing 'answers' object.")

    def _prob(val: Any, name: str) -> float:
        if isinstance(val, bool) or not isinstance(val, (int, float)):
            raise SarvamInvalidOutputError(f"Prism missing numeric value for {name}.")
        f = float(val)
        if not (0.0 <= f <= 1.0):
            raise SarvamInvalidOutputError(f"Prism probability for {name} outside 0–1.")
        return round(f, 4)

    decision_raw = answers.get("decision")
    if not isinstance(decision_raw, dict) or decision_raw.get("type") != "choice":
        raise SarvamInvalidOutputError("Prism missing 'decision' choice answer.")
    chosen = str(decision_raw.get("choice") or "")
    if chosen not in DECISION_OPTIONS:
        raise SarvamInvalidOutputError(f"Prism returned unknown decision option: {chosen}")
    probs_raw = decision_raw.get("probabilities")
    if not isinstance(probs_raw, dict):
        raise SarvamInvalidOutputError("Prism missing decision probabilities map.")
    probs = {k: _prob(probs_raw[k], f"decision.{k}") for k in DECISION_OPTIONS if k in probs_raw}
    confidence = _prob(decision_raw.get("confidence", 0.0), "decision.confidence")

    needs_review_raw = answers.get("needs_review") or {}
    optional_raw = answers.get("optional_attention") or {}
    pause_raw = answers.get("cooldown_helpful") or {}
    score_raw = answers.get("review_priority") or {}

    needs_review = _prob(needs_review_raw.get("noul", 0.0), "needs_review.noul")
    optional_attention = _prob(optional_raw.get("noul", 0.0), "optional_attention.noul")
    cooldown_helpful = _prob(pause_raw.get("noul", 0.0), "cooldown_helpful.noul")

    priority_score = None
    priority_legend = None
    if isinstance(score_raw, dict) and isinstance(score_raw.get("score"), (int, float)) and not isinstance(score_raw.get("score"), bool):
        priority_score = round(float(score_raw["score"]), 2)
        priority_legend = score_raw.get("legend")

    usage = data.get("usage") if isinstance(data.get("usage"), dict) else {}
    return {
        "model": str(data.get("model") or DEFAULT_PRISM_MODEL),
        "decision": chosen,
        "decision_label": DECISION_LABELS[chosen],
        "confidence": confidence,
        "probabilities": probs,
        "needs_review_probability": needs_review,
        "optional_attention_probability": optional_attention,
        "cooldown_helpful_probability": cooldown_helpful,
        "review_priority_score": priority_score,
        "review_priority_legend": priority_legend,
        "usage": {
            "input_tokens": int(usage.get("input_tokens") or 0),
            "output_tokens": int(usage.get("output_tokens") or 0),
        },
        "note": "Model probabilities represent estimated likelihoods, not guaranteed future financial outcomes.",
    }


async def assess_purchase_with_prism(
    *,
    breakdown: Dict[str, Any],
    intention: Optional[str] = None,
    hour_local: int = 12,
    data_complete: bool = True,
    model: Optional[str] = None,
) -> Dict[str, Any]:
    """Call POST /v2/systemone with sarvam-prism using a validated paise breakdown."""
    target_model = model or os.getenv("SARVAM_PRISM_MODEL", DEFAULT_PRISM_MODEL)
    state_obj: Dict[str, Any] = {
        "merchant": breakdown["merchant"],
        "items_subtotal": format_inr(breakdown["items_subtotal_paise"], include_symbol=False),
        "mandatory_charges": format_inr(breakdown["required_charges_paise"], include_symbol=False),
        "taxes": format_inr(breakdown["taxes_paise"], include_symbol=False),
        "discounts": format_inr(breakdown["discounts_paise"], include_symbol=False),
        "confirmed_optional_expenses": format_inr(breakdown["removable_paise"], include_symbol=False),
        "total_optional_selected": format_inr(breakdown["optional_selected_paise"], include_symbol=False),
        "final_payable_total": format_inr(breakdown["total_before_paise"], include_symbol=False),
        "revised_total_without_default_optional": format_inr(breakdown["total_after_paise"], include_symbol=False),
        "unclassified_difference": format_inr(breakdown["unclassified_diff_paise"], include_symbol=False),
        "local_hour_24h": hour_local,
        "data_complete": bool(data_complete and not breakdown.get("total_missing")),
    }
    if breakdown.get("budget"):
        b = breakdown["budget"]
        state_obj["shopping_budget"] = format_inr(b["limit_paise"], include_symbol=False)
        state_obj["under_budget_before_removal"] = b["under_before"]
        state_obj["under_budget_after_removal"] = b["under_after"]
        state_obj["budget_difference_before"] = format_inr(b["before_delta_paise"], include_symbol=False)
    if intention:
        state_obj["user_purchase_intention"] = redact_sensitive_text(intention, max_len=300)

    payload = {
        "model": target_model,
        "state": state_obj,
        "questions": {
            "decision": {
                "type": "choice",
                "instructions": "Select the most helpful, non-judgemental action for this Indian shopper before they pay.",
                "criteria": DECISION_OPTIONS,
            },
            "needs_review": {
                "type": "noul",
                "instructions": "Does this checkout bill deserve closer review before completing payment?",
                "criteria": {
                    "true": "Fees, budget overrun, optional extras, or incomplete totals merit review.",
                    "false": "Clean bill within budget with no notable extra or optional charges.",
                },
            },
            "optional_attention": {
                "type": "noul",
                "instructions": "Are confirmed optional add-ons a meaningful part of the extra cost here?",
                "criteria": {
                    "true": "Confirmed optional add-ons are present and non-zero.",
                    "false": "No optional add-ons are present.",
                },
            },
            "cooldown_helpful": {
                "type": "noul",
                "instructions": "Would a voluntary cooldown pause be helpful for this order?",
                "criteria": {
                    "true": "Order exceeds budget, is late-night non-essential, or has high unexplained extras.",
                    "false": "Order fits budget and reflects clear, intentional need.",
                },
            },
            "review_priority": {
                "type": "score",
                "instructions": "Rate how urgently the shopper should pause and inspect this bill.",
                "criteria": ["none", "low", "moderate", "high", "urgent"],
            },
        },
    }

    timeout = httpx.Timeout(20.0, connect=8.0)
    async with httpx.AsyncClient(timeout=timeout) as client:
        resp, used_backup = await post_with_key_fallback(
            client,
            f"{SARVAM_BASE}/v2/systemone",
            json_payload=payload,
        )
        if resp.status_code != 200:
            raise_safe_http_error(resp, "Sarvam Prism")
        try:
            body = resp.json()
        except Exception as exc:
            raise SarvamInvalidOutputError("Sarvam Prism returned invalid JSON.") from exc

    result = validate_prism_response(body)
    result["backup_key_used"] = used_backup
    return result
