"""
Sarvam AI API client for RukPay (Checkout Intercept).
Uses four Sarvam AI products natively:
  1. Sarvam 105B (chat completions) - dark-pattern audit, risk scoring & rebuttal verdict
  2. Bulbul (text-to-speech) - live spoken reality check in 10 Indian languages + English
  3. Saaras (speech-to-text) - live voice defense transcription with codemix support
  4. Sarvam Translate / Mayura (translate) - live checkout fee & breakdown translation
"""

from __future__ import annotations

import json
import logging
import os
import re
from typing import Any, Dict, List, Optional

import httpx
from dotenv import load_dotenv

load_dotenv()

logger = logging.getLogger(__name__)
SARVAM_BASE = "https://api.sarvam.ai"
_FALLBACK_STATUS_CODES = {402, 429}
_PLACEHOLDER_KEYS = {"", "your_indus_api_key_here"}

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
            "SARVAM_API_KEY is not configured. Copy backend/.env.example to backend/.env "
            "and add your key from https://indus.sarvam.ai/key-management"
        )
    return keys


def _get_api_key() -> str:
    return _get_api_keys()[0]


async def _post_with_key_fallback(
    client: httpx.AsyncClient,
    url: str,
    *,
    json_payload: Optional[Dict[str, Any]] = None,
    files: Optional[Dict[str, Any]] = None,
    data: Optional[Dict[str, Any]] = None,
) -> httpx.Response:
    """POST to Sarvam API; fail over to SARVAM_API_KEY_FALLBACK on 402/429."""
    keys = _get_api_keys()
    resp: Optional[httpx.Response] = None
    for idx, api_key in enumerate(keys):
        headers = {"api-subscription-key": api_key}
        if json_payload is not None:
            headers["Content-Type"] = "application/json"
        resp = await client.post(
            url,
            headers=headers,
            json=json_payload,
            files=files,
            data=data,
        )
        if resp.status_code in _FALLBACK_STATUS_CODES and idx + 1 < len(keys):
            logger.warning(
                "Sarvam primary key returned HTTP %s on %s; retrying with fallback key.",
                resp.status_code,
                url,
            )
            continue
        return resp
    if resp is None:
        raise SarvamConfigError("No Sarvam API keys configured.")
    return resp


def _extract_json_block(text: str) -> Optional[Dict[str, Any]]:
    text = text.strip()
    # Try direct parse first
    try:
        parsed = json.loads(text)
        if isinstance(parsed, dict):
            return parsed
    except Exception:
        pass

    # Strip markdown fences
    fence = re.search(r"```(?:json)?\s*([\s\S]*?)```", text, re.IGNORECASE)
    if fence:
        try:
            parsed = json.loads(fence.group(1).strip())
            if isinstance(parsed, dict):
                return parsed
        except Exception:
            pass

    # Grab outermost JSON object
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


async def chat_completion(
    messages: List[Dict[str, str]],
    temperature: float = 0.4,
    max_tokens: int = 600,
    model: Optional[str] = None,
    reasoning_effort: Optional[str] = "none",
) -> str:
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

    async with httpx.AsyncClient(timeout=30.0) as client:
        resp = await _post_with_key_fallback(
            client,
            f"{SARVAM_BASE}/v2/chat/completions",
            json_payload=payload,
        )
        if resp.status_code == 404:
            # Fallback to v1 endpoint if needed
            resp = await _post_with_key_fallback(
                client,
                f"{SARVAM_BASE}/v1/chat/completions",
                json_payload=payload,
            )
        resp.raise_for_status()
        data = resp.json()
        message = data["choices"][0].get("message") or {}
        content = message.get("content")
        return (content if isinstance(content, str) else "").strip()


async def analyze_checkout_with_105b(
    merchant: str,
    items: List[Dict[str, Any]],
    subtotal: float,
    total: float,
    fees: List[Dict[str, Any]],
    dark_patterns: List[str],
    hour_local: int,
    passive_stats: Dict[str, Any],
    language_code: str = "en-IN",
) -> Dict[str, Any]:
    lang_info = LANGUAGE_CONFIG.get(language_code, LANGUAGE_CONFIG["en-IN"])
    fee_sum = round(sum(float(f.get("amount", 0) or 0) for f in fees), 2)
    extra_above_subtotal = round(max(0.0, total - subtotal), 2)
    junk_total = round(max(fee_sum, extra_above_subtotal), 2)

    system_prompt = (
        "You are RukPay, a sharp, zero-BS Indian checkout guardian that stops dark-pattern "
        "fees and impulse spending BEFORE the user clicks Pay. "
        "Return ONLY valid JSON with these exact keys:\n"
        '{"risk_score": <int 0-100>, "risk_level": "<LOW|MEDIUM|HIGH|CRITICAL>", '
        '"verdict": "<ALLOW|STRIP_FIRST|FREEZE>", '
        '"headline": "<max 7 words punchy alert>", '
        '"voice_script": "<2 short punchy sentences, max 38 words, written in the requested language/style, '
        'citing the exact rupee total and junk fee amount. No markdown, no emojis.>", '
        '"tactics_detected": ["<short dark pattern tag>", ...], '
        '"smart_move": "<1 short concrete action sentence>"}\n'
        "Be practical, witty, never preachy or robotic."
    )

    user_payload = {
        "merchant": merchant,
        "item_count": len(items),
        "sample_items": items[:6],
        "subtotal_inr": subtotal,
        "final_total_inr": total,
        "extra_fees_detected": fees,
        "estimated_junk_inr": junk_total,
        "dom_dark_patterns": dark_patterns,
        "local_hour_24h": hour_local,
        "passive_browser_history": passive_stats,
        "response_language_code": language_code,
        "voice_style": lang_info["style"],
    }

    raw = await chat_completion(
        messages=[
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": json.dumps(user_payload, ensure_ascii=False)},
        ],
        temperature=0.35,
        max_tokens=600,
    )
    parsed = _extract_json_block(raw)
    if not parsed:
        # Clean fallback wrapping raw text
        is_high = junk_total >= 50 or hour_local >= 22 or hour_local <= 3
        return {
            "risk_score": 78 if is_high else 42,
            "risk_level": "HIGH" if is_high else "MEDIUM",
            "verdict": "FREEZE" if is_high else "STRIP_FIRST",
            "headline": f"Hold on: ₹{junk_total:.0f} extra fees detected",
            "voice_script": (
                f"Hold on. This {merchant} order is {total:.0f} rupees, including {junk_total:.0f} rupees "
                f"in extra fees. Strip the junk or freeze it for two hours before paying."
            ),
            "tactics_detected": dark_patterns or ["Extra checkout fees"],
            "smart_move": "Uncheck pre-ticked add-ons and wait 2 hours if it's an impulse.",
            "raw_model_note": raw[:200],
        }
    return parsed


async def judge_rebuttal_with_105b(
    merchant: str,
    total: float,
    junk_total: float,
    transcript: str,
    hour_local: int,
    language_code: str = "en-IN",
) -> Dict[str, Any]:
    lang_info = LANGUAGE_CONFIG.get(language_code, LANGUAGE_CONFIG["en-IN"])
    system_prompt = (
        "You are RukPay, a witty, sharp Indian checkout judge. The user just spoke aloud "
        "to defend buying an item right now. Decide fairly whether their excuse is genuine "
        "need/urgency (ALLOW) or impulse rationalization (FREEZE). "
        "Return ONLY valid JSON:\n"
        '{"decision": "<ALLOW|FREEZE>", "confidence": <int 0-100>, '
        '"verdict_title": "<max 6 words>", '
        '"voice_reply": "<max 32 words spoken response in requested language/style, sharp and human, no emojis>", '
        '"reason": "<1 crisp sentence explaining why>"}'
    )
    user_payload = {
        "merchant": merchant,
        "final_total_inr": total,
        "junk_fees_inr": junk_total,
        "local_hour_24h": hour_local,
        "user_spoken_defense": transcript,
        "response_language_code": language_code,
        "voice_style": lang_info["style"],
    }

    raw = await chat_completion(
        messages=[
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": json.dumps(user_payload, ensure_ascii=False)},
        ],
        temperature=0.45,
        max_tokens=450,
    )
    parsed = _extract_json_block(raw)
    if not parsed:
        allow = any(w in transcript.lower() for w in ["medicine", "grocery", "emergency", "gift", "bill", "work"])
        return {
            "decision": "ALLOW" if allow else "FREEZE",
            "confidence": 70,
            "verdict_title": "Approved: legitimate need" if allow else "Nice try — Freeze active",
            "voice_reply": (
                f"Fair point, go ahead with {merchant}, just uncheck the extra fees first."
                if allow
                else f"That sounds like a craving talking. Freeze this {total:.0f} rupee cart for two hours."
            ),
            "reason": "Evaluated from your spoken defense.",
        }
    return parsed


async def synthesize_speech_bulbul(
    text: str,
    language_code: str = "en-IN",
) -> Dict[str, Any]:
    lang_info = LANGUAGE_CONFIG.get(language_code, LANGUAGE_CONFIG["en-IN"])
    primary_model = os.getenv("SARVAM_TTS_MODEL", "bulbul:v4-flash")
    fallback_model = os.getenv("SARVAM_TTS_FALLBACK_MODEL", "bulbul:v3")

    # Clean markdown/emojis so speech sounds crisp
    cleaned = re.sub(r"[*_`#]", "", text).strip()[:500]

    attempts = [
        {"model": primary_model, "speaker": lang_info["v4_speaker"]},
        {"model": fallback_model, "speaker": lang_info["v3_speaker"]},
    ]

    last_err = None
    async with httpx.AsyncClient(timeout=30.0) as client:
        for attempt in attempts:
            payload = {
                "text": cleaned,
                "target_language_code": language_code,
                "model": attempt["model"],
                "speaker": attempt["speaker"],
            }
            resp = await _post_with_key_fallback(
                client,
                f"{SARVAM_BASE}/text-to-speech",
                json_payload=payload,
            )
            if resp.status_code == 200:
                data = resp.json()
                audios = data.get("audios") or []
                if audios:
                    return {
                        "audio_base64": audios[0],
                        "mime_type": "audio/wav",
                        "model": attempt["model"],
                        "speaker": attempt["speaker"],
                        "language_code": language_code,
                    }
            last_err = f"{resp.status_code}: {resp.text[:300]}"

    raise RuntimeError(f"Bulbul TTS failed across models. Last error: {last_err}")


async def transcribe_speech_saaras(
    audio_bytes: bytes,
    filename: str = "defense.webm",
    content_type: str = "audio/webm",
    language_code: str = "unknown",
    mode: str = "codemix",
) -> Dict[str, Any]:
    stt_model = os.getenv("SARVAM_STT_MODEL", "saaras:v4")
    files = {
        "file": (filename, audio_bytes, content_type or "audio/webm"),
    }
    data = {
        "model": stt_model,
        "language_code": language_code,
        "mode": mode,
    }

    async with httpx.AsyncClient(timeout=httpx.Timeout(60.0, connect=10.0)) as client:
        resp = await _post_with_key_fallback(
            client,
            f"{SARVAM_BASE}/speech-to-text",
            files=files,
            data=data,
        )
        resp.raise_for_status()
        out = resp.json()
        return {
            "transcript": out.get("transcript", "").strip(),
            "language_code": out.get("language_code", language_code),
            "model": stt_model,
            "request_id": out.get("request_id"),
        }


async def translate_with_sarvam(
    text: str,
    target_language_code: str,
    source_language_code: str = "en-IN",
    mode: str = "formal",
    model: Optional[str] = None,
) -> Dict[str, Any]:
    """Translate checkout fees and dark-pattern explanations via Sarvam Translate / Mayura."""
    cleaned = text.strip()
    if not cleaned:
        raise ValueError("Text to translate cannot be empty.")

    target = target_language_code if target_language_code in LANGUAGE_CONFIG else "hi-IN"
    source = source_language_code if (source_language_code == "auto" or source_language_code in LANGUAGE_CONFIG) else "en-IN"

    if source == target:
        return {
            "translated_text": cleaned,
            "source_language_code": source,
            "target_language_code": target,
            "model": "passthrough",
            "request_id": None,
        }

    primary_model = model or os.getenv("SARVAM_TRANSLATE_MODEL", "sarvam-translate:v1")
    fallback_model = os.getenv("SARVAM_TRANSLATE_FALLBACK_MODEL", "mayura:v1")
    attempts = [primary_model]
    if fallback_model and fallback_model != primary_model:
        attempts.append(fallback_model)

    last_err = None
    async with httpx.AsyncClient(timeout=30.0) as client:
        for active_model in attempts:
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
            resp = await _post_with_key_fallback(
                client,
                f"{SARVAM_BASE}/translate",
                json_payload=payload,
            )
            if resp.status_code == 200:
                data = resp.json()
                return {
                    "translated_text": (data.get("translated_text") or "").strip(),
                    "source_language_code": data.get("source_language_code", source),
                    "target_language_code": target,
                    "model": active_model,
                    "request_id": data.get("request_id"),
                }
            last_err = f"{resp.status_code}: {resp.text[:300]}"

    raise RuntimeError(f"Sarvam Translate failed across models. Last error: {last_err}")
