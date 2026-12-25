"""
End-to-end CLI smoke test for all 4 Sarvam AI APIs used by RukPay:
  1. Sarvam 105B (chat completions) — checkout dark-pattern audit
  2. Bulbul (text-to-speech) — voice alert + speaker verification
  3. Saaras v4 (speech-to-text) — codemix round-trip transcription
  4. Sarvam Translate / Mayura (translate) — checkout fee breakdown translation

Run:
    python test_sarvam.py
"""

import asyncio
import base64
import json

from sarvam_client import (
    LANGUAGE_CONFIG,
    analyze_checkout_with_105b,
    synthesize_speech_bulbul,
    transcribe_speech_saaras,
    translate_with_sarvam,
)


async def main() -> None:
    print("1) Testing Sarvam 105B checkout intercept...")
    analysis = await analyze_checkout_with_105b(
        merchant="Swiggy",
        items=[{"name": "Paneer Butter Masala + Garlic Naan", "price": 465, "qty": 1}],
        subtotal=465,
        total=644,
        fees=[
            {"label": "Platform fee", "amount": 12},
            {"label": "Rain & high-demand surge", "amount": 49},
            {"label": "Packaging charges", "amount": 45},
            {"label": "Delivery partner tip (pre-selected)", "amount": 50},
            {"label": "Feeding India donation (pre-selected)", "amount": 25},
        ],
        dark_patterns=[
            "Pre-ticked delivery tip (+₹50)",
            "Pre-ticked donation (+₹25)",
            "Surge fee active (+₹49)",
        ],
        hour_local=23,
        passive_stats={"checkouts_this_week": 4, "late_night_checkouts": 3, "junk_saved_inr": 210},
        language_code="hi-IN",
    )
    print(json.dumps(analysis, indent=2, ensure_ascii=False))

    print("\n2) Testing Bulbul TTS (hi-IN)...")
    tts = await synthesize_speech_bulbul(
        text=analysis["voice_script"],
        language_code="hi-IN",
    )
    wav_bytes = base64.b64decode(tts["audio_base64"])
    print(f"OK! Model={tts['model']}, speaker={tts['speaker']}, audio={len(wav_bytes)} bytes")

    print("\n3) Testing Saaras v4 STT (round-tripping Bulbul audio)...")
    stt = await transcribe_speech_saaras(
        audio_bytes=wav_bytes,
        filename="smoke_test.wav",
        content_type="audio/wav",
        language_code="unknown",
        mode="codemix",
    )
    print(f"OK! Model={stt['model']}, transcript={stt['transcript']!r}")

    print("\n4) Testing Sarvam Translate / Mayura (en-IN -> hi-IN & gu-IN)...")
    for target in ("hi-IN", "gu-IN", "ta-IN"):
        tr = await translate_with_sarvam(
            text="Swiggy checkout total is Rs 644, including Rs 179 in extra fees. Pre-ticked delivery tip Rs 50.",
            source_language_code="en-IN",
            target_language_code=target,
        )
        print(f"  {target} ({tr['model']}): {tr['translated_text']}")

    print(f"\nConfigured languages ({len(LANGUAGE_CONFIG)} total): {', '.join(LANGUAGE_CONFIG.keys())}")
    print("All 4 Sarvam API smoke checks PASSED.")


if __name__ == "__main__":
    asyncio.run(main())
