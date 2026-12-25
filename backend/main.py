"""
RukPay (Checkout Intercept) — FastAPI Backend
Live dark-pattern analysis, Sarvam 105B risk judging, Bulbul voice alerts,
Saaras live voice rebuttal evaluation, and Sarvam Translate / Mayura breakdown
translation. Serves the zero-install Live Web Demo directly at "/".
"""

from __future__ import annotations

import os
from datetime import datetime
from pathlib import Path
from typing import Any, Dict, List, Optional

from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from sarvam_client import (
    LANGUAGE_CONFIG,
    SarvamConfigError,
    analyze_checkout_with_105b,
    judge_rebuttal_with_105b,
    synthesize_speech_bulbul,
    transcribe_speech_saaras,
    translate_with_sarvam,
)

BASE_DIR = Path(__file__).resolve().parent.parent
SIMULATOR_DIR = BASE_DIR / "simulator"
ASSETS_DIR = BASE_DIR / "assets"
FONTS_DIR = BASE_DIR / "extension" / "fonts"

app = FastAPI(
    title="RukPay — Checkout Intercept API",
    version="0.2.0",
    description=(
        "Real-time Indian checkout dark-pattern shield powered by Sarvam AI "
        "(105B + Bulbul + Saaras + Sarvam Translate / Mayura)."
    ),
)

# Allow Chrome Extension + local simulator + deployed dashboard
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

if ASSETS_DIR.is_dir():
    app.mount("/assets", StaticFiles(directory=str(ASSETS_DIR)), name="assets")
if FONTS_DIR.is_dir():
    app.mount("/fonts", StaticFiles(directory=str(FONTS_DIR)), name="fonts")


class CartItem(BaseModel):
    name: str
    price: float = 0.0
    mrp: Optional[float] = None
    qty: int = 1


class FeeItem(BaseModel):
    label: str
    amount: float


class InterceptRequest(BaseModel):
    merchant: str = "Swiggy"
    url: Optional[str] = ""
    items: List[CartItem] = Field(default_factory=list)
    subtotal: float = 0.0
    total: float = 0.0
    fees: List[FeeItem] = Field(default_factory=list)
    dark_patterns: List[str] = Field(default_factory=list)
    hour_local: Optional[int] = None
    language_code: str = "en-IN"
    include_audio: bool = True
    passive_stats: Dict[str, Any] = Field(default_factory=dict)


class TTSRequest(BaseModel):
    text: str
    language_code: str = "en-IN"


class TranslateRequest(BaseModel):
    text: str
    target_language_code: str = "hi-IN"
    source_language_code: str = "en-IN"
    mode: str = "formal"
    model: Optional[str] = None


@app.get("/", include_in_schema=False)
async def serve_demo() -> FileResponse:
    index_path = SIMULATOR_DIR / "index.html"
    if not index_path.is_file():
        raise HTTPException(status_code=404, detail="Live web demo (simulator/index.html) not found.")
    return FileResponse(str(index_path))


@app.get("/health")
async def health() -> Dict[str, Any]:
    key = os.getenv("SARVAM_API_KEY", "").strip()
    fallback_key = os.getenv("SARVAM_API_KEY_FALLBACK", "").strip()
    configured = bool(key and key != "your_indus_api_key_here")
    fallback_configured = bool(fallback_key and fallback_key != "your_indus_api_key_here")
    return {
        "status": "ok",
        "service": "rukpay-checkout-intercept",
        "sarvam_key_configured": configured,
        "fallback_key_configured": fallback_configured,
        "models": {
            "reasoning": os.getenv("SARVAM_CHAT_MODEL", "sarvam-105b"),
            "tts": os.getenv("SARVAM_TTS_MODEL", "bulbul:v4-flash"),
            "stt": os.getenv("SARVAM_STT_MODEL", "saaras:v4"),
            "translate": os.getenv("SARVAM_TRANSLATE_MODEL", "sarvam-translate:v1"),
        },
        "supported_languages": {k: v["label"] for k, v in LANGUAGE_CONFIG.items()},
        "timestamp": datetime.now().isoformat(),
    }


@app.post("/api/intercept")
async def intercept_checkout(req: InterceptRequest) -> Dict[str, Any]:
    hour = req.hour_local if req.hour_local is not None else datetime.now().hour
    items_raw = [item.model_dump() for item in req.items]
    fees_raw = [fee.model_dump() for fee in req.fees]

    fee_sum = round(sum(max(0.0, f.amount) for f in req.fees), 2)
    extra_above_subtotal = round(max(0.0, req.total - req.subtotal), 2) if req.subtotal > 0 else 0.0
    junk_total = round(max(fee_sum, extra_above_subtotal), 2)

    try:
        analysis = await analyze_checkout_with_105b(
            merchant=req.merchant,
            items=items_raw,
            subtotal=req.subtotal,
            total=req.total,
            fees=fees_raw,
            dark_patterns=req.dark_patterns,
            hour_local=hour,
            passive_stats=req.passive_stats,
            language_code=req.language_code,
        )
    except SarvamConfigError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Sarvam 105B error: {exc}") from exc

    audio_payload: Optional[Dict[str, Any]] = None
    audio_error: Optional[str] = None
    if req.include_audio and analysis.get("voice_script"):
        try:
            audio_payload = await synthesize_speech_bulbul(
                text=str(analysis["voice_script"]),
                language_code=req.language_code,
            )
        except Exception as exc:
            audio_error = str(exc)

    return {
        "merchant": req.merchant,
        "subtotal": req.subtotal,
        "total": req.total,
        "junk_total": junk_total,
        "fees": fees_raw,
        "dark_patterns": req.dark_patterns,
        "hour_local": hour,
        "language_code": req.language_code,
        "analysis": analysis,
        "audio": audio_payload,
        "audio_error": audio_error,
    }


@app.post("/api/tts")
async def tts_endpoint(req: TTSRequest) -> Dict[str, Any]:
    if not req.text.strip():
        raise HTTPException(status_code=400, detail="Text cannot be empty")
    try:
        return await synthesize_speech_bulbul(req.text, req.language_code)
    except SarvamConfigError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Bulbul TTS error: {exc}") from exc


@app.post("/api/translate")
async def translate_endpoint(req: TranslateRequest) -> Dict[str, Any]:
    if not req.text.strip():
        raise HTTPException(status_code=400, detail="Text cannot be empty")
    try:
        return await translate_with_sarvam(
            text=req.text,
            target_language_code=req.target_language_code,
            source_language_code=req.source_language_code,
            mode=req.mode,
            model=req.model,
        )
    except SarvamConfigError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Sarvam Translate error: {exc}") from exc


@app.post("/api/rebuttal")
async def voice_rebuttal(
    audio: UploadFile = File(...),
    merchant: str = Form("Swiggy"),
    total: float = Form(0.0),
    junk_total: float = Form(0.0),
    language_code: str = Form("en-IN"),
    hour_local: Optional[int] = Form(None),
) -> Dict[str, Any]:
    """
    Live voice defense flow:
      1. Saaras v4 transcribes user's spoken justification (codemix friendly)
      2. Sarvam 105B judges ALLOW vs FREEZE
      3. Bulbul speaks the verdict right back in the extension side panel
    """
    audio_bytes = await audio.read()
    if not audio_bytes:
        raise HTTPException(status_code=400, detail="Empty audio recording")

    hour = hour_local if hour_local is not None else datetime.now().hour

    try:
        stt = await transcribe_speech_saaras(
            audio_bytes=audio_bytes,
            filename=audio.filename or "defense.webm",
            content_type=audio.content_type or "audio/webm",
            language_code="unknown",
            mode="codemix",
        )
        transcript = stt.get("transcript", "").strip()
        if not transcript:
            return {
                "transcript": "",
                "verdict": {
                    "decision": "FREEZE",
                    "confidence": 50,
                    "verdict_title": "Couldn't hear that",
                    "voice_reply": "I couldn't catch your defense. Hold the mic and try again.",
                    "reason": "No speech detected by Saaras.",
                },
                "stt": stt,
                "audio": None,
            }

        verdict = await judge_rebuttal_with_105b(
            merchant=merchant,
            total=total,
            junk_total=junk_total,
            transcript=transcript,
            hour_local=hour,
            language_code=language_code,
        )
        audio_payload: Optional[Dict[str, Any]] = None
        audio_error: Optional[str] = None
        if verdict.get("voice_reply"):
            try:
                audio_payload = await synthesize_speech_bulbul(
                    text=str(verdict["voice_reply"]),
                    language_code=language_code,
                )
            except Exception as exc:
                audio_error = str(exc)

        return {
            "transcript": transcript,
            "stt": stt,
            "verdict": verdict,
            "audio": audio_payload,
            "audio_error": audio_error,
        }
    except SarvamConfigError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Voice rebuttal pipeline error: {exc}") from exc


if __name__ == "__main__":
    import uvicorn

    port = int(os.getenv("PORT", "8000"))
    uvicorn.run("main:app", host="0.0.0.0", port=port, reload=True)
