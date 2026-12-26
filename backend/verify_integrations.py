"""
Opt-in Sarvam 11-product verification CLI for RukPay.
Defaults to DRY RUN (zero API credits spent). Pass --live (or RUN_LIVE_SARVAM_TESTS=1)
and optionally --product <id> to run targeted live checks without printing any secrets.

Example:
    backend/.venv/bin/python backend/verify_integrations.py
    RUN_LIVE_SARVAM_TESTS=1 backend/.venv/bin/python backend/verify_integrations.py --product prism
"""

from __future__ import annotations

import argparse
import asyncio
import json
import os
import sys
from typing import Any, Dict

from billing import compute_checkout_breakdown
from core.http import is_sarvam_configured
from sarvam_client import (
    analyze_checkout_with_105b,
    synthesize_speech_bulbul,
    translate_with_sarvam,
)
from services.cowork import get_cowork_status
from services.dictate import parse_shopping_list_text
from services.sarvam_prism import assess_purchase_with_prism
from services.voice_agents import get_voice_agents_status


def sample_breakdown() -> Dict[str, Any]:
    return compute_checkout_breakdown(
        merchant="Swiggy",
        items=[{"name": "Paneer Butter Masala + Naan", "price": 465, "qty": 1}],
        fees=[
            {"label": "Platform fee", "amount": 12, "category": "required_charge", "removable": False},
            {"label": "Surge", "amount": 49, "category": "required_charge", "removable": False},
            {"label": "Packaging", "amount": 45, "category": "required_charge", "removable": False},
            {"label": "Tip", "amount": 50, "category": "optional_addon", "selection_state": "default_selected", "selected": True, "removable": True},
            {"label": "Donation", "amount": 25, "category": "optional_addon", "selection_state": "default_selected", "selected": True, "removable": True},
        ],
        budget_limit_rupees=600,
    )


async def run_report(live: bool, target: str) -> None:
    configured, fallback = is_sarvam_configured()
    bd = sample_breakdown()
    assert bd["total_before_paise"] == 64600
    assert bd["removable_paise"] == 7500
    assert bd["total_after_paise"] == 57100

    va = get_voice_agents_status()
    cw = get_cowork_status()
    report: Dict[str, Any] = {
        "mode": "live" if live else "dry_run",
        "key_configured": configured,
        "fallback_key_configured": fallback,
        "results": {},
    }

    checks = [
        "sarvam_105b", "bulbul", "translate", "prism",
        "dictate", "saaras", "document_ai", "token_factory",
        "voice_agents", "content_studio", "cowork",
    ]
    if target != "all":
        checks = [c for c in checks if c == target]

    for name in checks:
        if name == "voice_agents":
            report["results"][name] = va["status"]
            continue
        if name == "cowork":
            report["results"][name] = cw["status"]
            continue
        if not live:
            if name == "dictate":
                parsed = parse_shopping_list_text("Mujhe doodh, bread aur rice lena hai. Budget 500 rupees hai.")
                assert parsed["proposed_budget_paise"] == 50000
            report["results"][name] = "MOCK_OR_DRY_RUN_READY" if configured else "REQUIRES_KEY"
            continue

        if not configured:
            report["results"][name] = "REQUIRES_KEY"
            continue

        try:
            if name == "sarvam_105b":
                res = await analyze_checkout_with_105b(breakdown=bd, hour_local=23, passive_stats={}, language_code="en-IN")
                report["results"][name] = {"status": "LIVE_VERIFIED", "verdict": res["verdict"]}
            elif name == "bulbul":
                res = await synthesize_speech_bulbul("Total is Rs 646.", "en-IN")
                report["results"][name] = {"status": "LIVE_VERIFIED", "bytes": res["byte_length"], "model": res["model"]}
            elif name == "translate":
                res = await translate_with_sarvam("Total is Rs 646.", "hi-IN")
                report["results"][name] = {"status": "LIVE_VERIFIED", "amounts_verified": res["amounts_verified"], "model": res["model"]}
            elif name == "prism":
                res = await assess_purchase_with_prism(breakdown=bd, hour_local=23)
                report["results"][name] = {"status": "LIVE_VERIFIED", "decision": res["decision"], "confidence": res["confidence"]}
            else:
                report["results"][name] = "MANUAL_MEDIA_INPUT_REQUIRED"
        except Exception as exc:
            report["results"][name] = {"status": "FAILED", "error": str(exc)}

    print(json.dumps(report, indent=2, ensure_ascii=False))


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("--live", action="store_true", help="Run opt-in live Sarvam API calls")
    p.add_argument("--product", default="all", help="Single product ID to verify")
    args = p.parse_args()
    do_live = args.live or os.getenv("RUN_LIVE_SARVAM_TESTS") == "1"
    asyncio.run(run_report(do_live, args.product))
