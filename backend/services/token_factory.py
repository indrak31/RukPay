"""
Product 7 — Sarvam Token Factory (Independent Bill Verification)
Official endpoint: POST https://api.sarvam.ai/v2/chat/completions
Model: gemma4 (Gemma 4 31B multimodal open-weight model hosted on Token Factory)

Compares an independent multimodal extraction of an uploaded receipt/screenshot
against the Document AI extraction without silently overwriting confirmed amounts.
"""

from __future__ import annotations

import base64
import json
import os
from typing import Any, Dict, List, Optional

import httpx

from billing import to_paise
from core.errors import SarvamInvalidOutputError
from core.http import SARVAM_BASE, extract_json_block, post_with_key_fallback, raise_safe_http_error

DEFAULT_TOKEN_FACTORY_MODEL = "gemma4"


def _safe_paise(val: Any) -> Optional[int]:
    if val is None or val == "":
        return None
    if isinstance(val, bool):
        return None
    try:
        p = to_paise(val)
        return p if -500_000_000 <= p <= 500_000_000 else None
    except ValueError:
        return None


def validate_second_opinion(parsed: Optional[Dict[str, Any]]) -> Dict[str, Any]:
    if not isinstance(parsed, dict):
        raise SarvamInvalidOutputError("Token Factory model did not return valid JSON.")
    merchant = str(parsed.get("merchant") or "").strip()[:80]
    items_out: List[Dict[str, Any]] = []
    for it in (parsed.get("items") or [])[:40]:
        if not isinstance(it, dict):
            continue
        name = str(it.get("name") or "").strip()[:120]
        if not name:
            continue
        qty = max(1, min(99, int(it.get("qty") or 1))) if not isinstance(it.get("qty"), bool) else 1
        unit_p = _safe_paise(it.get("unit_price", it.get("price")))
        items_out.append({"name": name, "qty": qty, "unit_price_paise": unit_p})

    fees_out: List[Dict[str, Any]] = []
    for f in (parsed.get("fees") or [])[:40]:
        if not isinstance(f, dict):
            continue
        label = str(f.get("label") or "").strip()[:100]
        amt_p = _safe_paise(f.get("amount"))
        if label and amt_p is not None:
            fees_out.append({"label": label, "amount_paise": amt_p})

    return {
        "merchant": merchant or None,
        "items": items_out,
        "fees": fees_out,
        "subtotal_paise": _safe_paise(parsed.get("subtotal")),
        "discounts_paise": _safe_paise(parsed.get("discounts")),
        "total_paise": _safe_paise(parsed.get("total")),
    }


def compare_extractions(doc_ai_draft: Dict[str, Any], tf_extraction: Dict[str, Any]) -> Dict[str, Any]:
    """
    Compare Document AI draft vs Token Factory multimodal extraction field-by-field.
    Produces evidence-based states: 'matches' | 'review_required' | 'unavailable'.
    Never declares agreement as proof of bill authenticity.
    """
    doc_bd = doc_ai_draft.get("breakdown") or {}

    def _cmp_paise(field: str, label: str, a: Optional[int], b: Optional[int]) -> Dict[str, Any]:
        if a is None or b is None:
            return {"field": field, "label": label, "doc_ai_paise": a, "token_factory_paise": b, "status": "unavailable"}
        if a == b:
            return {"field": field, "label": label, "doc_ai_paise": a, "token_factory_paise": b, "status": "matches"}
        return {
            "field": field,
            "label": label,
            "doc_ai_paise": a,
            "token_factory_paise": b,
            "diff_paise": b - a,
            "status": "review_required",
        }

    def _cmp_str(field: str, label: str, a: Optional[str], b: Optional[str]) -> Dict[str, Any]:
        sa = (a or "").strip().lower()
        sb = (b or "").strip().lower()
        if not sa or not sb:
            return {"field": field, "label": label, "doc_ai": a, "token_factory": b, "status": "unavailable"}
        match = sa == sb or sa in sb or sb in sa
        return {
            "field": field,
            "label": label,
            "doc_ai": a,
            "token_factory": b,
            "status": "matches" if match else "review_required",
        }

    comparisons = [
        _cmp_str("merchant", "Merchant", doc_ai_draft.get("merchant"), tf_extraction.get("merchant")),
        _cmp_paise("subtotal", "Items subtotal", doc_bd.get("items_subtotal_paise"), tf_extraction.get("subtotal_paise")),
        _cmp_paise("discounts", "Discounts", doc_bd.get("discounts_paise"), tf_extraction.get("discounts_paise")),
        _cmp_paise("total", "Final payable total", doc_bd.get("total_before_paise"), tf_extraction.get("total_paise")),
    ]

    # Compare fee count/labels summary
    doc_fees = sorted((f.get("label", "").lower(), f.get("amount_paise", 0)) for f in (doc_ai_draft.get("fees") or []))
    tf_fees = sorted((f.get("label", "").lower(), f.get("amount_paise", 0)) for f in (tf_extraction.get("fees") or []))
    fee_status = "unavailable" if (not doc_fees and not tf_fees) else ("matches" if doc_fees == tf_fees else "review_required")
    comparisons.append({
        "field": "fees",
        "label": "Individual fees",
        "doc_ai_count": len(doc_fees),
        "token_factory_count": len(tf_fees),
        "status": fee_status,
    })

    item_status = (
        "unavailable"
        if (not doc_ai_draft.get("items") and not tf_extraction.get("items"))
        else ("matches" if len(doc_ai_draft.get("items") or []) == len(tf_extraction.get("items") or []) else "review_required")
    )
    comparisons.append({
        "field": "items",
        "label": "Line items count",
        "doc_ai_count": len(doc_ai_draft.get("items") or []),
        "token_factory_count": len(tf_extraction.get("items") or []),
        "status": item_status,
    })

    mismatches = sum(1 for c in comparisons if c["status"] == "review_required")
    overall = "review_required" if mismatches > 0 else ("matches" if any(c["status"] == "matches" for c in comparisons) else "unavailable")

    return {
        "overall_status": overall,
        "mismatch_count": mismatches,
        "comparisons": comparisons,
        "disclaimer": (
            "Agreement between two AI models does not guarantee the original bill is error-free. "
            "Confirm final amounts directly against your receipt."
        ),
    }


async def verify_bill_image_with_token_factory(
    image_bytes: bytes,
    *,
    content_type: str = "image/png",
    model: Optional[str] = None,
) -> Dict[str, Any]:
    """Send base64 data URI image to Token Factory open-weight multimodal model (gemma4)."""
    if not image_bytes:
        raise ValueError("Image bytes cannot be empty.")
    target_model = model or os.getenv("SARVAM_TOKEN_FACTORY_MODEL", DEFAULT_TOKEN_FACTORY_MODEL)
    encoded = base64.b64encode(image_bytes).decode("ascii")
    mime = content_type if content_type in ("image/png", "image/jpeg", "image/webp") else "image/png"

    prompt = (
        "Extract structured billing fields from this Indian receipt/checkout screenshot. "
        "Do NOT invent or calculate missing numbers. Use null when unclear. "
        "Return ONLY valid JSON:\n"
        '{"merchant": <string|null>, "items": [{"name": <string>, "qty": <int>, "unit_price": <number|null>}], '
        '"fees": [{"label": <string>, "amount": <number>}], '
        '"subtotal": <number|null>, "discounts": <number|null>, "total": <number|null>}'
    )

    payload = {
        "model": target_model,
        "messages": [
            {
                "role": "user",
                "content": [
                    {"type": "text", "text": prompt},
                    {"type": "image_url", "image_url": {"url": f"data:{mime};base64,{encoded}"}},
                ],
            }
        ],
        "temperature": 0.1,
        "max_tokens": 900,
    }

    timeout = httpx.Timeout(40.0, connect=8.0)
    async with httpx.AsyncClient(timeout=timeout) as client:
        resp, used_backup = await post_with_key_fallback(
            client,
            f"{SARVAM_BASE}/v2/chat/completions",
            json_payload=payload,
        )
        if resp.status_code != 200:
            raise_safe_http_error(resp, f"Token Factory ({target_model})")
        try:
            body = resp.json()
            content = body["choices"][0]["message"]["content"]
        except Exception as exc:
            raise SarvamInvalidOutputError("Token Factory returned unexpected response envelope.") from exc

    extraction = validate_second_opinion(extract_json_block(content))
    return {
        "model": target_model,
        "extraction": extraction,
        "backup_key_used": used_backup,
    }
