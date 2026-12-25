"""
Opt-in live smoke test for all 4 Sarvam AI capabilities used by RukPay:
  1. Sarvam 105B (chat completions) — checkout audit explanation
  2. Bulbul (text-to-speech) — WAV voice alert + header verification
  3. Saaras v4 (speech-to-text) — codemix round-trip transcription
  4. Sarvam Translate / Mayura (translate, counted as 1 product) — fee translation

Default CI and local test runs do NOT execute paid API calls.
To run live with server-side env vars (synthetic fixture only):
    RUN_LIVE_SARVAM_TESTS=1 python backend/test_sarvam.py
    # or:
    python backend/test_sarvam.py --live
"""

from __future__ import annotations

import asyncio
import base64
import json
import os
import sys

from billing import (
    build_trusted_summary_text,
    compute_checkout_breakdown,
    verify_amounts_preserved,
)
from sarvam_client import (
    LANGUAGE_CONFIG,
    analyze_checkout_with_105b,
    is_valid_wav,
    synthesize_speech_bulbul,
    transcribe_speech_saaras,
    translate_with_sarvam,
    validate_audit_output,
)


def build_launch_fixture_breakdown() -> dict:
    """
    Separate ₹465 Swiggy launch example:
      Items:   ₹465
      Charges: ₹12 + ₹49 + ₹45 = ₹106 remaining
      Optional (default_selected): ₹50 + ₹25 = ₹75 removable
      Before:  ₹465 + ₹106 + ₹75 = ₹646
      After:   ₹646 - ₹75 = ₹571
    """
    bd = compute_checkout_breakdown(
        merchant="Swiggy",
        items=[{"name": "Paneer Butter Masala + Garlic Naan", "price": 465, "qty": 1}],
        fees=[
            {"label": "Platform fee", "amount": 12, "category": "required_charge", "removable": False},
            {"label": "Rain & high-demand surge", "amount": 49, "category": "required_charge", "removable": False},
            {"label": "Packaging charges", "amount": 45, "category": "required_charge", "removable": False},
            {
                "label": "Delivery partner tip",
                "amount": 50,
                "category": "optional_addon",
                "selection_state": "default_selected",
                "selected": True,
                "removable": True,
            },
            {
                "label": "Feeding India donation",
                "amount": 25,
                "category": "optional_addon",
                "selection_state": "default_selected",
                "selected": True,
                "removable": True,
            },
        ],
        default_source="simulator",
    )
    assert bd["items_subtotal_paise"] == 46500, bd["items_subtotal_paise"]
    assert bd["total_before_paise"] == 64600, bd["total_before_paise"]
    assert bd["removable_paise"] == 7500, bd["removable_paise"]
    assert bd["remaining_charges_paise"] == 10600, bd["remaining_charges_paise"]
    assert bd["total_after_paise"] == 57100, bd["total_after_paise"]
    return bd


async def run_live_smoke() -> None:
    bd = build_launch_fixture_breakdown()
    summary_text = build_trusted_summary_text(bd)

    print("1) Testing Sarvam 105B checkout audit (₹465 items / ₹646 before / ₹571 after)...")
    analysis = await analyze_checkout_with_105b(
        breakdown=bd,
        hour_local=23,
        passive_stats={"checkouts_this_week": 4, "late_night_checkouts": 3},
        language_code="hi-IN",
    )
    validate_audit_output(analysis)
    print(json.dumps(analysis, indent=2, ensure_ascii=False))

    print("\n2) Testing Bulbul TTS (hi-IN)...")
    tts = await synthesize_speech_bulbul(text=analysis["voice_script"], language_code="hi-IN")
    wav_bytes = base64.b64decode(tts["audio_base64"], validate=True)
    assert is_valid_wav(wav_bytes), "Bulbul returned invalid WAV bytes"
    print(f"OK! Model={tts['model']}, speaker={tts['speaker']}, fallback={tts['fallback_used']}, audio={len(wav_bytes)} bytes")

    print("\n3) Testing Saaras v4 STT (round-tripping synthetic Bulbul audio)...")
    stt = await transcribe_speech_saaras(
        audio_bytes=wav_bytes,
        filename="smoke_test.wav",
        content_type="audio/wav",
        language_code="unknown",
        mode="codemix",
    )
    assert stt["transcript"], "Saaras returned empty transcript"
    print(f"OK! Model={stt['model']}, transcript={stt['transcript']!r}")

    print("\n4) Testing Sarvam Translate / Mayura (en-IN -> hi-IN, gu-IN, ta-IN)...")
    for target in ("hi-IN", "gu-IN", "ta-IN"):
        tr = await translate_with_sarvam(
            text=summary_text,
            source_language_code="en-IN",
            target_language_code=target,
        )
        assert tr["translated_text"], f"Empty translation for {target}"
        ok_nums, missing = verify_amounts_preserved(summary_text, tr["translated_text"])
        print(f"  {target} ({tr['model']}, fallback={tr['fallback_used']}, amounts_ok={ok_nums}): {tr['translated_text']}")
        if not ok_nums:
            raise AssertionError(f"Missing numeric amounts in {target} translation: {missing}")

    print(f"\nConfigured languages ({len(LANGUAGE_CONFIG)} total): {', '.join(LANGUAGE_CONFIG.keys())}")
    print("All 4 Sarvam live smoke checks PASSED.")


if __name__ == "__main__":
    live_enabled = "--live" in sys.argv or os.getenv("RUN_LIVE_SARVAM_TESTS") == "1"
    if not live_enabled:
        print("Live Sarvam smoke test is opt-in (prevents accidental API spend).")
        print("Verified launch fixture breakdown locally:")
        bd = build_launch_fixture_breakdown()
        print(
            f"  Items={bd['items_subtotal_rupees']} Before={bd['total_before_rupees']} "
            f"Optional={bd['removable_rupees']} Remaining={bd['remaining_charges_rupees']} "
            f"After={bd['total_after_rupees']}"
        )
        print("Run live with: RUN_LIVE_SARVAM_TESTS=1 python backend/test_sarvam.py")
        sys.exit(0)
    asyncio.run(run_live_smoke())
