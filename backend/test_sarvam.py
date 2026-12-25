"""
Quick CLI smoke test for all 3 Sarvam AI APIs used by RukPay:
  1. Sarvam 105B (chat completions)
  2. Bulbul (text-to-speech)
  3. Saaras (speech-to-text, using the audio generated in step 2!)

Run:
    python test_sarvam.py
"""

import asyncio
import base64
import json

from sarvam_client import (
    analyze_checkout_with_105b,
    synthesize_speech_bulbul,
    transcribe_speech_saaras,
)


async def main() -> None:
    print("1) Testing Sarvam 105B checkout intercept...")
    analysis = await analyze_checkout_with_105b(
        merchant="Swiggy",
        items=[{"name": "Paneer Butter Masala + Garlic Naan", "price": 465, "qty": 1}],
        subtotal=465,
        total=644,
        fees=[
            {"label": "Platform fee", "amount": 10},
            {"label": "Surge / rain fee", "amount": 49},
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

    print("\n2) Testing Bulbul TTS...")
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


if __name__ == "__main__":
    asyncio.run(main())
