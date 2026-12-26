"""
Product 9 — Sarvam Voice Agents (Samvaad) — Talk to RukPay
Official docs:
  https://docs.sarvam.ai/voice-agents/overview
  https://docs.sarvam.ai/voice-agents/deploy/sdks/web
  https://docs.sarvam.ai/voice-agents/build/tools/https-tool

Implements:
  - Strict Samvaad workspace configuration reporting (never fakes live access)
  - Per-session isolated bearer tokens (SessionStore) so sessions never cross-read
  - 5 narrowly scoped READ-ONLY HTTPS tool handlers:
      get_current_cart
      get_shopping_budget
      get_fee_breakdown
      get_optional_expenses
      get_spending_summary
"""

from __future__ import annotations

import os
from typing import Any, Dict, List, Optional

from billing import format_inr
from core.privacy import SessionStore

VOICE_AGENT_TOOLS = (
    "get_current_cart",
    "get_shopping_budget",
    "get_fee_breakdown",
    "get_optional_expenses",
    "get_spending_summary",
)

# Dedicated in-memory session store (TTL 30m, constant-time bearer comparison)
voice_sessions = SessionStore(ttl_seconds=1800, max_sessions=500)


def get_voice_agents_status() -> Dict[str, Any]:
    api_key = os.getenv("SAMVAAD_API_KEY", "").strip()
    org_id = os.getenv("SAMVAAD_ORG_ID", "").strip()
    workspace_id = os.getenv("SAMVAAD_WORKSPACE_ID", "").strip()
    app_id = os.getenv("SAMVAAD_APP_ID", "").strip()
    embed_url = os.getenv("SAMVAAD_WEB_URL", "").strip()
    configured = bool(api_key and org_id and workspace_id and app_id)
    return {
        "configured": configured,
        "status": "CONFIGURED" if configured else "BLOCKED_BY_ACCESS",
        "embed_configured": bool(embed_url),
        "tools": list(VOICE_AGENT_TOOLS),
        "analytics_base_url": (
            f"https://apps.sarvam.ai/api/analytics/v1/{org_id}/{workspace_id}/{app_id}"
            if configured
            else None
        ),
        "required_env": [
            "SAMVAAD_API_KEY",
            "SAMVAAD_ORG_ID",
            "SAMVAAD_WORKSPACE_ID",
            "SAMVAAD_APP_ID",
        ],
        "note": (
            "Samvaad Voice Agents workspace credentials configured with read-only HTTPS tools."
            if configured
            else "Requires Samvaad workspace access (SAMVAAD_API_KEY, SAMVAAD_ORG_ID, SAMVAAD_WORKSPACE_ID, SAMVAAD_APP_ID). Read-only HTTPS tool endpoints and session isolation are implemented and mock-tested."
        ),
    }


def execute_read_only_tool(session_entry: Dict[str, Any], tool_name: str) -> Dict[str, Any]:
    """Execute one of the 5 allowed read-only tools strictly against the caller's session snapshot."""
    if tool_name not in VOICE_AGENT_TOOLS:
        raise ValueError(f"Tool '{tool_name}' is not permitted.")

    ctx = session_entry.get("context") or {}
    bd: Optional[Dict[str, Any]] = ctx.get("breakdown")
    summary: Dict[str, Any] = ctx.get("spending_summary") or {}
    budget_paise: Optional[int] = ctx.get("budget_limit_paise")
    daily_paise: Optional[int] = ctx.get("daily_limit_paise")
    weekly_paise: Optional[int] = ctx.get("weekly_limit_paise")

    session_entry.setdefault("tool_calls", []).append(tool_name)

    if tool_name == "get_current_cart":
        if not bd:
            return {"has_cart": False, "message": "No active merchant cart is currently shared in this session."}
        return {
            "has_cart": True,
            "merchant": bd["merchant"],
            "items_subtotal": format_inr(bd["items_subtotal_paise"]),
            "total_payable": format_inr(bd["total_before_paise"]),
            "total_paise": bd["total_before_paise"],
            "revised_total": format_inr(bd["total_after_paise"]),
            "item_count": len(bd.get("items") or []),
            "read_only": True,
        }

    if tool_name == "get_shopping_budget":
        total = bd["total_before_paise"] if bd else None
        return {
            "shopping_budget": format_inr(budget_paise) if budget_paise is not None else None,
            "daily_limit": format_inr(daily_paise) if daily_paise is not None else None,
            "weekly_limit": format_inr(weekly_paise) if weekly_paise is not None else None,
            "budget_remaining": (
                format_inr(budget_paise - total)
                if (budget_paise is not None and total is not None)
                else None
            ),
            "read_only": True,
        }

    if tool_name == "get_fee_breakdown":
        if not bd:
            return {"has_cart": False, "fees": [], "message": "No active bill shared."}
        fees = [
            {
                "label": r["label"],
                "amount": format_inr(r["amount_paise"]),
                "amount_paise": r["amount_paise"],
                "category": r["category"],
                "removable": bool(r.get("removable")),
            }
            for r in (bd.get("rows") or [])
            if r.get("active")
        ]
        return {
            "has_cart": True,
            "mandatory_charges": format_inr(bd["required_charges_paise"]),
            "taxes": format_inr(bd["taxes_paise"]),
            "discounts": format_inr(bd["discounts_paise"]),
            "unclassified_difference": format_inr(bd["unclassified_diff_paise"]),
            "fees": fees,
            "read_only": True,
        }

    if tool_name == "get_optional_expenses":
        if not bd:
            return {"has_cart": False, "optional_expenses": [], "removable_total": "₹0"}
        opts: List[Dict[str, Any]] = [
            {
                "label": r["label"],
                "amount": format_inr(r["amount_paise"]),
                "amount_paise": r["amount_paise"],
                "selection_state": r.get("selection_state", "unknown"),
                "removable": bool(r.get("removable")),
            }
            for r in (bd.get("rows") or [])
            if r.get("active") and r.get("category") == "optional_addon"
        ]
        return {
            "has_cart": True,
            "confirmed_optional_total": format_inr(bd["removable_paise"]),
            "revised_total_after_review": format_inr(bd["total_after_paise"]),
            "optional_expenses": opts,
            "read_only": True,
        }

    # get_spending_summary
    return {
        "checkouts_this_week": int(summary.get("checkouts_this_week") or 0),
        "late_night_checkouts": int(summary.get("late_night_checkouts") or 0),
        "verified_saved": format_inr(int(summary.get("live_verified_saved_paise") or 0)),
        "paused_cart_value": format_inr(int(summary.get("active_paused_paise") or 0)),
        "platform_fees": format_inr(int(summary.get("platform_fees_paise") or 0)),
        "delivery_fees": format_inr(int(summary.get("delivery_fees_paise") or 0)),
        "optional_expenses_seen": format_inr(int(summary.get("optional_expenses_paise") or 0)),
        "note": "Voluntary pauses are reminders only and excluded from verified savings.",
        "read_only": True,
    }
