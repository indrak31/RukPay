"""Shared safe exception types for all Sarvam AI provider integrations."""

from __future__ import annotations

from fastapi import HTTPException


class SarvamConfigError(RuntimeError):
    """Raised when required provider credentials or workspace IDs are missing."""


class SarvamQuotaError(RuntimeError):
    """Raised when provider returns HTTP 402/429 across configured keys."""


class SarvamAccessError(RuntimeError):
    """Raised when account lacks permission/access for a product (HTTP 401/403)."""


class SarvamUpstreamError(RuntimeError):
    """Raised on upstream HTTP or network failure (safe public message only)."""


class SarvamInvalidOutputError(RuntimeError):
    """Raised when provider returns malformed JSON or invalid structured fields."""


def map_provider_error(exc: Exception) -> HTTPException:
    if isinstance(exc, SarvamConfigError):
        return HTTPException(status_code=503, detail=str(exc))
    if isinstance(exc, SarvamAccessError):
        return HTTPException(status_code=403, detail=str(exc))
    if isinstance(exc, SarvamQuotaError):
        return HTTPException(status_code=429, detail=str(exc))
    if isinstance(exc, SarvamInvalidOutputError):
        return HTTPException(status_code=502, detail=f"Invalid AI response: {exc}")
    if isinstance(exc, ValueError):
        return HTTPException(status_code=400, detail=str(exc))
    if isinstance(exc, SarvamUpstreamError):
        return HTTPException(status_code=502, detail=str(exc))
    return HTTPException(status_code=502, detail="AI provider request failed. Please retry.")
