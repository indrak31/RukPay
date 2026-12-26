"""Shared Sarvam HTTP client helpers: auth, key failover, safe errors, JSON parsing."""

from __future__ import annotations

import json
import logging
import os
import re
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import httpx
from dotenv import load_dotenv

from core.errors import (
    SarvamAccessError,
    SarvamConfigError,
    SarvamQuotaError,
    SarvamUpstreamError,
)

load_dotenv(Path(__file__).resolve().parent.parent / ".env")

logger = logging.getLogger(__name__)
SARVAM_BASE = "https://api.sarvam.ai"
_FALLBACK_STATUS_CODES = {402, 429}
_PLACEHOLDER_KEYS = {"", "your_indus_api_key_here"}


def get_api_keys() -> List[str]:
    candidates = [
        os.getenv("SARVAM_API_KEY", "").strip(),
        os.getenv("SARVAM_API_KEY_FALLBACK", "").strip(),
    ]
    keys: List[str] = []
    for key in candidates:
        if key and key not in _PLACEHOLDER_KEYS and key not in keys:
            keys.append(key)
    if not keys:
        raise SarvamConfigError("Sarvam AI API key is not configured on the server.")
    return keys


def is_sarvam_configured() -> Tuple[bool, bool]:
    primary = os.getenv("SARVAM_API_KEY", "").strip()
    fallback = os.getenv("SARVAM_API_KEY_FALLBACK", "").strip()
    p_ok = bool(primary and primary not in _PLACEHOLDER_KEYS)
    f_ok = bool(fallback and fallback not in _PLACEHOLDER_KEYS)
    return (p_ok or f_ok, f_ok)


async def post_with_key_fallback(
    client: httpx.AsyncClient,
    url: str,
    *,
    json_payload: Optional[Dict[str, Any]] = None,
    files: Optional[Dict[str, Any]] = None,
    data: Optional[Dict[str, Any]] = None,
    extra_headers: Optional[Dict[str, str]] = None,
    auth_mode: str = "subscription_key",
) -> Tuple[httpx.Response, bool]:
    """POST to Sarvam API with optional backup-key failover on HTTP 402/429."""
    keys = get_api_keys()
    resp: Optional[httpx.Response] = None
    used_backup = False
    for idx, api_key in enumerate(keys):
        headers: Dict[str, str] = {}
        if auth_mode == "bearer":
            headers["Authorization"] = f"Bearer {api_key}"
        elif auth_mode == "x_api_key":
            headers["X-API-Key"] = api_key
        else:
            headers["api-subscription-key"] = api_key
        if json_payload is not None:
            headers["Content-Type"] = "application/json"
        if extra_headers:
            headers.update(extra_headers)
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
            logger.warning("Sarvam primary key returned HTTP %s on %s; retrying backup.", resp.status_code, url)
            used_backup = True
            continue
        return resp, used_backup

    if resp is None:
        raise SarvamConfigError("Sarvam AI API key is not configured on the server.")
    return resp, used_backup


def raise_safe_http_error(resp: httpx.Response, service_label: str) -> None:
    if resp.status_code in _FALLBACK_STATUS_CODES:
        raise SarvamQuotaError(
            f"{service_label} quota or rate limit reached (HTTP {resp.status_code}). Please retry later."
        )
    if resp.status_code in (401, 403):
        raise SarvamAccessError(
            f"{service_label} access denied or invalid key (HTTP {resp.status_code}). Verify account access."
        )
    if resp.status_code == 404:
        raise SarvamUpstreamError(f"{service_label} endpoint or model not available (HTTP 404).")
    raise SarvamUpstreamError(f"{service_label} failed with HTTP {resp.status_code}.")


def extract_json_block(text: str) -> Optional[Dict[str, Any]]:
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
    start, end = text.find("{"), text.rfind("}")
    if start != -1 and end > start:
        try:
            parsed = json.loads(text[start : end + 1])
            if isinstance(parsed, dict):
                return parsed
        except Exception:
            pass
    return None
