"""
Product 11 — Sarvam Cowork / Managed Agents (RukPay Savings Analyst)
Official docs:
  https://www.sarvam.ai/indus-cowork
  https://docs.sarvam.ai/managed-agents/quickstart
  https://docs.sarvam.ai/managed-agents/features/send-messages
  https://docs.sarvam.ai/managed-agents/features/function-tools

REST endpoint: POST https://chat.sarvamclaw.sarvam.ai/v1/responses
Headers: Authorization: Bearer <SARVAM_API_KEY>, X-Panja-Origin: managed_agents

Supports narrowly scoped read-only aggregate tools:
  - get_weekly_spending_summary
  - get_merchant_fee_summary
  - get_verified_savings
  - get_budget_performance

Requires explicit user consent before sending aggregate spending history.
Never fakes Cowork execution when workspace/agent access is missing.
"""

from __future__ import annotations

import json
import os
import secrets
import uuid
from typing import Any, Dict, List, Optional

import httpx

from billing import format_inr
from core.errors import SarvamConfigError, SarvamInvalidOutputError
from core.http import post_with_key_fallback, raise_safe_http_error

COWORK_BASE = os.getenv("SARVAM_COWORK_BASE_URL", "https://chat.sarvamclaw.sarvam.ai").rstrip("/")
COWORK_TOOLS = (
    "get_weekly_spending_summary",
    "get_merchant_fee_summary",
    "get_verified_savings",
    "get_budget_performance",
)

# Simple in-memory job registry for status polling / cancellation
_cowork_jobs: Dict[str, Dict[str, Any]] = {}


def get_cowork_status() -> Dict[str, Any]:
    agent_id = os.getenv("SARVAM_COWORK_AGENT_ID", "").strip()
    configured = bool(agent_id)
    return {
        "configured": configured,
        "status": "CONFIGURED" if configured else "BLOCKED_BY_ACCESS",
        "base_url": COWORK_BASE,
        "tools": list(COWORK_TOOLS),
        "required_env": ["SARVAM_API_KEY", "SARVAM_COWORK_AGENT_ID"],
        "note": (
            "Cowork Managed Agent ID configured."
            if configured
            else "Requires a configured Cowork / Managed Agent ID (SARVAM_COWORK_AGENT_ID). Tool dispatch, consent gate, and cancellation logic are implemented and mock-tested."
        ),
    }


def build_aggregate_tool_outputs(summary: Dict[str, Any]) -> Dict[str, Dict[str, Any]]:
    """Produce isolated, read-only aggregate tool outputs (no product names, URLs, or PII)."""
    checkouts = int(summary.get("checkouts_this_week") or 0)
    total_p = max(0, int(summary.get("total_reviewed_paise") or 0))
    platform_p = max(0, int(summary.get("platform_fees_paise") or 0))
    delivery_p = max(0, int(summary.get("delivery_fees_paise") or 0))
    optional_p = max(0, int(summary.get("optional_expenses_paise") or 0))
    verified_p = max(0, int(summary.get("live_verified_saved_paise") or 0))
    paused_p = max(0, int(summary.get("active_paused_paise") or 0))
    late_night = max(0, int(summary.get("late_night_checkouts") or 0))
    weekly_limit_p = summary.get("weekly_limit_paise")

    merchants = {
        str(k)[:40]: format_inr(max(0, int(v)))
        for k, v in (summary.get("merchant_spend_paise") or {}).items()
    }

    return {
        "get_weekly_spending_summary": {
            "reporting_period": "Last 7 days",
            "checkouts_reviewed": checkouts,
            "total_reviewed": format_inr(total_p),
            "late_night_checkouts": late_night,
            "data_coverage": "available" if checkouts > 0 else "insufficient",
        },
        "get_merchant_fee_summary": {
            "platform_and_handling_fees": format_inr(platform_p),
            "delivery_and_surge_fees": format_inr(delivery_p),
            "optional_extras_seen": format_inr(optional_p),
            "by_merchant": merchants,
        },
        "get_verified_savings": {
            "verified_savings": format_inr(verified_p),
            "paused_cart_value_not_savings": format_inr(paused_p),
        },
        "get_budget_performance": {
            "weekly_budget": format_inr(weekly_limit_p) if isinstance(weekly_limit_p, int) else None,
            "status": (
                "not_set"
                if not isinstance(weekly_limit_p, int)
                else ("within_budget" if total_p <= weekly_limit_p else "over_budget")
            ),
            "difference": (
                format_inr(weekly_limit_p - total_p) if isinstance(weekly_limit_p, int) else None
            ),
        },
    }


def cancel_cowork_job(job_id: str) -> bool:
    job = _cowork_jobs.get(job_id)
    if not job:
        return False
    job["cancelled"] = True
    job["status"] = "cancelled"
    return True


def get_cowork_job(job_id: str) -> Optional[Dict[str, Any]]:
    return _cowork_jobs.get(job_id)


async def generate_weekly_plan_with_cowork(
    *,
    summary: Dict[str, Any],
    language_code: str = "en-IN",
    agent_id: Optional[str] = None,
) -> Dict[str, Any]:
    """
    Invoke Sarvam Cowork / Managed Agents API (POST /v1/responses) using ONLY
    aggregate approved records.
    """
    target_agent = (agent_id or os.getenv("SARVAM_COWORK_AGENT_ID", "")).strip()
    if not target_agent:
        raise SarvamConfigError(
            "Sarvam Cowork agent is not configured (set SARVAM_COWORK_AGENT_ID after creating a Cowork agent)."
        )

    job_id = f"cw_{secrets.token_urlsafe(8)}"
    _cowork_jobs[job_id] = {"job_id": job_id, "status": "running", "cancelled": False}

    tool_outputs = build_aggregate_tool_outputs(summary)
    prompt = (
        "You are RukPay Savings Analyst. Review ONLY the approved aggregate weekly spending data below. "
        "Do not invent missing records or treat paused carts as verified savings. "
        f"Respond in language {language_code} with concise structured sections: "
        "1) Reporting period & data coverage, 2) Budget summary, 3) Fee observations, "
        "4) Three practical recommendations, 5) Unknown/incomplete info, 6) Next week's goals.\n\n"
        f"Approved aggregate tool data:\n{tool_outputs}"
    )

    timeout = httpx.Timeout(45.0, connect=8.0)
    try:
        async with httpx.AsyncClient(timeout=timeout) as client:
            # Step 1: Create a Managed Agents conversation for the configured agentId
            conv_resp, used_backup = await post_with_key_fallback(
                client,
                f"{COWORK_BASE}/v1/conversations",
                json_payload={"agentId": target_agent},
                auth_mode="bearer",
                extra_headers={"X-Panja-Origin": "managed_agents"},
            )
            if conv_resp.status_code == 409:
                body_text = conv_resp.text or ""
                _cowork_jobs[job_id]["status"] = "failed"
                if "AGENT_NOT_DEPLOYED" in body_text:
                    raise SarvamConfigError(
                        "Your Cowork agent is created but not deployed yet. Open Sarvam Cowork → Agents → RukPay and deploy it, then retry."
                    )
                raise_safe_http_error(conv_resp, "Sarvam Cowork")
            if conv_resp.status_code not in (200, 201):
                _cowork_jobs[job_id]["status"] = "failed"
                raise_safe_http_error(conv_resp, "Sarvam Cowork")

            conv_data = conv_resp.json()
            conv_id = str(conv_data.get("id") or conv_data.get("conversationId") or "").strip()
            if not conv_id:
                _cowork_jobs[job_id]["status"] = "failed"
                raise SarvamInvalidOutputError("Cowork did not return a conversation id.")

            # Step 2: Send user message via POST /v1/responses using Managed Agents schema
            payload = {
                "id": conv_id,
                "message": {
                    "id": str(uuid.uuid4()),
                    "role": "user",
                    "parts": [{"type": "text", "text": prompt}],
                },
                "stream": True,
            }
            resp, b2 = await post_with_key_fallback(
                client,
                f"{COWORK_BASE}/v1/responses",
                json_payload=payload,
                auth_mode="bearer",
                extra_headers={"X-Panja-Origin": "managed_agents"},
            )
            used_backup = used_backup or b2
    except Exception:
        _cowork_jobs[job_id]["status"] = "failed"
        raise

    if _cowork_jobs[job_id]["cancelled"]:
        return {"job_id": job_id, "status": "cancelled", "report": None}

    if resp.status_code not in (200, 201, 202):
        _cowork_jobs[job_id]["status"] = "failed"
        raise_safe_http_error(resp, "Sarvam Cowork")

    try:
        ct = (resp.headers.get("content-type") or "").lower()
        if "text/event-stream" in ct or resp.text.lstrip().startswith(("data:", "event:")):
            text = _extract_sse_text(resp.text)
        else:
            body = resp.json()
            text = _extract_responses_text(body)
    except Exception as exc:
        _cowork_jobs[job_id]["status"] = "failed"
        raise SarvamInvalidOutputError("Cowork returned unexpected response format.") from exc

    if not text:
        _cowork_jobs[job_id]["status"] = "failed"
        raise SarvamInvalidOutputError("Cowork returned an empty report.")

    _cowork_jobs[job_id]["status"] = "completed"
    return {
        "job_id": job_id,
        "agent_id": target_agent,
        "status": "completed",
        "report": text[:4000],
        "tool_data_used": tool_outputs,
        "backup_key_used": used_backup,
    }


def _extract_sse_text(raw_sse: str) -> str:
    parts: List[str] = []
    for line in (raw_sse or "").splitlines():
        s = line.strip()
        if not s.startswith("data:"):
            continue
        data_str = s[5:].strip()
        if not data_str or data_str == "[DONE]":
            continue
        try:
            obj = json.loads(data_str)
        except Exception:
            continue
        t = _extract_responses_text(obj)
        if t:
            parts.append(t)
    return "".join(parts).strip()


def _extract_responses_text(body: Any) -> str:
    if isinstance(body, dict):
        if isinstance(body.get("delta"), str) and body["delta"]:
            return body["delta"]
        if isinstance(body.get("output_text"), str) and body["output_text"].strip():
            return body["output_text"].strip()
        if isinstance(body.get("text"), str) and body["text"].strip():
            return body["text"].strip()
        if isinstance(body.get("parts"), list):
            p = [x.get("text", "") for x in body["parts"] if isinstance(x, dict) and isinstance(x.get("text"), str)]
            if p:
                return "".join(p).strip()
        output = body.get("output")
        if isinstance(output, list):
            parts: List[str] = []
            for item in output:
                if isinstance(item, dict):
                    for c in (item.get("content") or item.get("parts") or []):
                        if isinstance(c, dict) and isinstance(c.get("text"), str):
                            parts.append(c["text"])
            if parts:
                return "\n".join(parts).strip()
    return ""
