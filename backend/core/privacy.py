"""Privacy helpers, untrusted-text sanitization, and per-session isolation store."""

from __future__ import annotations

import re
import secrets
import time
from typing import Any, Dict, Optional

# Strip likely prompt-injection markers or sensitive tokens before forwarding to LLMs
_PHONE_RE = re.compile(r"\b(?:\+91[\s-]?)?[6-9]\d{9}\b")
_CARD_RE = re.compile(r"\b(?:\d[ -]*?){13,16}\b")
_EMAIL_RE = re.compile(r"\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b")
_OTP_RE = re.compile(r"\b(otp|upi\s*pin|cvv|password)\s*[:=]?\s*\d{3,8}\b", re.IGNORECASE)


def redact_sensitive_text(text: str, max_len: int = 1000) -> str:
    """Remove obvious phone numbers, card-like digits, emails, and OTP/PIN patterns."""
    cleaned = str(text or "")
    cleaned = _CARD_RE.sub("[REDACTED_CARD]", cleaned)
    cleaned = _PHONE_RE.sub("[REDACTED_PHONE]", cleaned)
    cleaned = _EMAIL_RE.sub("[REDACTED_EMAIL]", cleaned)
    cleaned = _OTP_RE.sub("[REDACTED_SECRET]", cleaned)
    return cleaned.strip()[:max_len]


def normalize_odia_code(code: str, *, use_or: bool = False) -> str:
    """Sarvam REST APIs differ on Odia: Translate/TTS/STT use od-IN; Dictate uses or-IN."""
    if code in ("od-IN", "or-IN"):
        return "or-IN" if use_or else "od-IN"
    return code


class SessionStore:
    """
    In-memory TTL store giving each Voice Agent / tool session an isolated
    bearer token and snapshot so sessions can never access each other's data.
    """

    def __init__(self, ttl_seconds: int = 1800, max_sessions: int = 500) -> None:
        self._ttl = ttl_seconds
        self._max = max_sessions
        self._sessions: Dict[str, Dict[str, Any]] = {}

    def _prune(self, now: float) -> None:
        expired = [k for k, v in self._sessions.items() if now - v["created_at"] > self._ttl]
        for k in expired:
            self._sessions.pop(k, None)
        if len(self._sessions) > self._max:
            oldest = sorted(self._sessions.items(), key=lambda kv: kv[1]["created_at"])
            for k, _ in oldest[: len(self._sessions) - self._max]:
                self._sessions.pop(k, None)

    def create(self, context_data: Dict[str, Any]) -> Dict[str, Any]:
        now = time.time()
        self._prune(now)
        session_id = f"va_{secrets.token_urlsafe(12)}"
        token = secrets.token_urlsafe(24)
        self._sessions[session_id] = {
            "session_id": session_id,
            "token": token,
            "created_at": now,
            "expires_at": now + self._ttl,
            "context": context_data,
            "tool_calls": [],
        }
        return {
            "session_id": session_id,
            "session_token": token,
            "expires_in": self._ttl,
        }

    def get_authorized(self, session_id: str, token: Optional[str]) -> Optional[Dict[str, Any]]:
        now = time.time()
        self._prune(now)
        entry = self._sessions.get(session_id)
        if not entry or not token:
            return None
        if not secrets.compare_digest(entry["token"], token):
            return None
        return entry

    def delete(self, session_id: str, token: Optional[str]) -> bool:
        entry = self.get_authorized(session_id, token)
        if not entry:
            return False
        self._sessions.pop(session_id, None)
        return True
