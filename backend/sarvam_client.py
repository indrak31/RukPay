"""
Sarvam AI API client for RukPay (Checkout Intercept).
Uses four Sarvam AI capabilities natively:
  1. Sarvam 105B (chat completions) - dark-pattern explanation, risk scoring & rebuttal verdict
  2. Bulbul (text-to-speech) - spoken reality check in 10 Indian languages + English
  3. Saaras (speech-to-text) - live voice defense transcription with codemix support
  4. Sarvam Translate / Mayura (translate) - fee breakdown translation (counted as one product)

Never fabricates keyword-only verdicts as AI decisions, never logs API keys,
and never leaks raw provider error bodies to public clients.
"""

from __future__ import annotations

import base64
import json
import logging
import os
import re
from typing import Any, Dict, List, Optional, Tuple

import httpx
from dotenv import load_dotenv

from billing import (
    build_trusted_voice_script,
    format_inr,
    verify_amounts_preserved,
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


class SarvamConfigError(RuntimeError):
    """Raised when SARVAM_API_KEY is missing or placeholder."""


class SarvamQuotaError(RuntimeError):
    """Raised when Sarvam returns HTTP 402/429 across all configured keys."""


class SarvamUpstreamError(RuntimeError):
    """Raised on upstream HTTP or network failure (safe public message only)."""


class SarvamInvalidOutputError(RuntimeError):
    """Raised when Sarvam returns malformed JSON or invalid structured fields."""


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
            str(validated["risk_score"]),
            "2",
            "0",
        ]
        + [r["amount"] for r in trusted_summary["classified_rows"]]
    )
    if breakdown.get("budget"):
        b = breakdown["budget"]
        allowed_nums_src += f" {format_inr(b['limit_paise'], include_symbol=False)} {format_inr(abs(b['before_delta_paise']), include_symbol=False)} {format_inr(abs(b['after_delta_paise']), include_symbol=False)}"

    # Check if model invented any unknown currency amount in voice_script
    money_mentions = re.findall(r"(?:₹|Rs\.?|INR)\s*(\d[\d,]*(?:\.\d{1,2})?)", validated["voice_script"], re.IGNORECASE)
    allowed_ok = True
    unsupported: List[str] = []
    if money_mentions:
        src_tokens = set(re.findall(r"\d+", allowed_nums_src.replace(",", "")))
        for m in money_mentions:
            norm = m.replace(",", "").rstrip("0").rstrip(".") if "." in m else m.replace(",", "")
            if norm and norm.split(".")[0] not in src_tokens:
                allowed_ok = False
                unsupported.append(m)

    if not allowed_ok:
        validated["voice_script"] = build_trusted_voice_script(breakdown, hour_local=hour_local)
        validated["amounts_replaced_by_code"] = True
        validated["unsupported_claims"] = unsupported
    else:
        validated["amounts_replaced_by_code"] = False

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
