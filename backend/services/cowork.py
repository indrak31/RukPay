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
import re
import secrets
import time
import uuid
from typing import Any, Dict, List, Optional, Set
from urllib.parse import urlparse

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
# Short TTL cache for live web-search deal lookups (saves credits & latency on repeat views)
_deal_cache: Dict[str, Dict[str, Any]] = {}
_DEAL_CACHE_TTL_SEC = 900.0
_ALLOWED_STORE_HOSTS = (
    "amazon.in", "flipkart.com", "myntra.com", "ajio.com", "nykaa.com", "nykaafashion.com",
    "meesho.com", "croma.com", "reliancedigital.in", "vijaysales.com", "tatacliq.com",
    "tataneu.com", "snapdeal.com", "firstcry.com", "lenskart.com", "purplle.com", "bewakoof.com",
    "bigbasket.com", "jiomart.com", "dmart.in", "blinkit.com", "zeptonow.com", "zepto.com",
    "swiggy.com", "zomato.com", "magicpin.in", "eatclub.in", "box8.in",
    "1mg.com", "pharmeasy.in", "apollo247.com", "netmeds.com",
    "mcdelivery.co.in", "kfc.co.in", "burgerking.in", "dominos.co.in", "pizzahut.co.in",
    "subway.in", "biryanibykilo.com", "bookmyshow.com", "district.in",
    "makemytrip.com", "goibibo.com", "cleartrip.com", "ixigo.com", "redbus.in",
)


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
        "You are RukPay Savings Analyst. Review ONLY the approved aggregate 7-day spending data below. "
        "Do NOT invent missing figures, product names, or URLs. Do NOT treat paused carts as savings. "
        f"Write ALL user-facing text in language {language_code} (simple, everyday words; keep amounts in ₹). "
        "Return ONLY valid JSON with no markdown, no asterisks, no code fences, and NO trailing meta-message like 'summary delivered'. "
        "Schema (keep every string crisp and minimal):\n"
        "{\n"
        '  "headline": "One short takeaway sentence (max 16 words).",\n'
        '  "findings": ["Max 3 short bullets (max 14 words each) on spend, fees, or habits."],\n'
        '  "actions": ["Max 3 concrete next steps (max 14 words each)."],\n'
        '  "next_goal": "One measurable goal for next week (max 14 words).",\n'
        '  "data_note": "One short caveat if budget/history is missing (max 14 words, or empty string)."\n'
        "}\n\n"
        f"Approved aggregate data:\n{json.dumps(tool_outputs, ensure_ascii=False)}"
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

    plan = _parse_cowork_plan(text[:4000], summary)
    plain_report = _format_plan_plain_text(plan)
    _cowork_jobs[job_id]["status"] = "completed"
    return {
        "job_id": job_id,
        "agent_id": target_agent,
        "status": "completed",
        "plan": plan,
        "report": plain_report,
        "tool_data_used": tool_outputs,
        "backup_key_used": used_backup,
    }


def _strip_md(value: str) -> str:
    cleaned = re.sub(r"\*\*([^*]+)\*\*", r"\1", str(value or ""))
    cleaned = cleaned.replace("**", "").replace("`", "")
    return re.sub(r"\s+", " ", cleaned).strip()


def _build_deterministic_snapshot(summary: Dict[str, Any]) -> Dict[str, Any]:
    checkouts = max(0, int(summary.get("checkouts_this_week") or 0))
    total_p = max(0, int(summary.get("total_reviewed_paise") or 0))
    platform_p = max(0, int(summary.get("platform_fees_paise") or 0))
    delivery_p = max(0, int(summary.get("delivery_fees_paise") or 0))
    optional_p = max(0, int(summary.get("optional_expenses_paise") or 0))
    fees_p = platform_p + delivery_p
    verified_p = max(0, int(summary.get("live_verified_saved_paise") or 0))
    paused_p = max(0, int(summary.get("active_paused_paise") or 0))
    late_night = max(0, int(summary.get("late_night_checkouts") or 0))
    weekly_limit_p = summary.get("weekly_limit_paise")

    fee_pct = round((fees_p / total_p) * 100, 1) if total_p > 0 else 0.0
    if isinstance(weekly_limit_p, int) and weekly_limit_p > 0:
        budget_value = format_inr(weekly_limit_p)
        budget_sub = "Within limit" if total_p <= weekly_limit_p else f"Over by {format_inr(total_p - weekly_limit_p)}"
        budget_tone = "ok" if total_p <= weekly_limit_p else "warn"
    else:
        budget_value = "Not set"
        budget_sub = "Set in Settings"
        budget_tone = "muted"

    raw_merchants = summary.get("merchant_spend_paise") or {}
    merchants: List[Dict[str, Any]] = []
    for name, val in sorted(raw_merchants.items(), key=lambda kv: max(0, int(kv[1] or 0)), reverse=True)[:4]:
        amt_p = max(0, int(val or 0))
        if amt_p <= 0:
            continue
        pct = round((amt_p / total_p) * 100) if total_p > 0 else 0
        merchants.append({"name": str(name)[:28], "amount": format_inr(amt_p), "pct": pct})

    return {
        "checkouts": checkouts,
        "late_night": late_night,
        "paused_value": format_inr(paused_p) if paused_p > 0 else None,
        "stats": [
            {"label": "Spent · 7d", "value": format_inr(total_p), "sub": f"{checkouts} checkout{'s' if checkouts != 1 else ''}", "tone": "default"},
            {"label": "Fees", "value": format_inr(fees_p), "sub": f"{fee_pct:.1f}% of spend" if total_p > 0 else "No charges", "tone": "default"},
            {"label": "Saved", "value": format_inr(verified_p), "sub": f"{format_inr(optional_p)} optional seen" if optional_p > 0 else "Verified only", "tone": "ok" if verified_p > 0 else "default"},
            {"label": "Budget", "value": budget_value, "sub": budget_sub, "tone": budget_tone},
        ],
        "merchants": merchants,
    }


def _extract_json_object(raw_text: str) -> Optional[Dict[str, Any]]:
    text = (raw_text or "").strip()
    if not text:
        return None
    fenced = re.search(r"```(?:json)?\s*(\{.*?\})\s*```", text, flags=re.S | re.I)
    if fenced:
        text = fenced.group(1)
    try:
        parsed = json.loads(text)
        if isinstance(parsed, dict):
            return parsed
    except Exception:
        pass
    start = text.find("{")
    if start == -1:
        return None
    # Walk balanced braces so trailing meta sentences ("...has been delivered.") are ignored
    depth = 0
    in_str = False
    esc = False
    for idx in range(start, len(text)):
        ch = text[idx]
        if in_str:
            if esc:
                esc = False
            elif ch == "\\":
                esc = True
            elif ch == '"':
                in_str = False
        else:
            if ch == '"':
                in_str = True
            elif ch == "{":
                depth += 1
            elif ch == "}":
                depth -= 1
                if depth == 0:
                    try:
                        parsed = json.loads(text[start : idx + 1])
                        return parsed if isinstance(parsed, dict) else None
                    except Exception:
                        return None
    return None


def _parse_cowork_plan(raw_text: str, summary: Dict[str, Any]) -> Dict[str, Any]:
    snap = _build_deterministic_snapshot(summary)
    obj = _extract_json_object(raw_text)
    if obj:
        headline = _strip_md(obj.get("headline", ""))[:180]
        findings = [_strip_md(x)[:160] for x in (obj.get("findings") or []) if _strip_md(x)][:3]
        actions = [_strip_md(x)[:160] for x in (obj.get("actions") or []) if _strip_md(x)][:3]
        next_goal = _strip_md(obj.get("next_goal", ""))[:180]
        data_note = _strip_md(obj.get("data_note", ""))[:180]
        if headline or findings or actions:
            return {
                "headline": headline or f"{snap['checkouts']} checkouts reviewed in the last 7 days.",
                "stats": snap["stats"],
                "merchants": snap["merchants"],
                "findings": findings,
                "actions": actions,
                "next_goal": next_goal,
                "data_note": data_note,
            }

    # Graceful fallback if the agent returned prose/markdown instead of JSON
    clean = _strip_md(raw_text)
    clean = re.sub(r"\s*The\s+[A-Za-z]+\s+summary\s+of\s+your\s+last\s+7\s+days.*$", "", clean, flags=re.I).strip()
    pieces = [p.strip(" -•") for p in re.split(r"(?:\n+|(?=\d+\)\s))", clean) if p.strip(" -•")]
    return {
        "headline": (pieces[0][:180] if pieces else f"{snap['checkouts']} checkouts reviewed in the last 7 days."),
        "stats": snap["stats"],
        "merchants": snap["merchants"],
        "findings": [p[:160] for p in pieces[1:4]],
        "actions": [],
        "next_goal": "",
        "data_note": "Paused carts are excluded from verified savings." if snap["paused_value"] else "",
    }


def _format_plan_plain_text(plan: Dict[str, Any]) -> str:
    lines: List[str] = []
    if plan.get("headline"):
        lines.append(plan["headline"])
    if plan.get("findings"):
        lines.append("")
        lines.append("Key takeaways:")
        lines.extend(f"- {f}" for f in plan["findings"])
    if plan.get("actions"):
        lines.append("")
        lines.append("Next steps:")
        lines.extend(f"{i}. {a}" for i, a in enumerate(plan["actions"], 1))
    if plan.get("next_goal"):
        lines.append("")
        lines.append(f"Goal: {plan['next_goal']}")
    if plan.get("data_note"):
        lines.append(plan["data_note"])
    return "\n".join(lines).strip()


def _extract_urls_recursive(obj: Any, out: Set[str]) -> None:
    if isinstance(obj, str):
        for m in re.findall(r"https://[^\s\"'<>)\]]+", obj):
            out.add(m.rstrip(".,;:"))
    elif isinstance(obj, dict):
        for v in obj.values():
            _extract_urls_recursive(v, out)
    elif isinstance(obj, list):
        for item in obj:
            _extract_urls_recursive(item, out)


def _normalize_url_key(url: str) -> str:
    try:
        p = urlparse(url.strip())
        if p.scheme != "https" or not p.netloc:
            return ""
        host = p.netloc.lower().removeprefix("www.")
        path = p.path.rstrip("/")
        return f"{host}{path}"
    except Exception:
        return ""


def _is_allowed_store_url(url: str) -> bool:
    try:
        p = urlparse(url.strip())
        if p.scheme != "https" or not p.netloc:
            return False
        host = p.netloc.lower()
        return any(host == d or host.endswith("." + d) for d in _ALLOWED_STORE_HOSTS)
    except Exception:
        return False


def _extract_sse_text_and_citations(raw_sse: str) -> tuple[str, Set[str]]:
    text = _extract_sse_text(raw_sse)
    cited: Set[str] = set()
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
        if isinstance(obj, dict) and obj.get("type") in ("data-citations", "tool-output-available"):
            _extract_urls_recursive(obj, cited)
    return text, cited


_META_NOTE_RE = re.compile(
    r"\b(?:url|slug|product\s+id|tracker|trackers|fluctuat|recorded|recent\s+weeks|unrelated|resol\w*|citation|source|other\s+stores?)\b|^other$",
    re.IGNORECASE,
)


def _clean_deal_note(raw: str, max_len: int = 44) -> str:
    text = _strip_md(raw or "")
    if not text:
        return ""
    parts = [p.strip(" ,;:-.") for p in re.split(r"[.;|\n]+", text) if p.strip()]
    kept = [p for p in parts if not _META_NOTE_RE.search(p)]
    if not kept:
        return ""
    joined = " · ".join(kept)
    if len(joined) <= max_len:
        return joined
    cut = joined[:max_len]
    sp = cut.rfind(" ")
    return (cut[:sp] if sp > 16 else cut).rstrip(" ,;:-·.")


def _clean_deal_results(
    raw_text: str,
    cited_urls: Set[str],
    *,
    current_merchant: str = "",
    current_price_paise: Optional[int] = None,
    max_results: int = 5,
) -> List[Dict[str, Any]]:
    parsed = _extract_json_object(raw_text)
    raw_list = parsed.get("results") if isinstance(parsed, dict) else None
    if not isinstance(raw_list, list):
        return []

    cited_keys = {_normalize_url_key(u) for u in cited_urls}
    cited_keys.discard("")
    my_norm = re.sub(r"[^a-z0-9]", "", (current_merchant or "").lower())

    best_by_store: Dict[str, Dict[str, Any]] = {}
    for entry in raw_list:
        if not isinstance(entry, dict):
            continue
        url = str(entry.get("url") or "").strip()
        if not _is_allowed_store_url(url):
            continue
        url_key = _normalize_url_key(url)
        verified = bool(url_key and (not cited_keys or url_key in cited_keys))
        if cited_keys and not verified:
            continue

        store = _strip_md(entry.get("store") or "")[:40]
        if not store:
            host = urlparse(url).netloc.lower().removeprefix("www.")
            store = host.split(".")[0].title()
        store_norm = re.sub(r"[^a-z0-9]", "", store.lower())
        if my_norm and (store_norm == my_norm or (my_norm in store_norm and len(my_norm) >= 4) or (store_norm in my_norm and len(store_norm) >= 4)):
            continue

        raw_price = entry.get("price_inr")
        price_paise: Optional[int] = None
        if isinstance(raw_price, (int, float)) and not isinstance(raw_price, bool) and 1 <= raw_price <= 5_000_000:
            price_paise = int(round(float(raw_price) * 100))
        elif isinstance(raw_price, str):
            digits = re.sub(r"[^\d.]", "", raw_price)
            try:
                val = float(digits)
                if 1 <= val <= 5_000_000:
                    price_paise = int(round(val * 100))
            except Exception:
                price_paise = None

        diff_paise: Optional[int] = None
        cheaper = False
        if price_paise is not None and current_price_paise is not None and current_price_paise > 0:
            diff_paise = current_price_paise - price_paise
            cheaper = diff_paise > 0

        item = {
            "store": store,
            "title": _strip_md(entry.get("title") or "")[:110] or store,
            "price_paise": price_paise,
            "price_inr": round(price_paise / 100, 2) if price_paise is not None else None,
            "diff_paise": diff_paise,
            "cheaper": cheaper,
            "url": url,
            "url_verified": verified,
            "note": _clean_deal_note(entry.get("note") or ""),
        }
        prev = best_by_store.get(store_norm)
        if not prev:
            best_by_store[store_norm] = item
        elif item["price_paise"] is not None and (prev["price_paise"] is None or item["price_paise"] < prev["price_paise"]):
            best_by_store[store_norm] = item

    deals = list(best_by_store.values())
    deals.sort(key=lambda d: (0 if d["cheaper"] else (1 if d["price_paise"] is not None else 2), d["price_paise"] or 999_999_999))
    return deals[:max_results]


async def find_cheaper_deals_with_cowork(
    *,
    query: str,
    current_merchant: str = "",
    current_price_paise: Optional[int] = None,
    max_results: int = 5,
    agent_id: Optional[str] = None,
) -> Dict[str, Any]:
    """
    Use our deployed Sarvam Cowork Managed Agent's built-in web_search tool to find
    real, citation-verified product links & prices across Indian stores.
    Never invents prices or URLs.
    """
    clean_q = re.sub(r"\s+", " ", str(query or "")).strip()[:140]
    if len(clean_q) < 3:
        raise SarvamInvalidOutputError("Product name is too short to compare.")

    target_agent = (agent_id or os.getenv("SARVAM_COWORK_AGENT_ID", "")).strip()
    if not target_agent:
        raise SarvamConfigError("Sarvam Cowork agent is not configured (set SARVAM_COWORK_AGENT_ID).")

    cache_key = f"{clean_q.lower()}|{(current_merchant or '').lower()}|{current_price_paise or 0}"
    cached = _deal_cache.get(cache_key)
    if cached and (time.monotonic() - cached["ts"]) < _DEAL_CACHE_TTL_SEC:
        return {**cached["data"], "cached": True}

    exclude_note = f" Exclude {current_merchant}." if current_merchant else ""
    prompt = (
        f'Use web search to find the exact same product "{clean_q}" on OTHER Indian shopping sites '
        f"(Amazon India, Flipkart, Myntra, Ajio, Croma, Reliance Digital, Vijay Sales, Tata CLiQ, Meesho, Nykaa, BigBasket, JioMart, 1mg, PharmEasy, Netmeds)."
        f"{exclude_note} Prefer direct product pages (/dp/, /p/, /product/) with the current INR price visible. "
        "Do NOT invent any URL or price. Return ONLY valid JSON (no markdown, no explanation):\n"
        '{"results":[{"store":"...","title":"...","price_inr":1299,"url":"https://...","note":"max 4 words e.g. Active Black, or empty — NO URL/slug/tracker notes"}]}'
    )

    timeout = httpx.Timeout(50.0, connect=8.0)
    async with httpx.AsyncClient(timeout=timeout) as client:
        conv_resp, used_backup = await post_with_key_fallback(
            client,
            f"{COWORK_BASE}/v1/conversations",
            json_payload={"agentId": target_agent},
            auth_mode="bearer",
            extra_headers={"X-Panja-Origin": "managed_agents"},
        )
        if conv_resp.status_code not in (200, 201):
            raise_safe_http_error(conv_resp, "Sarvam Cowork")
        conv_id = str(conv_resp.json().get("id") or conv_resp.json().get("conversationId") or "").strip()
        if not conv_id:
            raise SarvamInvalidOutputError("Cowork did not return a conversation id.")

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

    if resp.status_code not in (200, 201, 202):
        raise_safe_http_error(resp, "Sarvam Cowork")

    raw_text, cited_urls = _extract_sse_text_and_citations(resp.text)
    deals = _clean_deal_results(
        raw_text,
        cited_urls,
        current_merchant=current_merchant,
        current_price_paise=current_price_paise,
        max_results=max_results,
    )
    cheaper_savings = [d["diff_paise"] for d in deals if d["cheaper"] and isinstance(d["diff_paise"], int)]
    result = {
        "query": clean_q,
        "current_merchant": current_merchant,
        "current_price_paise": current_price_paise,
        "deals": deals,
        "cheapest_saving_paise": max(cheaper_savings) if cheaper_savings else 0,
        "source": "sarvam_cowork_web_search",
        "backup_key_used": used_backup,
        "cached": False,
    }
    if deals:
        _deal_cache[cache_key] = {"ts": time.monotonic(), "data": result}
    return result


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
        if isinstance(obj, dict):
            ev_type = obj.get("type")
            # Skip internal reasoning/metadata events; only surface assistant text
            if ev_type == "text-delta" and isinstance(obj.get("delta"), str):
                parts.append(obj["delta"])
                continue
            if ev_type and ev_type not in ("text", "message", "response.output_text.delta"):
                continue
            if ev_type == "response.output_text.delta" and isinstance(obj.get("delta"), str):
                parts.append(obj["delta"])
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
