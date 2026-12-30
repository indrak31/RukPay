"""
Privacy-first anonymous aggregate usage stats backed by Supabase RPCs.

Strictly zero PII:
  - Never stores IPs, emails, URLs, product names, or cart contents.
  - Accepts only an optional SHA-256 hex digest of a locally generated random UUID
    to count unique installs and active users (today / 7 days).
  - All writes are fire-and-forget background tasks so user latency is unaffected.
  - Fails gracefully to zeroed stats when Supabase env vars are unset (tests/local).
"""

from __future__ import annotations

import asyncio
import os
import re
import time
from typing import Any, Dict, Optional

import httpx

_ALLOWED_KEYS = frozenset(
    {
        "downloads",
        "audits",
        "deal_checks",
        "voice_turns",
        "bill_scans",
        "ask_queries",
        "web_visits",
        "ping",
    }
)
_HASH_RE = re.compile(r"^[0-9a-f]{64}$")
_CACHE_TTL_SEC = 15.0
_stats_cache: Dict[str, Any] = {"ts": 0.0, "data": None}
_bg_tasks: set[asyncio.Task[None]] = set()


def _get_supabase_config() -> tuple[str, str]:
    url = os.getenv("SUPABASE_URL", "").strip().rstrip("/")
    key = (
        os.getenv("SUPABASE_PUBLISHABLE_KEY", "").strip()
        or os.getenv("SUPABASE_ANON_KEY", "").strip()
    )
    return url, key


def is_stats_configured() -> bool:
    url, key = _get_supabase_config()
    return bool(url.startswith("https://") and key)


def validate_client_hash(raw: Optional[str]) -> Optional[str]:
    if not raw:
        return None
    cleaned = str(raw).strip().lower()
    return cleaned if _HASH_RE.fullmatch(cleaned) else None


def _supabase_headers(key: str) -> Dict[str, str]:
    headers = {
        "apikey": key,
        "Content-Type": "application/json",
    }
    # Legacy JWT anon keys also work with Authorization Bearer; sb_publishable_ works via apikey header.
    if key.startswith("eyJ"):
        headers["Authorization"] = f"Bearer {key}"
    return headers


async def record_event(key: str, client_hash: Optional[str] = None) -> bool:
    if key not in _ALLOWED_KEYS:
        return False
    url, api_key = _get_supabase_config()
    if not url.startswith("https://") or not api_key:
        return False
    payload: Dict[str, Any] = {"p_key": key}
    valid_hash = validate_client_hash(client_hash)
    if valid_hash:
        payload["p_client_hash"] = valid_hash
    try:
        async with httpx.AsyncClient(timeout=4.0) as client:
            resp = await client.post(
                f"{url}/rest/v1/rpc/record_rukpay_event",
                headers=_supabase_headers(api_key),
                json=payload,
            )
            if resp.status_code in (200, 204):
                _stats_cache["ts"] = 0.0
                return True
    except Exception:
        return False
    return False


def track_event_bg(key: str, client_hash: Optional[str] = None) -> None:
    """Schedule a non-blocking event write without adding latency or crashing requests."""
    if key not in _ALLOWED_KEYS or not is_stats_configured():
        return
    try:
        loop = asyncio.get_running_loop()
    except RuntimeError:
        return
    task = loop.create_task(_safe_record(key, client_hash))
    _bg_tasks.add(task)
    task.add_done_callback(_bg_tasks.discard)


async def _safe_record(key: str, client_hash: Optional[str]) -> None:
    try:
        await record_event(key, client_hash)
    except Exception:
        pass


def _empty_stats(*, persistent: bool = False) -> Dict[str, Any]:
    return {
        "persistent": persistent,
        "unique_users_total": 0,
        "active_today": 0,
        "active_7d": 0,
        "counters": {
            "downloads": 0,
            "audits": 0,
            "deal_checks": 0,
            "voice_turns": 0,
            "bill_scans": 0,
            "ask_queries": 0,
            "web_visits": 0,
            "unique_installs": 0,
        },
        "daily_14d": [],
        "updated_at": None,
    }


async def fetch_stats() -> Dict[str, Any]:
    url, api_key = _get_supabase_config()
    if not url.startswith("https://") or not api_key:
        return _empty_stats(persistent=False)

    now = time.monotonic()
    cached = _stats_cache.get("data")
    if cached is not None and (now - _stats_cache["ts"]) < _CACHE_TTL_SEC:
        return cached

    try:
        async with httpx.AsyncClient(timeout=5.0) as client:
            resp = await client.post(
                f"{url}/rest/v1/rpc/get_rukpay_stats",
                headers=_supabase_headers(api_key),
                json={},
            )
            if resp.status_code != 200:
                return _empty_stats(persistent=False)
            body = resp.json()
            if not isinstance(body, dict):
                return _empty_stats(persistent=False)
            out = {
                "persistent": True,
                "unique_users_total": int(body.get("unique_users_total") or 0),
                "active_today": int(body.get("active_today") or 0),
                "active_7d": int(body.get("active_7d") or 0),
                "counters": body.get("counters") or {},
                "daily_14d": body.get("daily_14d") or [],
                "updated_at": body.get("updated_at"),
            }
            _stats_cache["ts"] = now
            _stats_cache["data"] = out
            return out
    except Exception:
        return cached if cached is not None else _empty_stats(persistent=False)
