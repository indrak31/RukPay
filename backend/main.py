"""
RukPay (Checkout Intercept) — FastAPI Backend
Deterministic paise billing engine + Sarvam AI explanations (105B, Bulbul,
Saaras, and Sarvam Translate / Mayura). Serves the Live Web Demo at "/".
"""

from __future__ import annotations

import asyncio
import os
import time
from collections import defaultdict, deque
from datetime import datetime
from pathlib import Path
from typing import Any, Deque, Dict, List, Optional

from fastapi import FastAPI, File, Form, HTTPException, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from billing import (
    build_trusted_summary_text,
    compute_checkout_breakdown,
    extract_number_tokens,
    paise_to_rupees,
    parse_bill_text_to_draft,
)
from sarvam_client import (
    LANGUAGE_CONFIG,
    SarvamConfigError,
    SarvamInvalidOutputError,
    SarvamQuotaError,
    SarvamUpstreamError,
    analyze_checkout_with_105b,
    ask_rukpay_with_105b,
    get_samvaad_status,
    is_sarvam_configured,
    judge_rebuttal_with_105b,
    parse_document_with_sarvam_doc_ai,
    synthesize_speech_bulbul,
    transcribe_speech_saaras,
    translate_with_sarvam,
)

BASE_DIR = Path(__file__).resolve().parent.parent
SIMULATOR_DIR = BASE_DIR / "simulator"
ASSETS_DIR = BASE_DIR / "assets"
STORES_DIR = BASE_DIR / "extension" / "stores"
FONTS_DIR = BASE_DIR / "extension" / "fonts"

MAX_AUDIO_BYTES = int(os.getenv("RUKPAY_MAX_AUDIO_BYTES", str(8 * 1024 * 1024)))
MAX_DOCUMENT_BYTES = int(os.getenv("RUKPAY_MAX_DOCUMENT_BYTES", str(10 * 1024 * 1024)))
RATE_LIMIT_PER_MIN = int(os.getenv("RUKPAY_RATE_LIMIT_PER_MIN", "60"))
MAX_CONCURRENT_AI = max(1, int(os.getenv("RUKPAY_MAX_CONCURRENT_AI", "6")))
ALLOWED_DOCUMENT_TYPES = {
    "image/png",
    "image/jpeg",
    "image/webp",
    "application/pdf",
}
ALLOWED_AUDIO_TYPES = {
    "audio/webm",
    "audio/wav",
    "audio/x-wav",
    "audio/wave",
    "audio/ogg",
    "audio/mp4",
    "audio/mpeg",
    "audio/aac",
    "audio/flac",
}

_ai_semaphore = asyncio.Semaphore(MAX_CONCURRENT_AI)
_rate_buckets: Dict[str, Deque[float]] = defaultdict(deque)


def _get_allowed_origins() -> List[str]:
    raw = os.getenv("RUKPAY_ALLOWED_ORIGINS", "").strip()
    if raw:
        return [o.strip().rstrip("/") for o in raw.split(",") if o.strip()]
    return [
        "http://localhost:8000",
        "http://127.0.0.1:8000",
        "http://localhost:3000",
        "http://127.0.0.1:3000",
    ]


app = FastAPI(
    title="RukPay — Checkout Intercept API",
    version="0.4.0",
    description=(
        "Deterministic checkout bill breakdown & Sarvam AI explanation API "
        "(105B + Bulbul + Saaras + Sarvam Translate / Mayura + Document AI)."
    ),
)

_allowed_origins = _get_allowed_origins()
app.add_middleware(
    CORSMiddleware,
    allow_origins=_allowed_origins,
    allow_origin_regex=r"^chrome-extension://[a-z]{32}$",
    allow_credentials=False,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["Content-Type"],
)

BRANDING_DIR = BASE_DIR / "extension" / "branding"
if BRANDING_DIR.is_dir():
    app.mount("/branding", StaticFiles(directory=str(BRANDING_DIR)), name="branding")
if ASSETS_DIR.is_dir():
    app.mount("/assets", StaticFiles(directory=str(ASSETS_DIR)), name="assets")
if STORES_DIR.is_dir():
    app.mount("/stores", StaticFiles(directory=str(STORES_DIR)), name="stores")
if FONTS_DIR.is_dir():
    app.mount("/fonts", StaticFiles(directory=str(FONTS_DIR)), name="fonts")


def _check_rate_limit(request: Request) -> None:
    if RATE_LIMIT_PER_MIN <= 0:
        return
    ip = request.client.host if request.client else "local"
    now = time.monotonic()
    q = _rate_buckets[ip]
    cutoff = now - 60.0
    while q and q[0] < cutoff:
        q.popleft()
    if len(q) >= RATE_LIMIT_PER_MIN:
        raise HTTPException(
            status_code=429,
            detail="Too many requests. Please wait a moment and retry.",
        )
    q.append(now)


def _map_sarvam_error(exc: Exception) -> HTTPException:
    if isinstance(exc, SarvamConfigError):
        return HTTPException(status_code=503, detail=str(exc))
    if isinstance(exc, SarvamQuotaError):
        return HTTPException(status_code=429, detail=str(exc))
    if isinstance(exc, SarvamInvalidOutputError):
        return HTTPException(status_code=502, detail=f"Invalid AI response: {exc}")
    if isinstance(exc, ValueError):
        return HTTPException(status_code=400, detail=str(exc))
    if isinstance(exc, SarvamUpstreamError):
        return HTTPException(status_code=502, detail=str(exc))
    return HTTPException(status_code=502, detail="AI provider request failed. Please retry.")


class CartItem(BaseModel):
    id: Optional[str] = Field(default=None, max_length=64)
    name: str = Field(max_length=120)
    price: float = Field(default=0.0, ge=0, le=1_000_000)
    price_paise: Optional[int] = Field(default=None, ge=0, le=100_000_000)
    mrp: Optional[float] = Field(default=None, ge=0, le=1_000_000)
    mrp_paise: Optional[int] = Field(default=None, ge=0, le=100_000_000)
    qty: int = Field(default=1, ge=1, le=99)
    source: Optional[str] = Field(default=None, max_length=32)


class FeeItem(BaseModel):
    id: Optional[str] = Field(default=None, max_length=64)
    label: str = Field(max_length=120)
    amount: float = Field(default=0.0, ge=-1_000_000, le=1_000_000)
    amount_paise: Optional[int] = Field(default=None, ge=-100_000_000, le=100_000_000)
    category: Optional[str] = Field(default=None, max_length=32)
    selection_state: Optional[str] = Field(default=None, max_length=32)
    selected: Optional[bool] = None
    removable: Optional[bool] = None
    source: Optional[str] = Field(default=None, max_length=32)


class InterceptRequest(BaseModel):
    merchant: str = Field(default="Checkout", max_length=60)
    # Ignored intentionally to avoid forwarding/logging full URLs or shopper IDs
    source: str = Field(default="api_client", max_length=32)
    items: List[CartItem] = Field(default_factory=list, max_length=50)
    subtotal: Optional[float] = Field(default=None, ge=0, le=5_000_000)
    subtotal_paise: Optional[int] = Field(default=None, ge=0, le=500_000_000)
    total: Optional[float] = Field(default=None, ge=0, le=5_000_000)
    total_paise: Optional[int] = Field(default=None, ge=0, le=500_000_000)
    discounts: Optional[float] = Field(default=None, ge=0, le=5_000_000)
    discounts_paise: Optional[int] = Field(default=None, ge=0, le=500_000_000)
    fees: List[FeeItem] = Field(default_factory=list, max_length=50)
    budget_limit: Optional[float] = Field(default=None, ge=0, le=5_000_000)
    budget_limit_paise: Optional[int] = Field(default=None, ge=0, le=500_000_000)
    dark_patterns: List[str] = Field(default_factory=list, max_length=25)
    hour_local: Optional[int] = Field(default=None, ge=0, le=23)
    language_code: str = Field(default="en-IN", max_length=16)
    include_audio: bool = True
    passive_stats: Dict[str, Any] = Field(default_factory=dict)


class TTSRequest(BaseModel):
    text: str = Field(min_length=1, max_length=500)
    language_code: str = Field(default="en-IN", max_length=16)


class TranslateRequest(BaseModel):
    text: Optional[str] = Field(default=None, max_length=2000)
    target_language_code: str = Field(default="hi-IN", max_length=16)
    source_language_code: str = Field(default="en-IN", max_length=16)
    mode: str = Field(default="formal", max_length=24)
    model: Optional[str] = Field(default=None, max_length=40)


class TextRebuttalRequest(BaseModel):
    explanation: str = Field(min_length=2, max_length=500)
    merchant: str = Field(default="Checkout", max_length=60)
    items: List[CartItem] = Field(default_factory=list, max_length=50)
    fees: List[FeeItem] = Field(default_factory=list, max_length=50)
    subtotal: Optional[float] = Field(default=None, ge=0, le=5_000_000)
    total: Optional[float] = Field(default=None, ge=0, le=5_000_000)
    budget_limit: Optional[float] = Field(default=None, ge=0, le=5_000_000)
    language_code: str = Field(default="en-IN", max_length=16)
    hour_local: Optional[int] = Field(default=None, ge=0, le=23)
    include_audio: bool = True


class BreakdownRequest(BaseModel):
    merchant: str = Field(default="Checkout", max_length=60)
    source: str = Field(default="api_client", max_length=32)
    items: List[CartItem] = Field(default_factory=list, max_length=50)
    fees: List[FeeItem] = Field(default_factory=list, max_length=50)
    subtotal: Optional[float] = Field(default=None, ge=0, le=5_000_000)
    subtotal_paise: Optional[int] = Field(default=None, ge=0, le=500_000_000)
    total: Optional[float] = Field(default=None, ge=0, le=5_000_000)
    total_paise: Optional[int] = Field(default=None, ge=0, le=500_000_000)
    discounts: Optional[float] = Field(default=None, ge=0, le=5_000_000)
    budget_limit: Optional[float] = Field(default=None, ge=0, le=5_000_000)


@app.get("/", include_in_schema=False)
async def serve_demo() -> FileResponse:
    index_path = SIMULATOR_DIR / "index.html"
    if not index_path.is_file():
        raise HTTPException(status_code=404, detail="Live web demo (simulator/index.html) not found.")
    return FileResponse(str(index_path))


@app.get("/health")
async def health() -> Dict[str, Any]:
    """Basic process liveness plus safe boolean readiness fields."""
    configured, fallback_configured = is_sarvam_configured()
    samvaad = get_samvaad_status()
    return {
        "status": "ok",
        "ready": configured,
        "service": "rukpay-checkout-intercept",
        "version": app.version,
        "sarvam_key_configured": configured,
        "fallback_key_configured": fallback_configured,
        "capabilities": {
            "reasoning_105b": configured,
            "tts_bulbul": configured,
            "stt_saaras": configured,
            "translate": configured,
            "document_ai": configured,
            "voice_agents_samvaad": samvaad["configured"],
        },
        "models": {
            "reasoning": os.getenv("SARVAM_CHAT_MODEL", "sarvam-105b"),
            "tts": os.getenv("SARVAM_TTS_MODEL", "bulbul:v4-flash"),
            "stt": os.getenv("SARVAM_STT_MODEL", "saaras:v4"),
            "translate": os.getenv("SARVAM_TRANSLATE_MODEL", "sarvam-translate:v1"),
            "document_ai": "sarvam-vision (doc-ai/v1)",
        },
        "supported_languages": {k: v["label"] for k, v in LANGUAGE_CONFIG.items()},
        "timestamp": datetime.now().isoformat(),
    }


@app.get("/api/capabilities")
async def capabilities() -> Dict[str, Any]:
    """Expose honest integration readiness without secrets."""
    configured, fallback_configured = is_sarvam_configured()
    samvaad = get_samvaad_status()
    return {
        "version": app.version,
        "sarvam_configured": configured,
        "fallback_key_configured": fallback_configured,
        "products": [
            {"name": "Sarvam 105B", "model": os.getenv("SARVAM_CHAT_MODEL", "sarvam-105b"), "configured": configured},
            {"name": "Bulbul TTS", "model": os.getenv("SARVAM_TTS_MODEL", "bulbul:v4-flash"), "configured": configured},
            {"name": "Saaras STT", "model": os.getenv("SARVAM_STT_MODEL", "saaras:v4"), "configured": configured},
            {"name": "Sarvam Translate / Mayura", "model": os.getenv("SARVAM_TRANSLATE_MODEL", "sarvam-translate:v1"), "configured": configured},
            {"name": "Document AI (Sarvam Vision)", "model": "doc-ai/v1/job/parse", "configured": configured},
            {"name": "Voice Agents (Samvaad)", "model": "apps.sarvam.ai", "configured": samvaad["configured"], "note": samvaad["note"]},
        ],
    }


@app.get("/ready")
async def ready() -> JSONResponse:
    """Strict readiness endpoint returning 503 if Sarvam credentials are missing."""
    configured, fallback_configured = is_sarvam_configured()
    payload = {
        "ready": configured,
        "sarvam_key_configured": configured,
        "fallback_key_configured": fallback_configured,
        "max_audio_bytes": MAX_AUDIO_BYTES,
        "rate_limit_per_min": RATE_LIMIT_PER_MIN,
    }
    return JSONResponse(status_code=200 if configured else 503, content=payload)


@app.post("/api/breakdown")
async def compute_breakdown_endpoint(req: BreakdownRequest) -> Dict[str, Any]:
    """Deterministic local bill calculation (works even when Sarvam AI is offline)."""
    try:
        bd = compute_checkout_breakdown(
            merchant=req.merchant,
            items=[i.model_dump() for i in req.items],
            fees=[f.model_dump() for f in req.fees],
            stated_subtotal_rupees=req.subtotal,
            stated_subtotal_paise=req.subtotal_paise,
            stated_total_rupees=req.total,
            stated_total_paise=req.total_paise,
            discounts_rupees=req.discounts,
            default_source=req.source if req.source in ("simulator", "merchant_dom", "api_client") else "api_client",  # type: ignore[arg-type]
            budget_limit_rupees=req.budget_limit,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return {
        "breakdown": bd,
        "summary_text": build_trusted_summary_text(bd),
    }


@app.post("/api/intercept")
async def intercept_checkout(req: InterceptRequest, request: Request) -> Dict[str, Any]:
    _check_rate_limit(request)
    if req.language_code not in LANGUAGE_CONFIG:
        raise HTTPException(status_code=400, detail=f"Unsupported language_code: {req.language_code}")

    hour = req.hour_local if req.hour_local is not None else datetime.now().hour

    try:
        breakdown = compute_checkout_breakdown(
            merchant=req.merchant,
            items=[item.model_dump() for item in req.items],
            fees=[fee.model_dump() for fee in req.fees],
            stated_subtotal_rupees=req.subtotal,
            stated_subtotal_paise=req.subtotal_paise,
            stated_total_rupees=req.total,
            stated_total_paise=req.total_paise,
            discounts_rupees=req.discounts,
            discounts_paise=req.discounts_paise,
            default_source=req.source if req.source in ("simulator", "merchant_dom", "api_client") else "api_client",  # type: ignore[arg-type]
            budget_limit_rupees=req.budget_limit,
            budget_limit_paise=req.budget_limit_paise,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    async with _ai_semaphore:
        try:
            analysis = await analyze_checkout_with_105b(
                breakdown=breakdown,
                hour_local=hour,
                passive_stats={
                    "checkouts_this_week": int(req.passive_stats.get("checkouts_this_week", 0) or 0),
                    "late_night_checkouts": int(req.passive_stats.get("late_night_checkouts", 0) or 0),
                },
                language_code=req.language_code,
            )
        except Exception as exc:
            raise _map_sarvam_error(exc) from exc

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

    # Return both canonical paise breakdown AND backward-compatible rupee mirrors
    return {
        "merchant": breakdown["merchant"],
        "currency": "INR",
        "units": "rupees_with_paise_breakdown",
        "subtotal": breakdown["items_subtotal_rupees"],
        "total": breakdown["total_before_rupees"],
        "junk_total": paise_to_rupees(breakdown["total_extra_before_paise"]),
        "removable_total": breakdown["removable_rupees"],
        "remaining_charges": breakdown["remaining_charges_rupees"],
        "total_after_removal": breakdown["total_after_rupees"],
        "fees": [
            {
                "label": r["label"],
                "amount": r["amount_rupees"],
                "amount_paise": r["amount_paise"],
                "category": r["category"],
                "selection_state": r["selection_state"],
                "removable": r["removable"],
            }
            for r in breakdown["rows"]
            if r["active"]
        ],
        "dark_patterns": breakdown["factual_signals"],
        "breakdown": breakdown,
        "summary_text": build_trusted_summary_text(breakdown),
        "hour_local": hour,
        "language_code": req.language_code,
        "analysis": analysis,
        "audio": audio_payload,
        "audio_error": audio_error,
    }


@app.post("/api/tts")
async def tts_endpoint(req: TTSRequest, request: Request) -> Dict[str, Any]:
    _check_rate_limit(request)
    if not req.text.strip():
        raise HTTPException(status_code=400, detail="Text cannot be empty.")
    if req.language_code not in LANGUAGE_CONFIG:
        raise HTTPException(status_code=400, detail=f"Unsupported language_code: {req.language_code}")
    async with _ai_semaphore:
        try:
            return await synthesize_speech_bulbul(req.text, req.language_code)
        except Exception as exc:
            raise _map_sarvam_error(exc) from exc


@app.post("/api/translate")
async def translate_endpoint(req: TranslateRequest, request: Request) -> Dict[str, Any]:
    _check_rate_limit(request)
    text = (req.text or "").strip()
    if not text:
        raise HTTPException(status_code=400, detail="Text cannot be empty.")
    if req.target_language_code not in LANGUAGE_CONFIG:
        raise HTTPException(status_code=400, detail=f"Unsupported target_language_code: {req.target_language_code}")
    async with _ai_semaphore:
        try:
            result = await translate_with_sarvam(
                text=text,
                target_language_code=req.target_language_code,
                source_language_code=req.source_language_code,
                mode=req.mode,
                model=req.model,
            )
            verified = extract_number_tokens(text) == extract_number_tokens(result.get("translated_text", ""))
            if not verified or not result.get("amounts_verified"):
                raise SarvamInvalidOutputError("Translation changed the bill amounts.")
            return result
        except Exception as exc:
            raise _map_sarvam_error(exc) from exc


async def _run_rebuttal_reasoning(
    *,
    breakdown: Dict[str, Any],
    transcript: str,
    hour: int,
    language_code: str,
    input_mode: str,
    include_audio: bool,
) -> Dict[str, Any]:
    verdict = await judge_rebuttal_with_105b(
        breakdown=breakdown,
        transcript=transcript,
        hour_local=hour,
        language_code=language_code,
        input_mode=input_mode,
    )
    audio_payload: Optional[Dict[str, Any]] = None
    audio_error: Optional[str] = None
    if include_audio and verdict.get("voice_reply"):
        try:
            audio_payload = await synthesize_speech_bulbul(
                text=str(verdict["voice_reply"]),
                language_code=language_code,
            )
        except Exception as exc:
            audio_error = str(exc)
    return {
        "status": "OK",
        "transcript": transcript,
        "verdict": verdict,
        "audio": audio_payload,
        "audio_error": audio_error,
        "breakdown": breakdown,
    }


@app.post("/api/rebuttal/text")
async def text_rebuttal(req: TextRebuttalRequest, request: Request) -> Dict[str, Any]:
    """Typed alternative sharing the exact same validated 105B + Bulbul path as voice."""
    _check_rate_limit(request)
    if req.language_code not in LANGUAGE_CONFIG:
        raise HTTPException(status_code=400, detail=f"Unsupported language_code: {req.language_code}")
    explanation = req.explanation.strip()
    if len(explanation) < 2:
        raise HTTPException(status_code=400, detail="Please enter a short explanation.")

    hour = req.hour_local if req.hour_local is not None else datetime.now().hour
    breakdown = compute_checkout_breakdown(
        merchant=req.merchant,
        items=[i.model_dump() for i in req.items],
        fees=[f.model_dump() for f in req.fees],
        stated_subtotal_rupees=req.subtotal,
        stated_total_rupees=req.total,
        budget_limit_rupees=req.budget_limit,
    )
    async with _ai_semaphore:
        try:
            return await _run_rebuttal_reasoning(
                breakdown=breakdown,
                transcript=explanation,
                hour=hour,
                language_code=req.language_code,
                input_mode="text",
                include_audio=req.include_audio,
            )
        except Exception as exc:
            raise _map_sarvam_error(exc) from exc


@app.post("/api/rebuttal")
async def voice_rebuttal(
    request: Request,
    audio: UploadFile = File(...),
    merchant: str = Form("Checkout"),
    total: float = Form(0.0),
    junk_total: float = Form(0.0),
    language_code: str = Form("en-IN"),
    hour_local: Optional[int] = Form(None),
) -> Dict[str, Any]:
    """
    Live voice defense flow:
      1. Validate audio MIME type and bounded size
      2. Saaras v4 transcribes user's spoken explanation (codemix friendly)
      3. Empty/silent speech returns neutral NO_SPEECH / RETRY (never a fake FREEZE)
      4. Sarvam 105B returns validated ALLOW or suggested FREEZE
      5. Bulbul speaks the reply
    """
    _check_rate_limit(request)
    if language_code not in LANGUAGE_CONFIG:
        raise HTTPException(status_code=400, detail=f"Unsupported language_code: {language_code}")

    raw_ct = (audio.content_type or "audio/webm").split(";")[0].strip().lower()
    if raw_ct not in ALLOWED_AUDIO_TYPES:
        raise HTTPException(status_code=400, detail=f"Unsupported audio content type: {raw_ct}")

    audio_bytes = await audio.read(MAX_AUDIO_BYTES + 1)
    if not audio_bytes:
        raise HTTPException(status_code=400, detail="Empty audio recording.")
    if len(audio_bytes) > MAX_AUDIO_BYTES:
        raise HTTPException(status_code=413, detail="Audio recording exceeds maximum allowed size.")

    hour = hour_local if hour_local is not None else datetime.now().hour
    subtotal_est = max(0.0, float(total) - max(0.0, float(junk_total)))
    breakdown = compute_checkout_breakdown(
        merchant=merchant[:60],
        items=[],
        fees=[{"label": "Reported non-item charges", "amount": max(0.0, float(junk_total))}] if junk_total > 0 else [],
        stated_subtotal_rupees=subtotal_est,
        stated_total_rupees=max(0.0, float(total)),
        default_source="api_client",
    )

    async with _ai_semaphore:
        try:
            stt = await transcribe_speech_saaras(
                audio_bytes=audio_bytes,
                filename=Path(audio.filename or "defense.webm").name[:80],
                content_type=raw_ct,
                language_code="unknown",
                mode="codemix",
            )
            transcript = stt.get("transcript", "").strip()
            if not transcript:
                return {
                    "status": "NO_SPEECH",
                    "decision": "RETRY",
                    "transcript": "",
                    "stt": stt,
                    "verdict": None,
                    "audio": None,
                    "message": "No clear speech was detected. Try again closer to the mic or use the typed box.",
                }

            result = await _run_rebuttal_reasoning(
                breakdown=breakdown,
                transcript=transcript,
                hour=hour,
                language_code=language_code,
                input_mode="voice",
                include_audio=True,
            )
            result["stt"] = stt
            return result
        except Exception as exc:
            raise _map_sarvam_error(exc) from exc


class AskRequest(BaseModel):
    question: str = Field(min_length=2, max_length=500)
    merchant: Optional[str] = Field(default=None, max_length=60)
    items: List[CartItem] = Field(default_factory=list, max_length=50)
    fees: List[FeeItem] = Field(default_factory=list, max_length=50)
    subtotal_paise: Optional[int] = Field(default=None, ge=0, le=500_000_000)
    total_paise: Optional[int] = Field(default=None, ge=0, le=500_000_000)
    budget_limit_paise: Optional[int] = Field(default=None, ge=0, le=500_000_000)
    daily_remaining_paise: Optional[int] = Field(default=None, ge=-500_000_000, le=500_000_000)
    language_code: str = Field(default="en-IN", max_length=16)
    include_audio: bool = False
    history: List[Dict[str, str]] = Field(default_factory=list, max_length=8)


class BillExplainRequest(BaseModel):
    merchant: str = Field(default="Scanned Bill", max_length=60)
    items: List[CartItem] = Field(default_factory=list, max_length=50)
    fees: List[FeeItem] = Field(default_factory=list, max_length=50)
    subtotal_paise: Optional[int] = Field(default=None, ge=0, le=500_000_000)
    total_paise: Optional[int] = Field(default=None, ge=0, le=500_000_000)
    budget_limit_paise: Optional[int] = Field(default=None, ge=0, le=500_000_000)
    language_code: str = Field(default="en-IN", max_length=16)
    include_audio: bool = False
    translate_to: Optional[str] = Field(default=None, max_length=16)


@app.post("/api/ask")
async def ask_rukpay_endpoint(req: AskRequest, request: Request) -> Dict[str, Any]:
    """Conversational shopping assistant grounded in the active cart (when present)."""
    _check_rate_limit(request)
    if req.language_code not in LANGUAGE_CONFIG:
        raise HTTPException(status_code=400, detail=f"Unsupported language_code: {req.language_code}")

    breakdown: Optional[Dict[str, Any]] = None
    if req.merchant and (req.total_paise is not None or req.items or req.fees):
        try:
            breakdown = compute_checkout_breakdown(
                merchant=req.merchant,
                items=[i.model_dump() for i in req.items],
                fees=[f.model_dump() for f in req.fees],
                stated_subtotal_paise=req.subtotal_paise,
                stated_total_paise=req.total_paise,
                budget_limit_paise=req.budget_limit_paise,
                default_source="merchant_dom",
            )
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc

    async with _ai_semaphore:
        try:
            reply = await ask_rukpay_with_105b(
                question=req.question,
                breakdown=breakdown,
                budget_limit_paise=req.budget_limit_paise,
                daily_remaining_paise=req.daily_remaining_paise,
                language_code=req.language_code,
                history=req.history,
            )
        except Exception as exc:
            raise _map_sarvam_error(exc) from exc

        audio_payload: Optional[Dict[str, Any]] = None
        audio_error: Optional[str] = None
        if req.include_audio and reply.get("answer"):
            try:
                audio_payload = await synthesize_speech_bulbul(
                    text=reply["answer"][:480],
                    language_code=req.language_code,
                )
            except Exception as exc:
                audio_error = str(exc)

    return {
        **reply,
        "audio": audio_payload,
        "audio_error": audio_error,
    }


@app.post("/api/bill/scan")
async def scan_bill_endpoint(
    request: Request,
    file: UploadFile = File(...),
    consent: bool = Form(False),
    language_code: str = Form("en-IN"),
) -> Dict[str, Any]:
    """
    Scan Any Bill using Sarvam Document AI (/doc-ai/v1/job/parse).
    Requires explicit user consent. Validates file type and size.
    Does not retain uploaded documents on disk.
    """
    _check_rate_limit(request)
    if not consent:
        raise HTTPException(
            status_code=400,
            detail="Explicit consent is required before uploading a bill to Sarvam Document AI.",
        )
    if language_code not in LANGUAGE_CONFIG:
        raise HTTPException(status_code=400, detail=f"Unsupported language_code: {language_code}")

    raw_ct = (file.content_type or "").split(";")[0].strip().lower()
    if raw_ct not in ALLOWED_DOCUMENT_TYPES:
        raise HTTPException(
            status_code=400,
            detail="Unsupported file type. Upload a PNG, JPEG, WEBP image or PDF bill.",
        )

    doc_bytes = await file.read(MAX_DOCUMENT_BYTES + 1)
    if not doc_bytes:
        raise HTTPException(status_code=400, detail="Uploaded file is empty.")
    if len(doc_bytes) > MAX_DOCUMENT_BYTES:
        raise HTTPException(status_code=413, detail="Uploaded file exceeds maximum allowed size (10 MB).")

    safe_name = Path(file.filename or "bill.png").name[:80]
    async with _ai_semaphore:
        try:
            doc_res = await parse_document_with_sarvam_doc_ai(
                doc_bytes,
                filename=safe_name,
                content_type=raw_ct,
                language_code=language_code,
            )
        except Exception as exc:
            raise _map_sarvam_error(exc) from exc

    draft = parse_bill_text_to_draft(doc_res.get("raw_text", ""))
    return {
        "model": doc_res.get("model"),
        "status": doc_res.get("status"),
        "language_code": language_code,
        "draft": draft,
        "summary_text": build_trusted_summary_text(draft["breakdown"]),
        "raw_preview": doc_res.get("raw_text", "")[:2500],
        "retained": False,
    }


@app.post("/api/bill/explain")
async def explain_scanned_bill(req: BillExplainRequest, request: Request) -> Dict[str, Any]:
    """
    Recompute exact paise breakdown after user edits a scanned/manual bill,
    and optionally explain (105B), translate (Sarvam Translate), and speak (Bulbul).
    """
    _check_rate_limit(request)
    if req.language_code not in LANGUAGE_CONFIG:
        raise HTTPException(status_code=400, detail=f"Unsupported language_code: {req.language_code}")

    try:
        bd = compute_checkout_breakdown(
            merchant=req.merchant,
            items=[i.model_dump() for i in req.items],
            fees=[f.model_dump() for f in req.fees],
            stated_subtotal_paise=req.subtotal_paise,
            stated_total_paise=req.total_paise,
            budget_limit_paise=req.budget_limit_paise,
            default_source="api_client",
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    summary_text = build_trusted_summary_text(bd)
    analysis: Optional[Dict[str, Any]] = None
    translation: Optional[Dict[str, Any]] = None
    audio_payload: Optional[Dict[str, Any]] = None
    ai_error: Optional[str] = None
    audio_error: Optional[str] = None

    async with _ai_semaphore:
        try:
            analysis = await analyze_checkout_with_105b(
                breakdown=bd,
                hour_local=datetime.now().hour,
                passive_stats={"checkouts_this_week": 0, "late_night_checkouts": 0},
                language_code=req.language_code,
            )
        except Exception as exc:
            ai_error = str(exc)

        if req.translate_to and req.translate_to in LANGUAGE_CONFIG and req.translate_to != "en-IN":
            try:
                tr = await translate_with_sarvam(
                    text=summary_text,
                    source_language_code="en-IN",
                    target_language_code=req.translate_to,
                )
                verified = extract_number_tokens(summary_text) == extract_number_tokens(tr.get("translated_text", ""))
                if verified and tr.get("amounts_verified"):
                    translation = tr
            except Exception:
                translation = None

        script = (analysis or {}).get("voice_script") or summary_text
        if req.include_audio and script:
            try:
                audio_payload = await synthesize_speech_bulbul(
                    text=script[:480],
                    language_code=req.language_code,
                )
            except Exception as exc:
                audio_error = str(exc)

    return {
        "breakdown": bd,
        "summary_text": summary_text,
        "analysis": analysis,
        "translation": translation,
        "audio": audio_payload,
        "ai_error": ai_error,
        "audio_error": audio_error,
    }


if __name__ == "__main__":
    import uvicorn

    port = int(os.getenv("PORT", "8000"))
    uvicorn.run("main:app", host="0.0.0.0", port=port, reload=True)
