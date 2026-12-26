"""
Sarvam AI API client for RukPay (Checkout Intercept).
Integrates Sarvam AI products natively:
  1. Sarvam 105B (chat completions) - checkout explanation, rebuttal verdict & Ask RukPay
  2. Bulbul (text-to-speech) - spoken alerts & replies in 10 Indian languages + English
  3. Saaras (speech-to-text) - live voice defense & voice queries with codemix support
  4. Sarvam Translate / Mayura (translate) - fee breakdown translation (counted as ONE product)
  5. Document AI (Sarvam Vision / doc-ai/v1/job/parse) - Scan Any Bill receipt & PDF parsing
  6. Voice Agents (Samvaad) - optional workspace-gated conversational voice agent status/integration

Never fabricates keyword-only verdicts as AI decisions, never logs API keys,
and never leaks raw provider error bodies to public clients.
"""

from __future__ import annotations

import asyncio
import base64
import gzip
import io
import json
import logging
import os
import re
import zipfile
from typing import Any, Dict, List, Optional, Tuple

import httpx
from dotenv import load_dotenv

from billing import (
    build_trusted_voice_script,
    extract_number_tokens,
    format_inr,
    verify_amounts_preserved,
)
from core.errors import (
    SarvamConfigError,
    SarvamInvalidOutputError,
    SarvamQuotaError,
    SarvamUpstreamError,
)

load_dotenv()

logger = logging.getLogger(__name__)
SARVAM_BASE = "https://api.sarvam.ai"
_FALLBACK_STATUS_CODES = {402, 429}
_PLACEHOLDER_KEYS = {"", "your_indus_api_key_here"}
_VALID_RISK_LEVELS = {"LOW", "MEDIUM", "HIGH", "CRITICAL"}
_VALID_INTERCEPT_VERDICTS = {"ALLOW", "STRIP_FIRST", "FREEZE"}
_VALID_REBUTTAL_DECISIONS = {"ALLOW", "FREEZE"}

LANGUAGE_CONFIG: Dict[str, Dict[str, str]] = {
    "en-IN": {
        "label": "English (India)",
        "style": "crisp, direct Indian English",
        "v4_speaker": "shubh_en_ads",
        "v3_speaker": "shubh",
    },
    "hi-IN": {
        "label": "Hindi / Hinglish",
        "style": "natural Hinglish (everyday spoken Hindi mixed with common English checkout terms)",
        "v4_speaker": "shubh_enhi_ads",
        "v3_speaker": "shubh",
    },
    "ta-IN": {
        "label": "Tamil",
        "style": "clear, natural spoken Tamil",
        "v4_speaker": "arun_ta_customer",
        "v3_speaker": "kavya",
    },
    "mr-IN": {
        "label": "Marathi",
        "style": "clear, natural spoken Marathi",
        "v4_speaker": "nilesh_mr_conversation",
        "v3_speaker": "shubh",
    },
    "bn-IN": {
        "label": "Bengali",
        "style": "clear, natural spoken Bengali",
        "v4_speaker": "roopa_bn_conversational",
        "v3_speaker": "roopa",
    },
    "te-IN": {
        "label": "Telugu",
        "style": "clear, natural spoken Telugu",
        "v4_speaker": "pooja_te_conversation",
        "v3_speaker": "pooja",
    },
    "gu-IN": {
        "label": "Gujarati",
        "style": "clear, natural spoken Gujarati",
        "v4_speaker": "pooja_gu_conversational",
        "v3_speaker": "ratan",
    },
    "kn-IN": {
        "label": "Kannada",
        "style": "clear, natural spoken Kannada",
        "v4_speaker": "chaitra_kn_conversation",
        "v3_speaker": "shubh",
    },
    "ml-IN": {
        "label": "Malayalam",
        "style": "clear, natural spoken Malayalam",
        "v4_speaker": "anagha_ml_companion",
        "v3_speaker": "pooja",
    },
    "pa-IN": {
        "label": "Punjabi",
        "style": "clear, natural spoken Punjabi",
        "v4_speaker": "anand_pa_conversation",
        "v3_speaker": "mani",
    },
    "od-IN": {
        "label": "Odia",
        "style": "clear, natural spoken Odia",
        "v4_speaker": "subhashree_or_customer",
        "v3_speaker": "ritu",
    },
}


def _get_api_keys() -> List[str]:
    candidates = [
        os.getenv("SARVAM_API_KEY", "").strip(),
        os.getenv("SARVAM_API_KEY_FALLBACK", "").strip(),
    ]
    keys: List[str] = []
    for key in candidates:
        if key and key not in _PLACEHOLDER_KEYS and key not in keys:
            keys.append(key)
    if not keys:
        raise SarvamConfigError(
            "Sarvam AI API key is not configured on the server."
        )
    return keys


def is_sarvam_configured() -> Tuple[bool, bool]:
    """Return (primary_or_any_configured, fallback_configured) without exposing values."""
    primary = os.getenv("SARVAM_API_KEY", "").strip()
    fallback = os.getenv("SARVAM_API_KEY_FALLBACK", "").strip()
    p_ok = bool(primary and primary not in _PLACEHOLDER_KEYS)
    f_ok = bool(fallback and fallback not in _PLACEHOLDER_KEYS)
    return (p_ok or f_ok, f_ok)


async def _post_with_key_fallback(
    client: httpx.AsyncClient,
    url: str,
    *,
    json_payload: Optional[Dict[str, Any]] = None,
    files: Optional[Dict[str, Any]] = None,
    data: Optional[Dict[str, Any]] = None,
) -> Tuple[httpx.Response, bool]:
    """
    POST to Sarvam API; fail over to SARVAM_API_KEY_FALLBACK on HTTP 402/429.
    Returns (response, used_backup_key).
    """
    keys = _get_api_keys()
    resp: Optional[httpx.Response] = None
    used_backup = False
    for idx, api_key in enumerate(keys):
        headers = {"api-subscription-key": api_key}
        if json_payload is not None:
            headers["Content-Type"] = "application/json"
        try:
            resp = await client.post(
                url,
                headers=headers,
                json=json_payload,
                files=files,
                data=data,
            )
        except httpx.TimeoutException as exc:
            raise SarvamUpstreamError("Sarvam AI request timed out. Please retry.") from exc
        except httpx.HTTPError as exc:
            raise SarvamUpstreamError("Could not reach Sarvam AI service.") from exc

        if resp.status_code in _FALLBACK_STATUS_CODES and idx + 1 < len(keys):
            logger.warning(
                "Sarvam primary key returned HTTP %s on %s; retrying with backup key.",
                resp.status_code,
                url,
            )
            used_backup = True
            continue
        return resp, used_backup

    if resp is None:
        raise SarvamConfigError("Sarvam AI API key is not configured on the server.")
    return resp, used_backup


def _raise_safe_http_error(resp: httpx.Response, service_label: str) -> None:
    if resp.status_code in _FALLBACK_STATUS_CODES:
        raise SarvamQuotaError(
            f"{service_label} quota or rate limit reached (HTTP {resp.status_code}). Please retry later."
        )
    if resp.status_code in (401, 403):
        raise SarvamConfigError(f"{service_label} authentication failed (HTTP {resp.status_code}).")
    raise SarvamUpstreamError(f"{service_label} failed with HTTP {resp.status_code}.")


def _extract_json_block(text: str) -> Optional[Dict[str, Any]]:
    text = (text or "").strip()
    if not text:
        return None
    try:
        parsed = json.loads(text)
        if isinstance(parsed, dict):
            return parsed
    except Exception:
        pass

    fence = re.search(r"```(?:json)?\s*([\s\S]*?)```", text, re.IGNORECASE)
    if fence:
        try:
            parsed = json.loads(fence.group(1).strip())
            if isinstance(parsed, dict):
                return parsed
        except Exception:
            pass

    start = text.find("{")
    end = text.rfind("}")
    if start != -1 and end > start:
        try:
            parsed = json.loads(text[start : end + 1])
            if isinstance(parsed, dict):
                return parsed
        except Exception:
            pass
    return None


def validate_audit_output(parsed: Optional[Dict[str, Any]]) -> Dict[str, Any]:
    """Strictly validate Sarvam 105B checkout audit JSON output."""
    if not isinstance(parsed, dict):
        raise SarvamInvalidOutputError("Model response was not valid JSON.")

    raw_score = parsed.get("risk_score")
    if isinstance(raw_score, bool) or not isinstance(raw_score, (int, float)):
        raise SarvamInvalidOutputError("Model response missing numeric risk_score.")
    risk_score = int(round(raw_score))
    if not (0 <= risk_score <= 100):
        raise SarvamInvalidOutputError("Model risk_score outside 0–100 range.")

    risk_level = str(parsed.get("risk_level") or "").strip().upper()
    if risk_level not in _VALID_RISK_LEVELS:
        raise SarvamInvalidOutputError("Model response had invalid risk_level.")

    verdict = str(parsed.get("verdict") or "").strip().upper()
    if verdict not in _VALID_INTERCEPT_VERDICTS:
        raise SarvamInvalidOutputError("Model response had invalid verdict.")

    headline = str(parsed.get("headline") or "").strip()[:120]
    voice_script = str(parsed.get("voice_script") or "").strip()[:400]
    smart_move = str(parsed.get("smart_move") or "").strip()[:260]
    if not headline or not voice_script:
        raise SarvamInvalidOutputError("Model response missing headline or voice_script.")

    raw_tactics = parsed.get("tactics_detected")
    tactics: List[str] = []
    if isinstance(raw_tactics, list):
        tactics = [str(t).strip()[:80] for t in raw_tactics if str(t).strip()][:6]

    return {
        "risk_score": risk_score,
        "risk_level": risk_level,
        "verdict": verdict,
        "headline": headline,
        "voice_script": voice_script,
        "tactics_detected": tactics,
        "smart_move": smart_move or "Review optional add-ons before paying.",
    }


def validate_rebuttal_output(parsed: Optional[Dict[str, Any]]) -> Dict[str, Any]:
    """Strictly validate Sarvam 105B rebuttal JSON output."""
    if not isinstance(parsed, dict):
        raise SarvamInvalidOutputError("Model response was not valid JSON.")

    decision = str(parsed.get("decision") or "").strip().upper()
    if decision not in _VALID_REBUTTAL_DECISIONS:
        raise SarvamInvalidOutputError("Model response had invalid decision (expected ALLOW or FREEZE).")

    raw_conf = parsed.get("confidence", 0)
    if isinstance(raw_conf, bool) or not isinstance(raw_conf, (int, float)):
        raise SarvamInvalidOutputError("Model response missing numeric confidence.")
    confidence = int(round(raw_conf))
    if not (0 <= confidence <= 100):
        raise SarvamInvalidOutputError("Model confidence outside 0–100 range.")

    verdict_title = str(parsed.get("verdict_title") or "").strip()[:100]
    voice_reply = str(parsed.get("voice_reply") or "").strip()[:350]
    reason = str(parsed.get("reason") or "").strip()[:260]
    if not verdict_title or not voice_reply:
        raise SarvamInvalidOutputError("Model response missing verdict_title or voice_reply.")

    return {
        "decision": decision,
        "confidence": confidence,
        "verdict_title": verdict_title,
        "voice_reply": voice_reply,
        "reason": reason or verdict_title,
    }


def is_valid_wav(raw_bytes: bytes) -> bool:
    """Check basic RIFF/WAVE header and non-trivial payload size."""
    return len(raw_bytes) >= 44 and raw_bytes[:4] == b"RIFF" and raw_bytes[8:12] == b"WAVE"


async def chat_completion(
    messages: List[Dict[str, str]],
    temperature: float = 0.35,
    max_tokens: int = 600,
    model: Optional[str] = None,
    reasoning_effort: Optional[str] = "none",
) -> Tuple[str, str, bool]:
    """Return (content, model_used, backup_key_used)."""
    target_model = model or os.getenv("SARVAM_CHAT_MODEL", "sarvam-105b")
    payload: Dict[str, Any] = {
        "model": target_model,
        "messages": messages,
        "temperature": temperature,
        "max_tokens": max_tokens,
    }
    effort = os.getenv("SARVAM_REASONING_EFFORT", reasoning_effort or "").strip()
    if effort:
        payload["reasoning_effort"] = effort

    timeout = httpx.Timeout(25.0, connect=8.0)
    async with httpx.AsyncClient(timeout=timeout) as client:
        resp, used_backup = await _post_with_key_fallback(
            client,
            f"{SARVAM_BASE}/v2/chat/completions",
            json_payload=payload,
        )
        if resp.status_code == 404:
            resp, b2 = await _post_with_key_fallback(
                client,
                f"{SARVAM_BASE}/v1/chat/completions",
                json_payload=payload,
            )
            used_backup = used_backup or b2
        if resp.status_code != 200:
            _raise_safe_http_error(resp, "Sarvam 105B")
        try:
            data = resp.json()
            message = data["choices"][0].get("message") or {}
            content = message.get("content")
        except Exception as exc:
            raise SarvamInvalidOutputError("Sarvam 105B returned an unexpected response envelope.") from exc
        if not isinstance(content, str) or not content.strip():
            raise SarvamInvalidOutputError("Sarvam 105B returned empty content.")
        return content.strip(), target_model, used_backup


async def analyze_checkout_with_105b(
    *,
    breakdown: Dict[str, Any],
    hour_local: int,
    passive_stats: Dict[str, Any],
    language_code: str = "en-IN",
) -> Dict[str, Any]:
    """
    Ask Sarvam 105B to explain a code-computed checkout breakdown.
    All rupee amounts come from `breakdown` (integer paise). Validates JSON strictly
    and replaces voice_script with trusted code copy if model amounts diverge.
    """
    lang_info = LANGUAGE_CONFIG.get(language_code, LANGUAGE_CONFIG["en-IN"])
    trusted_summary = {
        "merchant": breakdown["merchant"],
        "items_subtotal": format_inr(breakdown["items_subtotal_paise"], include_symbol=False),
        "total_before_removal": format_inr(breakdown["total_before_paise"], include_symbol=False),
        "pre_selected_optional_removable": format_inr(breakdown["removable_paise"], include_symbol=False),
        "remaining_non_item_charges": format_inr(breakdown["remaining_charges_paise"], include_symbol=False),
        "total_after_removal": format_inr(breakdown["total_after_paise"], include_symbol=False),
        "taxes": format_inr(breakdown["taxes_paise"], include_symbol=False),
        "discounts": format_inr(breakdown["discounts_paise"], include_symbol=False),
        "unclassified_difference": format_inr(breakdown["unclassified_diff_paise"], include_symbol=False),
        "classified_rows": [
            {
                "label": r["label"],
                "amount": format_inr(r["amount_paise"], include_symbol=False),
                "category": r["category"],
                "selection_state": r["selection_state"],
                "removable": r["removable"],
            }
            for r in breakdown["rows"]
            if r["active"]
        ],
        "budget_pause": breakdown.get("budget"),
    }

    system_prompt = (
        "You are RukPay, a sharp, factual Indian checkout assistant that helps shoppers review "
        "their bill before paying. ALL rupee amounts are pre-computed in code — copy them EXACTLY, "
        "never recalculate or invent numbers.\n"
        "Rules:\n"
        "- Do NOT call regular/required charges (like platform, packaging, delivery, COD, or GST) dark patterns.\n"
        "- Do NOT claim an MRP is inflated or fake without explicit evidence.\n"
        "- Distinguish pre-selected optional add-ons (default_selected) from user-selected add-ons (user_selected) "
        "and mandatory/tax charges.\n"
        "- A 2-hour pause is always voluntary; never tell the user you can block a merchant.\n"
        "Risk scoring rubric (follow strictly):\n"
        "- LOW (0-30, verdict ALLOW): non-item charges/fees are <= 5% of total, zero pre-selected optional add-ons, budget not exceeded, and no unclassified gap. Late hour alone adds at most +10 and MUST NOT push a clean low-fee cart into MEDIUM. When discounts > 0, highlight the discount as a positive value signal (stay factual; do not invent hype urgency).\n"
        "- MEDIUM (31-59): moderate fees (5-15%), or a small pre-selected optional add-on (STRIP_FIRST), or minor budget nudge.\n"
        "- HIGH (60-79): high fees/surge (> 15%), multiple pre-selected add-ons, clear budget overshoot, or large unclassified difference.\n"
        "- CRITICAL (80-100, verdict FREEZE): extreme fees (> 25%) combined with budget overshoot or multiple pre-selected traps.\n"
        "Return ONLY valid JSON with these exact keys:\n"
        '{"risk_score": <int 0-100>, "risk_level": "<LOW|MEDIUM|HIGH|CRITICAL>", '
        '"verdict": "<ALLOW|STRIP_FIRST|FREEZE>", '
        '"headline": "<max 8 words, factual>", '
        '"voice_script": "<2 short punchy sentences, max 38 words, in requested language/style, '
        'using only the exact numbers supplied, no markdown, no emojis.>", '
        '"tactics_detected": ["<factual tag>", ...], '
        '"smart_move": "<1 short concrete action sentence>"}'
    )

    user_payload = {
        "trusted_breakdown": trusted_summary,
        "factual_signals": breakdown.get("factual_signals", []),
        "local_hour_24h": hour_local,
        "local_history_summary": {
            "checkouts_this_week": int(passive_stats.get("checkouts_this_week", 0) or 0),
            "late_night_checkouts": int(passive_stats.get("late_night_checkouts", 0) or 0),
        },
        "response_language_code": language_code,
        "voice_style": lang_info["style"],
    }

    raw, model_used, backup_used = await chat_completion(
        messages=[
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": json.dumps(user_payload, ensure_ascii=False)},
        ],
        temperature=0.25,
        max_tokens=600,
    )
    validated = validate_audit_output(_extract_json_block(raw))
    # Verify any numbers appearing in voice_script match our trusted breakdown numbers
    allowed_nums_src = " ".join(
        [
            trusted_summary["items_subtotal"],
            trusted_summary["total_before_removal"],
            trusted_summary["pre_selected_optional_removable"],
            trusted_summary["remaining_non_item_charges"],
            trusted_summary["total_after_removal"],
            trusted_summary["taxes"],
            trusted_summary["discounts"],
            trusted_summary["unclassified_difference"],
            "0",
        ]
        + [r["amount"] for r in trusted_summary["classified_rows"]]
    )
    if breakdown.get("budget"):
        b = breakdown["budget"]
        allowed_nums_src += f" {format_inr(b['limit_paise'], include_symbol=False)} {format_inr(abs(b['before_delta_paise']), include_symbol=False)} {format_inr(abs(b['after_delta_paise']), include_symbol=False)}"

    allowed = set(extract_number_tokens(allowed_nums_src))
    def unsupported_numbers(text: str) -> List[str]:
        # A two-hour reminder is a duration, not a price.
        text = re.sub(r"\b2[ -]?(?:h|hours?|hrs?)\b", "", text, flags=re.I)
        return sorted(set(extract_number_tokens(text)) - allowed)

    unsupported = unsupported_numbers(validated["voice_script"])
    allowed_ok = not unsupported
    if unsupported_numbers(validated["headline"]):
        validated["headline"] = "Review your checkout"
    if unsupported_numbers(validated["smart_move"]):
        validated["smart_move"] = "Check the itemised bill before paying."
    validated["tactics_detected"] = [
        tag for tag in validated["tactics_detected"] if not unsupported_numbers(tag)
    ]
    if not allowed_ok:
        validated["voice_script"] = build_trusted_voice_script(breakdown, hour_local=hour_local)
        validated["amounts_replaced_by_code"] = True
        validated["unsupported_claims"] = unsupported
    else:
        validated["amounts_replaced_by_code"] = False

    # Deterministic calibration guard: spotless low-fee carts (<=5% charges, 0 optional add-ons,
    # no budget overshoot, no unclassified gap) must never be over-penalized as MEDIUM/HIGH solely for time of day.
    total_b = max(1, int(breakdown.get("total_before_paise") or 0))
    non_item_p = (
        int(breakdown.get("required_charges_paise") or 0)
        + int(breakdown.get("taxes_paise") or 0)
        + int(breakdown.get("optional_selected_paise") or 0)
    )
    budget_info = breakdown.get("budget")
    over_budget = bool(budget_info and int(budget_info.get("before_delta_paise") or 0) < 0)
    has_unclassified = abs(int(breakdown.get("unclassified_diff_paise") or 0)) > 0
    if (
        int(breakdown.get("total_before_paise") or 0) > 0
        and int(breakdown.get("removable_paise") or 0) == 0
        and not has_unclassified
        and not over_budget
        and (non_item_p * 100) <= (total_b * 5)
    ):
        has_discount = int(breakdown.get("discounts_paise") or 0) > 0
        cap = 22 if has_discount else 30
        if validated["risk_score"] > cap or validated["risk_level"] != "LOW":
            validated["risk_score"] = min(validated["risk_score"], cap)
            validated["risk_level"] = "LOW"
            validated["verdict"] = "ALLOW"
            if has_discount and validated["headline"] in ("Review your checkout", ""):
                validated["headline"] = "Fair deal — low fees & discount"
            elif validated["headline"] in ("Review your checkout", ""):
                validated["headline"] = "Low fees — clean checkout"

    validated["model"] = model_used
    validated["backup_key_used"] = backup_used
    return validated


async def judge_rebuttal_with_105b(
    *,
    breakdown: Dict[str, Any],
    transcript: str,
    hour_local: int,
    language_code: str = "en-IN",
    input_mode: str = "voice",
) -> Dict[str, Any]:
    """Judge a user's spoken or typed defense using Sarvam 105B with strict schema validation."""
    lang_info = LANGUAGE_CONFIG.get(language_code, LANGUAGE_CONFIG["en-IN"])
    system_prompt = (
        "You are RukPay, a sharp, fair Indian checkout companion. The shopper just explained why they "
        "want to buy this cart right now. Decide whether their reason reflects a genuine need (ALLOW) "
        "or suggests a voluntary 2-hour pause could help (FREEZE). Never claim you can block a merchant "
        "or force a decision. Copy supplied rupee numbers exactly.\n"
        "Return ONLY valid JSON:\n"
        '{"decision": "<ALLOW|FREEZE>", "confidence": <int 0-100>, '
        '"verdict_title": "<max 6 words>", '
        '"voice_reply": "<max 32 words spoken reply in requested language/style, no emojis>", '
        '"reason": "<1 crisp sentence explaining why>"}'
    )
    user_payload = {
        "merchant": breakdown["merchant"],
        "total_before_removal": format_inr(breakdown["total_before_paise"], include_symbol=False),
        "pre_selected_optional_removable": format_inr(breakdown["removable_paise"], include_symbol=False),
        "total_after_removal": format_inr(breakdown["total_after_paise"], include_symbol=False),
        "budget_pause": breakdown.get("budget"),
        "local_hour_24h": hour_local,
        "input_mode": input_mode,
        "shopper_explanation": transcript[:500],
        "response_language_code": language_code,
        "voice_style": lang_info["style"],
    }

    raw, model_used, backup_used = await chat_completion(
        messages=[
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": json.dumps(user_payload, ensure_ascii=False)},
        ],
        temperature=0.35,
        max_tokens=450,
    )
    validated = validate_rebuttal_output(_extract_json_block(raw))
    allowed_parts = [
        user_payload["total_before_removal"],
        user_payload["pre_selected_optional_removable"],
        user_payload["total_after_removal"],
        "0",
    ]
    if breakdown.get("budget"):
        b = breakdown["budget"]
        allowed_parts.extend([
            format_inr(b["limit_paise"], include_symbol=False),
            format_inr(abs(b["before_delta_paise"]), include_symbol=False),
            format_inr(abs(b["after_delta_paise"]), include_symbol=False),
        ])
    allowed = set(extract_number_tokens(" ".join(allowed_parts)))
    for field in ("reason", "voice_reply", "verdict_title"):
        claim = re.sub(r"\b(?:15|30)\s*(?:m|min|mins|minutes)\b|\b(?:1|2|24)[ -]?(?:h|hours?|hrs?)\b", "", validated[field], flags=re.I)
        if set(extract_number_tokens(claim)) - allowed:
            raise SarvamInvalidOutputError("The explanation changed a bill amount.")
    validated["model"] = model_used
    validated["backup_key_used"] = backup_used
    validated["input_mode"] = input_mode
    return validated


async def synthesize_speech_bulbul(
    text: str,
    language_code: str = "en-IN",
) -> Dict[str, Any]:
    lang_info = LANGUAGE_CONFIG.get(language_code, LANGUAGE_CONFIG["en-IN"])
    primary_model = os.getenv("SARVAM_TTS_MODEL", "bulbul:v4-flash")
    fallback_model = os.getenv("SARVAM_TTS_FALLBACK_MODEL", "bulbul:v3")

    cleaned = re.sub(r"[*_`#]", "", text or "").strip()[:500]
    if not cleaned:
        raise ValueError("Speech text cannot be empty.")

    attempts = [{"model": primary_model, "speaker": lang_info["v4_speaker"]}]
    if fallback_model and fallback_model != primary_model:
        attempts.append({"model": fallback_model, "speaker": lang_info["v3_speaker"]})

    last_err: Optional[Exception] = None
    timeout = httpx.Timeout(25.0, connect=8.0)
    async with httpx.AsyncClient(timeout=timeout) as client:
        for idx, attempt in enumerate(attempts):
            payload = {
                "text": cleaned,
                "target_language_code": language_code,
                "model": attempt["model"],
                "speaker": attempt["speaker"],
            }
            resp, used_backup = await _post_with_key_fallback(
                client,
                f"{SARVAM_BASE}/text-to-speech",
                json_payload=payload,
            )
            if resp.status_code == 200:
                try:
                    data = resp.json()
                    audios = data.get("audios") or []
                    b64 = audios[0] if audios else ""
                    wav_bytes = base64.b64decode(b64, validate=True) if b64 else b""
                except Exception as exc:
                    last_err = SarvamInvalidOutputError("Bulbul TTS returned invalid audio payload.")
                    continue
                if is_valid_wav(wav_bytes):
                    return {
                        "audio_base64": b64,
                        "mime_type": "audio/wav",
                        "model": attempt["model"],
                        "speaker": attempt["speaker"],
                        "language_code": language_code,
                        "fallback_used": idx > 0,
                        "backup_key_used": used_backup,
                        "byte_length": len(wav_bytes),
                    }
                last_err = SarvamInvalidOutputError("Bulbul TTS returned invalid WAV bytes.")
                continue

            if resp.status_code in _FALLBACK_STATUS_CODES:
                last_err = SarvamQuotaError(f"Bulbul TTS quota/rate limit (HTTP {resp.status_code}).")
                break
            if resp.status_code in (401, 403):
                raise SarvamConfigError(f"Bulbul TTS authentication failed (HTTP {resp.status_code}).")
            last_err = SarvamUpstreamError(f"Bulbul TTS failed with HTTP {resp.status_code}.")

    if last_err:
        raise last_err
    raise SarvamUpstreamError("Bulbul TTS failed across configured models.")


async def transcribe_speech_saaras(
    audio_bytes: bytes,
    filename: str = "defense.webm",
    content_type: str = "audio/webm",
    language_code: str = "unknown",
    mode: str = "codemix",
) -> Dict[str, Any]:
    stt_model = os.getenv("SARVAM_STT_MODEL", "saaras:v4")
    files = {"file": (filename, audio_bytes, content_type or "audio/webm")}
    data = {"model": stt_model, "language_code": language_code, "mode": mode}

    timeout = httpx.Timeout(45.0, connect=8.0)
    async with httpx.AsyncClient(timeout=timeout) as client:
        resp, used_backup = await _post_with_key_fallback(
            client,
            f"{SARVAM_BASE}/speech-to-text",
            files=files,
            data=data,
        )
        if resp.status_code != 200:
            _raise_safe_http_error(resp, "Saaras STT")
        try:
            out = resp.json()
        except Exception as exc:
            raise SarvamInvalidOutputError("Saaras STT returned invalid JSON.") from exc
        return {
            "transcript": str(out.get("transcript") or "").strip(),
            "language_code": out.get("language_code", language_code),
            "model": stt_model,
            "request_id": out.get("request_id"),
            "backup_key_used": used_backup,
        }


async def translate_with_sarvam(
    text: str,
    target_language_code: str,
    source_language_code: str = "en-IN",
    mode: str = "formal",
    model: Optional[str] = None,
) -> Dict[str, Any]:
    """
    Translate checkout fee breakdowns via Sarvam Translate / Mayura (counted as one product).
    Validates that numeric rupee amounts from the source are preserved in translation.
    """
    cleaned = (text or "").strip()
    if not cleaned:
        raise ValueError("Text to translate cannot be empty.")

    target = target_language_code if target_language_code in LANGUAGE_CONFIG else None
    if target is None:
        raise ValueError(f"Unsupported target language code: {target_language_code}")
    source = (
        source_language_code
        if (source_language_code == "auto" or source_language_code in LANGUAGE_CONFIG)
        else "en-IN"
    )

    if source == target:
        return {
            "translated_text": cleaned,
            "source_language_code": source,
            "target_language_code": target,
            "model": "passthrough",
            "fallback_used": False,
            "amounts_verified": True,
            "missing_amounts": [],
            "backup_key_used": False,
            "request_id": None,
        }

    primary_model = model or os.getenv("SARVAM_TRANSLATE_MODEL", "sarvam-translate:v1")
    fallback_model = os.getenv("SARVAM_TRANSLATE_FALLBACK_MODEL", "mayura:v1")
    attempts = [primary_model]
    if fallback_model and fallback_model != primary_model:
        attempts.append(fallback_model)

    last_err: Optional[Exception] = None
    timeout = httpx.Timeout(25.0, connect=8.0)
    async with httpx.AsyncClient(timeout=timeout) as client:
        for idx, active_model in enumerate(attempts):
            char_limit = 1000 if active_model.startswith("mayura") else 2000
            active_mode = mode if (active_model.startswith("mayura") or mode == "formal") else "formal"
            payload: Dict[str, Any] = {
                "input": cleaned[:char_limit],
                "source_language_code": source,
                "target_language_code": target,
                "model": active_model,
                "mode": active_mode,
                "numerals_format": "international",
            }
            resp, used_backup = await _post_with_key_fallback(
                client,
                f"{SARVAM_BASE}/translate",
                json_payload=payload,
            )
            if resp.status_code == 200:
                try:
                    data = resp.json()
                    translated_text = str(data.get("translated_text") or "").strip()
                except Exception:
                    last_err = SarvamInvalidOutputError("Translate returned invalid JSON.")
                    continue
                if not translated_text:
                    last_err = SarvamInvalidOutputError("Translate returned empty text.")
                    continue
                amounts_ok, missing = verify_amounts_preserved(cleaned[:char_limit], translated_text)
                return {
                    "translated_text": translated_text,
                    "source_language_code": data.get("source_language_code", source),
                    "target_language_code": target,
                    "model": active_model,
                    "fallback_used": idx > 0,
                    "amounts_verified": amounts_ok,
                    "missing_amounts": missing,
                    "backup_key_used": used_backup,
                    "request_id": data.get("request_id"),
                }

            if resp.status_code in _FALLBACK_STATUS_CODES:
                last_err = SarvamQuotaError(f"Translate quota/rate limit (HTTP {resp.status_code}).")
                break
            if resp.status_code in (401, 403):
                raise SarvamConfigError(f"Translate authentication failed (HTTP {resp.status_code}).")
            last_err = SarvamUpstreamError(f"Translate failed with HTTP {resp.status_code}.")

    if last_err:
        raise last_err
    raise SarvamUpstreamError("Sarvam Translate failed across configured models.")


# ---------------------------------------------------------------------------
# Product 5: Sarvam Document AI (Scan Any Bill)
# Official async API: POST /doc-ai/v1/job/parse -> poll /status -> fetch /download-url or /results
# ---------------------------------------------------------------------------

async def parse_document_with_sarvam_doc_ai(
    file_bytes: bytes,
    *,
    filename: str = "receipt.png",
    content_type: str = "image/png",
    language_code: str = "en-IN",
    output_format: str = "md",
    max_polls: int = 15,
    poll_interval_s: float = 2.0,
) -> Dict[str, Any]:
    """
    Submit an image or PDF receipt to Sarvam Document AI (/doc-ai/v1/job/parse),
    poll until complete, and return extracted Markdown/text without retaining the file.
    """
    lang = language_code if language_code in LANGUAGE_CONFIG else "en-IN"
    timeout = httpx.Timeout(30.0, connect=8.0)
    async with httpx.AsyncClient(timeout=timeout) as client:
        submit_resp, used_backup = await _post_with_key_fallback(
            client,
            f"{SARVAM_BASE}/doc-ai/v1/job/parse",
            files={"file": (filename, file_bytes, content_type)},
            data={"language": lang, "output_format": output_format},
        )
        if submit_resp.status_code not in (200, 201, 202):
            _raise_safe_http_error(submit_resp, "Sarvam Document AI")
        try:
            submit_data = submit_resp.json()
        except Exception as exc:
            raise SarvamInvalidOutputError("Document AI returned invalid JSON on submit.") from exc

        # Support synchronous inline response if provider returns text directly
        inline_text = (
            submit_data.get("text")
            or submit_data.get("markdown")
            or submit_data.get("content")
            or ""
        )
        if inline_text and isinstance(inline_text, str):
            return {
                "job_id": submit_data.get("job_id"),
                "status": "completed",
                "raw_text": inline_text.strip(),
                "model": "sarvam-vision (doc-ai/v1)",
                "backup_key_used": used_backup,
            }

        job_id = str(submit_data.get("job_id") or "").strip()
        if not job_id:
            raise SarvamInvalidOutputError("Document AI did not return a job_id.")

        keys = _get_api_keys()
        headers = {"api-subscription-key": keys[1] if used_backup and len(keys) > 1 else keys[0]}

        status = str(submit_data.get("status") or "pending").lower()
        for _ in range(max_polls):
            if status in ("completed", "partially_completed", "done", "succeeded"):
                break
            if status in ("failed", "rejected", "error"):
                raise SarvamUpstreamError("Document AI could not process this file. Try a clearer photo.")
            await asyncio.sleep(poll_interval_s)
            try:
                st_resp = await client.get(
                    f"{SARVAM_BASE}/doc-ai/v1/job/{job_id}/status",
                    headers=headers,
                )
            except httpx.HTTPError as exc:
                raise SarvamUpstreamError("Failed while polling Document AI job status.") from exc
            if st_resp.status_code != 200:
                _raise_safe_http_error(st_resp, "Sarvam Document AI status")
            st_data = st_resp.json()
            status = str(st_data.get("status") or "pending").lower()

        if status not in ("completed", "partially_completed", "done", "succeeded"):
            raise SarvamUpstreamError("Document AI job timed out. Please retry with a smaller file.")

        extracted_text = ""
        # Try /results first
        res_resp = await client.get(
            f"{SARVAM_BASE}/doc-ai/v1/job/{job_id}/results",
            headers=headers,
        )
        if res_resp.status_code == 200:
            ct = res_resp.headers.get("content-type", "")
            extracted_text = _extract_text_from_doc_ai_blob(res_resp.content, ct)

        # Fall back to /download-url if /results had no inline text
        if not extracted_text:
            dl_resp = await client.get(
                f"{SARVAM_BASE}/doc-ai/v1/job/{job_id}/download-url",
                headers=headers,
            )
            if dl_resp.status_code == 200:
                dl_url = str(dl_resp.json().get("url") or "").strip()
                if dl_url.startswith("https://"):
                    blob_resp = await client.get(dl_url)
                    if blob_resp.status_code == 200:
                        extracted_text = _extract_text_from_doc_ai_blob(
                            blob_resp.content,
                            blob_resp.headers.get("content-type", ""),
                        )

        if not extracted_text:
            raise SarvamInvalidOutputError("Document AI completed without returning readable text.")

        return {
            "job_id": job_id,
            "status": status,
            "raw_text": extracted_text[:12000],
            "model": "sarvam-vision (doc-ai/v1)",
            "backup_key_used": used_backup,
        }


def _is_readable_text(text: str) -> bool:
    if not text or "\x00" in text:
        return False
    bad = sum(1 for ch in text[:500] if ch == "\ufffd" or (ord(ch) < 32 and ch not in "\n\r\t"))
    return bad <= max(2, len(text[:500]) // 20)


def _strip_html_tags(raw: str) -> str:
    no_scripts = re.sub(r"<(script|style)[^>]*>[\s\S]*?</\1>", " ", raw, flags=re.I)
    # Preserve row boundaries & table cells so bill line-item parsing stays intact
    with_breaks = re.sub(r"</(?:tr|p|div|li|h[1-6]|section|header|footer)>|<br\s*/?>", "\n", no_scripts, flags=re.I)
    with_cells = re.sub(r"</(?:td|th)>", " | ", with_breaks, flags=re.I)
    no_tags = re.sub(r"<[^>]+>", " ", with_cells)
    cleaned_lines = [re.sub(r"[ \t]+", " ", ln).strip(" |") for ln in no_tags.splitlines()]
    return "\n".join(ln for ln in cleaned_lines if ln).strip()


def _extract_text_from_doc_ai_blob(raw_bytes: bytes, content_type: str = "") -> str:
    """Safely extract readable Markdown/JSON text from Document AI responses, including ZIP archives."""
    if not raw_bytes:
        return ""
    ct = (content_type or "").lower()

    # Handle ZIP archives returned by /doc-ai/v1/job/{job_id}/download-url
    is_zip = "zip" in ct or raw_bytes[:4] in (b"PK\x03\x04", b"PK\x05\x06", b"PK\x07\x08")
    if is_zip:
        try:
            with zipfile.ZipFile(io.BytesIO(raw_bytes)) as zf:
                names = [n for n in zf.namelist() if not n.endswith("/")]
                primary = [
                    n for n in names
                    if n.lower().endswith((".md", ".markdown", ".txt"))
                    and "/metadata/" not in n.lower()
                ]
                primary.sort()
                chunks: List[str] = []
                total_read = 0
                for name in primary:
                    info = zf.getinfo(name)
                    if info.file_size > 2 * 1024 * 1024 or total_read + info.file_size > 4 * 1024 * 1024:
                        continue
                    data = zf.read(name).decode("utf-8", errors="replace").strip()
                    total_read += len(data)
                    if data and _is_readable_text(data):
                        chunks.append(data)
                if chunks:
                    return "\n\n".join(chunks)

                # Fallback: HTML files inside archive
                html_files = sorted(n for n in names if n.lower().endswith((".html", ".htm")))
                for name in html_files:
                    info = zf.getinfo(name)
                    if info.file_size > 2 * 1024 * 1024:
                        continue
                    txt = _strip_html_tags(zf.read(name).decode("utf-8", errors="replace"))
                    if txt and _is_readable_text(txt):
                        chunks.append(txt)
                if chunks:
                    return "\n\n".join(chunks)

                # Fallback: per-page metadata JSON inside archive (skip manifest.json)
                json_files = sorted(
                    n for n in names
                    if n.lower().endswith(".json") and not n.lower().endswith("manifest.json")
                )
                for name in json_files:
                    info = zf.getinfo(name)
                    if info.file_size > 2 * 1024 * 1024:
                        continue
                    try:
                        parsed = json.loads(zf.read(name).decode("utf-8", errors="replace"))
                    except Exception:
                        continue
                    extracted = _extract_text_from_doc_ai_results(parsed)
                    if extracted and _is_readable_text(extracted):
                        chunks.append(extracted)
                if chunks:
                    return "\n\n".join(chunks)
                return ""
        except (zipfile.BadZipFile, OSError, ValueError):
            return ""

    # Handle gzip-compressed payloads if encountered
    if raw_bytes[:2] == b"\x1f\x8b":
        try:
            raw_bytes = gzip.decompress(raw_bytes[: 4 * 1024 * 1024])
        except Exception:
            return ""

    decoded = raw_bytes.decode("utf-8", errors="replace").strip()
    if "json" in ct or decoded.startswith(("{", "[")):
        try:
            parsed = json.loads(decoded)
            extracted = _extract_text_from_doc_ai_results(parsed)
            return extracted if _is_readable_text(extracted) else ""
        except Exception:
            pass
    if "html" in ct:
        decoded = _strip_html_tags(decoded)
    return decoded if _is_readable_text(decoded) else ""


def _extract_text_from_doc_ai_results(body: Any) -> str:
    if isinstance(body, str):
        return body.strip()
    if isinstance(body, dict):
        for key in ("markdown", "text", "content", "extracted_text"):
            val = body.get(key)
            if isinstance(val, str) and val.strip():
                return val.strip()
        pages = body.get("pages") or body.get("results") or body.get("output")
        if isinstance(pages, list):
            chunks = [_extract_text_from_doc_ai_results(p) for p in pages]
            return "\n".join(c for c in chunks if c).strip()
    if isinstance(body, list):
        chunks = [_extract_text_from_doc_ai_results(p) for p in body]
        return "\n".join(c for c in chunks if c).strip()
    return ""


# ---------------------------------------------------------------------------
# Product 1 (extended): Ask RukPay grounded conversational assistant
# ---------------------------------------------------------------------------

_VALID_VOICE_TONES = {"calm", "direct", "confess"}

_LANG_NAME_TO_CODE = {
    "marathi": "mr-IN",
    "मराठी": "mr-IN",
    "hindi": "hi-IN",
    "hinglish": "hi-IN",
    "हिंदी": "hi-IN",
    "हिन्दी": "hi-IN",
    "tamil": "ta-IN",
    "தமிழ்": "ta-IN",
    "telugu": "te-IN",
    "తెలుగు": "te-IN",
    "bengali": "bn-IN",
    "bangla": "bn-IN",
    "বাংলা": "bn-IN",
    "gujarati": "gu-IN",
    "ગુજરાતી": "gu-IN",
    "kannada": "kn-IN",
    "ಕನ್ನಡ": "kn-IN",
    "malayalam": "ml-IN",
    "മലയാളം": "ml-IN",
    "punjabi": "pa-IN",
    "ਪੰਜਾਬੀ": "pa-IN",
    "odia": "od-IN",
    "oriya": "od-IN",
    "ଓଡ଼ିଆ": "od-IN",
    "english": "en-IN",
    "अंग्रेज़ी": "en-IN",
    "इंग्रजी": "en-IN",
}

_DEVANAGARI_DIGITS = str.maketrans("०१२३४५६७८९", "0123456789")


def _normalize_digits(text: str) -> str:
    return (text or "").translate(_DEVANAGARI_DIGITS)


def resolve_detected_language(detected: Optional[str], fallback: str = "hi-IN") -> str:
    """Normalize Saaras detected language code to one of our 11 verified LANGUAGE_CONFIG codes."""
    raw = str(detected or "").strip().lower().replace("_", "-")
    if not raw or raw == "unknown":
        return fallback if fallback in LANGUAGE_CONFIG else "hi-IN"
    aliases = {
        "or": "od-IN",
        "or-in": "od-IN",
        "od": "od-IN",
        "hi": "hi-IN",
        "ta": "ta-IN",
        "mr": "mr-IN",
        "bn": "bn-IN",
        "te": "te-IN",
        "gu": "gu-IN",
        "kn": "kn-IN",
        "ml": "ml-IN",
        "pa": "pa-IN",
        "en": "en-IN",
    }
    if raw in aliases:
        return aliases[raw]
    for code in LANGUAGE_CONFIG:
        if code.lower() == raw:
            return code
    prefix = raw.split("-")[0]
    if prefix in aliases:
        return aliases[prefix]
    return fallback if fallback in LANGUAGE_CONFIG else "hi-IN"


def detect_voice_action(
    question: str,
    breakdown: Optional[Dict[str, Any]] = None,
) -> Optional[Dict[str, Any]]:
    """
    Deterministically detect safe, confirm-gated UI actions requested by voice or text
    across English, Hinglish, and Indic scripts (Devanagari, Tamil, Telugu, etc.).
    Never modifies merchant checkboxes or submits payments; returns a small UI action chip.
    """
    text = _normalize_digits((question or "").strip())
    if not text:
        return None
    low = text.lower()

    # 1. Switch language / translate request (English, Hinglish, and native script names)
    lang_verbs = r"(?:in|to|mein|me|madhe|madhye|la|lo|te|re|say|explain|switch|translate|speak|tell|sang|sanga|bolo|bol|batao|bata|समझाओ|बताओ|बोलो|सांग|सांगा|சொல்லு|చెప్పు|বলো)"
    for name, code in _LANG_NAME_TO_CODE.items():
        is_latin = name.isascii()
        pat_name = rf"\b{re.escape(name)}\b" if is_latin else re.escape(name)
        if re.search(pat_name, low):
            if not is_latin or re.search(lang_verbs, low) or len(low.split()) <= 3:
                return {
                    "type": "TRANSLATE_BREAKDOWN",
                    "target_language_code": code,
                    "label": f"Switch to {LANGUAGE_CONFIG[code]['label']}",
                }

    # 2. Local budget check (handles both "budget 1500" AND "1500 ka budget hai" / "बजट 1500")
    if breakdown is not None and re.search(r"(?:budget|limit|cap|under|below|बजट|बजेट|लिमिट)", low):
        bm = (
            re.search(r"(?:budget|limit|cap|under|below|बजट|बजेट|लिमिट)[^\d₹]{0,16}(?:₹|rs\.?\s*)?(\d{2,7}(?:,\d{3})*(?:\.\d{1,2})?)", low)
            or re.search(r"(?:₹|rs\.?\s*)?(\d{2,7}(?:,\d{3})*(?:\.\d{1,2})?)[^\d]{0,18}(?:budget|limit|cap|बजट|बजेट|लिमिट)", low)
        )
        if bm:
            raw_num = bm.group(1).replace(",", "")
            try:
                budget_paise = int(round(float(raw_num) * 100))
            except ValueError:
                budget_paise = 0
            if budget_paise > 0:
                total_p = int(breakdown["total_before_paise"])
                delta_p = budget_paise - total_p
                fits = delta_p >= 0
                abs_inr = format_inr(abs(delta_p), include_symbol=True)
                bud_inr = format_inr(budget_paise, include_symbol=True)
                return {
                    "type": "CHECK_BUDGET",
                    "budget_paise": budget_paise,
                    "total_paise": total_p,
                    "delta_paise": delta_p,
                    "fits": fits,
                    "label": f"{bud_inr} budget · {abs_inr} {'under' if fits else 'over'}",
                }

    # 3. Highlight a matching fee row on the active store page (English, Hinglish, Marathi/Hindi)
    show_re = r"(?:\b(?:show|where|highlight|find|locate|dikha|dikhao|dikhana|batana|dakhav|dakhva|dakhwa)\b|दिखा|दिखाओ|दाखव|दाखवा|காட்டு|చూపించు)"
    if breakdown is not None and re.search(show_re, low):
        fee_map = [
            (("surge", "rain", "सर्ज", "रेन"), ("surge", "rain")),
            (("delivery", "डिलिव्हरी", "डिलीवरी", "डिलिवरी"), ("delivery",)),
            (("platform", "प्लैटफॉर्म", "प्लॅटफॉर्म"), ("platform",)),
            (("packaging", "packing", "पॅकेजिंग", "पैकेजिंग"), ("packaging", "packing")),
            (("handling", "हैंडलिंग", "हँडलिंग"), ("handling",)),
            (("tip", "टिप"), ("tip",)),
            (("donation", "डोनेशन"), ("donation", "feeding")),
            (("gst", "tax", "जीएसटी", "टैक्स", "कर"), ("gst", "tax", "cgst", "sgst")),
            (("small cart", "convenience"), ("small cart", "convenience")),
        ]
        rows = [r for r in breakdown.get("rows", []) if r.get("active") and r.get("source") != "computed_diff"]
        for query_terms, row_terms in fee_map:
            if any(t in low for t in query_terms):
                for row in rows:
                    rlabel = str(row.get("label") or "")
                    rl = rlabel.lower()
                    if any(rt in rl for rt in row_terms):
                        return {
                            "type": "SHOW_FEE_ROW",
                            "query": rlabel,
                            "amount_paise": int(row.get("amount_paise") or 0),
                            "label": f"Show {rlabel[:32]}",
                        }

    # 4. Voluntary cooldown pause reminder (English, Hinglish, Marathi/Hindi)
    pause_re = r"(?:\b(?:pause|freeze|cool\s*down|cooldown|stop\s+this|hold\s+on|ruk\s*ja|ruk|ruko|thamb|thamba|thambva)\b|पॉज|पॉझ|रुको|रुक|थांब|थांबा|थांबवा|फ्रीज)"
    if re.search(pause_re, low):
        dur_ms = 2 * 60 * 60 * 1000
        dur_label = "2h"
        if re.search(r"(?:\b15\s*(?:m|min|mins|minutes?)\b|15\s*(?:मिनट|मिनिटे?))", low):
            dur_ms, dur_label = 15 * 60 * 1000, "15m"
        elif re.search(r"(?:\b30\s*(?:m|min|mins|minutes?)\b|30\s*(?:मिनट|मिनिटे?)|half\s+hour|आधा\s+घंटा|अर्धा\s+तास)", low):
            dur_ms, dur_label = 30 * 60 * 1000, "30m"
        elif re.search(r"(?:\b(?:1|one)\s*(?:h|hr|hrs|hour|hours)\b|1\s*(?:घंटा|तास)|एक\s*(?:घंटा|तास))", low):
            dur_ms, dur_label = 60 * 60 * 1000, "1h"
        elif re.search(r"(?:\b(?:24|tomorrow|kal)\b|कल|उद्या|24\s*(?:घंटे|तास))", low):
            dur_ms, dur_label = 24 * 60 * 60 * 1000, "24h"
        return {
            "type": "PAUSE_CART",
            "duration_ms": dur_ms,
            "label": f"Start {dur_label} pause",
        }

    return None


async def ask_rukpay_with_105b(
    *,
    question: str,
    breakdown: Optional[Dict[str, Any]] = None,
    budget_limit_paise: Optional[int] = None,
    daily_remaining_paise: Optional[int] = None,
    language_code: str = "en-IN",
    history: Optional[List[Dict[str, str]]] = None,
    tone: str = "direct",
) -> Dict[str, Any]:
    """
    Answer a shopper's question grounded strictly in the active cart breakdown (if any)
    and budget context. Supports tones: calm | direct | confess.
    Never invents cart totals or claims authority to place orders.
    """
    lang_info = LANGUAGE_CONFIG.get(language_code, LANGUAGE_CONFIG["en-IN"])
    q = (question or "").strip()[:500]
    if not q:
        raise ValueError("Question cannot be empty.")
    active_tone = (tone or "direct").strip().lower()
    if active_tone not in _VALID_VOICE_TONES:
        active_tone = "direct"

    context: Dict[str, Any] = {
        "has_active_cart": breakdown is not None,
        "response_language_code": language_code,
        "style": lang_info["style"],
        "tone": active_tone,
    }
    if budget_limit_paise is not None:
        context["shopping_budget"] = format_inr(budget_limit_paise, include_symbol=False)
    if daily_remaining_paise is not None:
        context["daily_remaining_budget"] = format_inr(daily_remaining_paise, include_symbol=False)
    if breakdown is not None:
        context["cart"] = {
            "merchant": breakdown["merchant"],
            "items_subtotal": format_inr(breakdown["items_subtotal_paise"], include_symbol=False),
            "total": format_inr(breakdown["total_before_paise"], include_symbol=False),
            "pre_selected_optional_removable": format_inr(breakdown["removable_paise"], include_symbol=False),
            "remaining_charges": format_inr(breakdown["remaining_charges_paise"], include_symbol=False),
            "revised_total": format_inr(breakdown["total_after_paise"], include_symbol=False),
            "discounts": format_inr(breakdown["discounts_paise"], include_symbol=False),
            "fees": [
                {
                    "label": r["label"],
                    "amount": format_inr(r["amount_paise"], include_symbol=False),
                    "category": r["category"],
                    "removable": r["removable"],
                }
                for r in breakdown["rows"]
                if r["active"]
            ],
        }

    tone_guidance = {
        "calm": "Tone: calm, warm, reassuring, non-judgemental coach. 2–3 concise sentences (max 58 words).",
        "direct": "Tone: sharp, candid, zero-fluff advisor. Lead straight with the rupee impact and a clear next move in 1–2 punchy sentences (max 42 words).",
        "confess": "Tone: cheeky first-person confession AS the checkout page itself admitting the extra charges/add-ons inside the bill, still strictly factual with supplied numbers (max 48 words).",
    }[active_tone]

    system_prompt = (
        "You are RukPay, a sharp Indian shopping and spending voice assistant. "
        "Answer the user's question in the requested language/style. "
        f"{tone_guidance} "
        "No markdown headers, no emojis, no shaming.\n"
        "Strict rules:\n"
        "- If has_active_cart is false, clearly say no cart is currently open and answer the question generally — NEVER invent cart items, merchants, or totals.\n"
        "- If has_active_cart is true, copy every rupee amount EXACTLY from context.cart. Never recalculate or invent numbers.\n"
        "- Never claim you can place orders, make payments, or modify merchant checkboxes.\n"
        "- Do not claim all fees are removable; only optional add-ons can be reviewed.\n"
        "- If pre_selected_optional_removable is 0, do NOT mention 'Rs 0 optional add-on'; focus directly on the real charges and total. If an unclassified charge difference exists, advise checking the bill instead of saying to pay now.\n"
        "- If items_subtotal is 0 while total is greater than 0, the cart is NOT empty — the item subtotal simply wasn't readable from the page layout. Tell the user you see the total bill and ask them to open/scroll Price Details or scan a screenshot instead of saying 'Rs 0 items subtotal' or 'unclassified charge'."
    )

    messages: List[Dict[str, str]] = [{"role": "system", "content": system_prompt}]
    for turn in (history or [])[-4:]:
        role = turn.get("role")
        content = str(turn.get("content") or "").strip()[:300]
        if role in ("user", "assistant") and content:
            messages.append({"role": role, "content": content})
    messages.append(
        {
            "role": "user",
            "content": json.dumps({"context": context, "question": q}, ensure_ascii=False),
        }
    )

    raw, model_used, backup_used = await chat_completion(
        messages=messages,
        temperature=0.45 if active_tone == "confess" else 0.3,
        max_tokens=320,
    )
    answer = raw.strip()[:600]
    action = detect_voice_action(q, breakdown)
    return {
        "answer": answer,
        "grounded_in_cart": breakdown is not None,
        "model": model_used,
        "language_code": language_code,
        "tone": active_tone,
        "action": action,
        "backup_key_used": backup_used,
    }


async def confess_checkout_with_105b(
    breakdown: Dict[str, Any],
    language_code: str = "hi-IN",
    hour_local: Optional[int] = None,
) -> Dict[str, Any]:
    """
    Confess Mode: adopts the candid persona of a checkout dark-pattern algorithm
    revealing why fees and pre-selected add-ons inflate the final bill.
    Grounded strictly in the deterministic integer-paise breakdown.
    """
    lang_info = LANGUAGE_CONFIG.get(language_code, LANGUAGE_CONFIG["hi-IN"])
    system_prompt = (
        "You are playing the candid, witty, slightly mischievous persona of an online checkout page "
        "confessing aloud to the shopper how drip pricing, surge charges, and pre-selected add-ons "
        "pushed their final total higher. Keep it theatrical yet 100% factual and non-defamatory — "
        "frame it clearly as a dark-pattern illustration grounded ONLY in the exact provided rupee figures.\n"
        f"Respond in {lang_info['style']}.\n"
        "Return 2 to 3 crisp spoken sentences (max 52 words). No markdown, no emojis, no invented amounts."
    )
    user_payload = {
        "merchant": breakdown.get("merchant"),
        "hour_local_24h": hour_local,
        "subtotal_inr": breakdown.get("subtotal"),
        "final_total_inr": breakdown.get("total"),
        "default_optional_total_inr": breakdown.get("default_selected_optional_total"),
        "mandatory_charges_total_inr": breakdown.get("mandatory_charges_total"),
        "fees": [
            {"label": f.get("label"), "amount_inr": f.get("amount"), "category": f.get("category")}
            for f in (breakdown.get("fees") or [])[:10]
        ],
    }

    raw, model_used, backup_used = await chat_completion(
        messages=[
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": json.dumps(user_payload, ensure_ascii=False)},
        ],
        temperature=0.55,
        max_tokens=220,
    )
    confession = raw.strip()[:520]
    return {
        "confession": confession,
        "model": model_used,
        "language_code": language_code,
        "backup_key_used": backup_used,
    }


# ---------------------------------------------------------------------------
# Product 6: Sarvam Voice Agents (Samvaad) — optional workspace-gated status
# ---------------------------------------------------------------------------

def get_samvaad_status() -> Dict[str, Any]:
    """
    Report whether Sarvam Voice Agents (Samvaad) workspace credentials are configured.
    Never fakes live access when Samvaad org/workspace/app IDs are missing.
    """
    api_key = os.getenv("SAMVAAD_API_KEY", "").strip()
    org_id = os.getenv("SAMVAAD_ORG_ID", "").strip()
    workspace_id = os.getenv("SAMVAAD_WORKSPACE_ID", "").strip()
    app_id = os.getenv("SAMVAAD_APP_ID", "").strip()
    configured = bool(api_key and org_id and workspace_id and app_id)
    return {
        "configured": configured,
        "base_url": "https://apps.sarvam.ai/api/analytics/v1" if configured else None,
        "note": (
            "Samvaad workspace credentials configured."
            if configured
            else "Requires Samvaad workspace access (SAMVAAD_API_KEY, SAMVAAD_ORG_ID, SAMVAAD_WORKSPACE_ID, SAMVAAD_APP_ID). Ask RukPay uses Saaras v4 + Sarvam 105B + Bulbul directly as the conversational voice flow."
        ),
    }
