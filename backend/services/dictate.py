"""
Product 8 — Sarvam Dictate (Voice Shopping Planner)
Official endpoint: POST https://api.sarvam.ai/v2/dictate
Content-Type: multipart/form-data

Turns short audio clips (<=30s) into polished, punctuated text with filler removal,
normalized numbers, and custom vocabulary support, then deterministically parses
shopping list items & proposed budget (never auto-changing saved budgets).
"""

from __future__ import annotations

import json
import os
import re
from typing import Any, Dict, List, Optional

import httpx

from billing import to_paise
from core.errors import SarvamInvalidOutputError
from core.http import SARVAM_BASE, post_with_key_fallback, raise_safe_http_error
from core.privacy import normalize_odia_code, redact_sensitive_text

SUPPORTED_DICTATE_CODES = {
    "auto", "as-IN", "bn-IN", "brx-IN", "doi-IN", "en-IN", "gu-IN", "hi-IN",
    "kn-IN", "ks-IN", "kok-IN", "mai-IN", "ml-IN", "mni-IN", "mr-IN", "ne-IN",
    "or-IN", "pa-IN", "sa-IN", "sat-IN", "sd-IN", "ta-IN", "te-IN", "ur-IN",
}

_BUDGET_RE = re.compile(
    r"(?:budget|limit|max|maximum|spend|under)\s*(?:is|hai|of|:)?\s*(?:₹|rs\.?|inr)?\s*(\d[\d,]*(?:\.\d{1,2})?)\s*(?:rupees|rs\.?|₹|inr|ka|ke|hai)?|"
    r"(?:₹|rs\.?|inr)\s*(\d[\d,]*(?:\.\d{1,2})?)\s*(?:budget|limit|ka\s+budget)|"
    r"(\d[\d,]*(?:\.\d{1,2})?)\s*(?:rupees|rs\.?|₹|inr)\s*(?:ka\s+)?budget",
    re.IGNORECASE,
)

_LEAD_PHRASES_RE = re.compile(
    r"^(?:i\s+need\s+to\s+buy|i\s+want\s+to\s+buy|buy|get|add|mujhe|humko|mala|enqueue|shopping\s+list\s*:?)\s+",
    re.IGNORECASE,
)
_TRAIL_PHRASES_RE = re.compile(
    r"\s+(?:lena\s+hai|khareedna\s+hai|chahiye|hava\s+ahe|ghenyasathi|need\s+hai|please)$",
    re.IGNORECASE,
)


def parse_shopping_list_text(text: str) -> Dict[str, Any]:
    """
    Deterministically parse dictated/typed shopping text into editable items
    and an optional proposed budget (in integer paise).
    """
    clean = redact_sensitive_text(text, max_len=800)
    if not clean:
        return {"raw_text": "", "items": [], "proposed_budget_paise": None, "note": ""}

    proposed_budget_paise: Optional[int] = None
    body = clean
    bm = _BUDGET_RE.search(clean)
    if bm:
        raw_num = next((g for g in bm.groups() if g), None)
        if raw_num:
            try:
                p = to_paise(raw_num.replace(",", ""))
                if 0 < p <= 500_000_000:
                    proposed_budget_paise = p
            except ValueError:
                pass
        body = (clean[: bm.start()] + " " + clean[bm.end() :]).strip(" ,.;:-")

    # Split clauses by sentence/list punctuation & multilingual conjunctions
    raw_parts = re.split(r"[,;.\n•]+|\s+(?:and|aur|ani|tatha|va|plus|&)\s+", body, flags=re.IGNORECASE)
    items: List[Dict[str, Any]] = []
    seen = set()
    for part in raw_parts:
        s = part.strip(" .:-–—")
        s = _LEAD_PHRASES_RE.sub("", s)
        s = _TRAIL_PHRASES_RE.sub("", s)
        s = _LEAD_PHRASES_RE.sub("", s).strip(" .:-–—")
        if not s or len(s) > 64:
            continue
        # Skip standalone budget filler words
        if re.fullmatch(r"(?:hai|ahe|budget|rupees|rs|inr|ok|okay|please|mera|my|is|the)", s, re.I):
            continue
        norm = s.lower()
        if norm in seen:
            continue
        seen.add(norm)
        items.append({"id": f"li-{len(items)+1}", "name": s[:1].upper() + s[1:], "done": False})
        if len(items) >= 30:
            break

    return {
        "raw_text": clean,
        "items": items,
        "proposed_budget_paise": proposed_budget_paise,
        "budget_requires_confirmation": proposed_budget_paise is not None,
    }


async def dictate_audio(
    audio_bytes: bytes,
    *,
    filename: str = "list.webm",
    content_type: str = "audio/webm",
    language_code: str = "auto",
    mode: str = "codemix",
    vocabulary: Optional[List[str]] = None,
) -> Dict[str, Any]:
    """Call POST https://api.sarvam.ai/v2/dictate for polished shopping notes."""
    if not audio_bytes:
        raise ValueError("Audio clip cannot be empty.")

    lang = normalize_odia_code(language_code or "auto", use_or=True)
    if lang not in SUPPORTED_DICTATE_CODES:
        lang = "auto"

    data: Dict[str, Any] = {
        "language_code": lang,
        "mode": mode if mode in ("transcribe", "codemix", "translit", "verbatim") else "codemix",
        "style": json.dumps({"preset": "clean"}),
    }
    dictate_model = os.getenv("SARVAM_DICTATE_MODEL", "").strip()
    if dictate_model:
        data["model"] = dictate_model
    if vocabulary:
        data["vocabulary"] = json.dumps(vocabulary[:100])

    files = {"file": (filename, audio_bytes, content_type or "audio/webm")}
    timeout = httpx.Timeout(35.0, connect=8.0)
    async with httpx.AsyncClient(timeout=timeout) as client:
        resp, used_backup = await post_with_key_fallback(
            client,
            f"{SARVAM_BASE}/v2/dictate",
            files=files,
            data=data,
        )
        if resp.status_code != 200:
            raise_safe_http_error(resp, "Sarvam Dictate")
        try:
            out = resp.json()
        except Exception as exc:
            raise SarvamInvalidOutputError("Sarvam Dictate returned invalid JSON.") from exc

    polished = str(out.get("text") or out.get("transcript") or "").strip()
    raw_tx = str(out.get("transcript") or polished).strip()
    return {
        "request_id": out.get("request_id"),
        "model": out.get("model") or "dictate",
        "transcript": raw_tx,
        "text": polished,
        "language_code": out.get("language_code") or lang,
        "degraded": out.get("degraded"),
        "corrections": out.get("corrections") or [],
        "backup_key_used": used_backup,
    }
