"""
RukPay (Checkout Intercept) — FastAPI Backend
Deterministic paise billing engine + Sarvam AI explanations (105B, Bulbul,
Saaras, and Sarvam Translate / Mayura). Serves the Live Web Demo at "/".
"""

from __future__ import annotations

import asyncio
import json
import os
import time
from collections import defaultdict, deque
from datetime import datetime
from pathlib import Path
from typing import Any, Deque, Dict, List, Optional

from fastapi import FastAPI, File, Form, HTTPException, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse, Response, StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from billing import (
    build_trusted_summary_text,
    compute_checkout_breakdown,
    extract_number_tokens,
    paise_to_rupees,
    parse_bill_text_to_draft,
)
from core.errors import map_provider_error
from sarvam_client import (
    LANGUAGE_CONFIG,
    SarvamConfigError,
    SarvamInvalidOutputError,
    SarvamQuotaError,
    SarvamUpstreamError,
    analyze_checkout_with_105b,
    ask_rukpay_with_105b,
    confess_checkout_with_105b,
    get_samvaad_status,
    is_sarvam_configured,
    judge_rebuttal_with_105b,
    parse_document_with_sarvam_doc_ai,
    resolve_detected_language,
    synthesize_speech_bulbul,
    transcribe_speech_saaras,
    translate_with_sarvam,
)
from services.content_studio import (
    build_weekly_recap_script,
    create_and_start_dubbing_job,
    decode_base64_audio,
    get_dubbing_job_status,
)
from services.cowork import (
    cancel_cowork_job,
    find_cheaper_deals_with_cowork,
    generate_weekly_plan_with_cowork,
    get_cowork_job,
    get_cowork_status,
)
from services.dictate import dictate_audio, parse_shopping_list_text
from services.sarvam_prism import assess_purchase_with_prism
from services.stats import fetch_stats, track_event_bg, validate_client_hash
from services.token_factory import (
    compare_extractions,
    verify_bill_image_with_token_factory,
)
from services.voice_agents import (
    VOICE_AGENT_TOOLS,
    execute_read_only_tool,
    get_voice_agents_status,
    voice_sessions,
)

BASE_DIR = Path(__file__).resolve().parent.parent
SIMULATOR_DIR = BASE_DIR / "simulator"
ASSETS_DIR = BASE_DIR / "assets"
STORES_DIR = BASE_DIR / "extension" / "stores"
FONTS_DIR = BASE_DIR / "extension" / "fonts"
STATS_HTML = Path(__file__).resolve().parent / "static" / "stats.html"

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
    version="0.5.0",
    description=(
        "Deterministic integer-paise billing engine & all 11 Sarvam AI integrations "
        "(105B, Bulbul, Saaras, Translate/Mayura, Document AI, Prism, Token Factory, "
        "Dictate, Voice Agents, Content Studio, Cowork)."
    ),
)

_allowed_origins = _get_allowed_origins()
app.add_middleware(
    CORSMiddleware,
    allow_origins=_allowed_origins,
    allow_origin_regex=r"^chrome-extension://[a-z]{32}$",
    allow_credentials=False,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["Content-Type", "X-RukPay-Client"],
)

BRANDING_DIR = BASE_DIR / "extension" / "branding"
EXTENSION_DIR = BASE_DIR / "extension"
if BRANDING_DIR.is_dir():
    app.mount("/branding", StaticFiles(directory=str(BRANDING_DIR)), name="branding")
if ASSETS_DIR.is_dir():
    app.mount("/assets", StaticFiles(directory=str(ASSETS_DIR)), name="assets")
if STORES_DIR.is_dir():
    app.mount("/stores", StaticFiles(directory=str(STORES_DIR)), name="stores")
if FONTS_DIR.is_dir():
    app.mount("/fonts", StaticFiles(directory=str(FONTS_DIR)), name="fonts")


@app.get("/download/extension")
async def download_extension_zip() -> Response:
    """Serve a clean, ready-to-load Chrome MV3 extension ZIP pre-pointed at the live backend."""
    import io
    import zipfile

    if not EXTENSION_DIR.is_dir():
        raise HTTPException(status_code=404, detail="Extension package unavailable.")

    buf = io.BytesIO()
    skip_names = {".DS_Store", "Thumbs.db", "desktop.ini"}
    with zipfile.ZipFile(buf, mode="w", compression=zipfile.ZIP_DEFLATED) as zf:
        for path in sorted(EXTENSION_DIR.rglob("*")):
            if not path.is_file():
                continue
            if path.name in skip_names or path.suffix.lower() == ".map":
                continue
            if "__pycache__" in path.parts:
                continue
            rel = path.relative_to(EXTENSION_DIR)
            # Exclude unused draft wordmarks that are not referenced by manifest/UI
            if str(rel).replace("\\", "/") in ("icons/wordmark-dark.png", "icons/wordmark-light.png"):
                continue
            zf.write(path, arcname=f"RukPay-Extension/{rel.as_posix()}")

    track_event_bg("downloads")
    return Response(
        content=buf.getvalue(),
        media_type="application/zip",
        headers={
            "Content-Disposition": 'attachment; filename="RukPay-Extension.zip"',
            "Cache-Control": "no-store",
        },
    )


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
    return map_provider_error(exc)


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
    track_event_bg("web_visits")
    return FileResponse(str(index_path))


@app.get("/stats", include_in_schema=False)
async def serve_stats_dashboard() -> FileResponse:
    if not STATS_HTML.is_file():
        raise HTTPException(status_code=404, detail="Stats dashboard not found.")
    return FileResponse(str(STATS_HTML))


class StatsPingRequest(BaseModel):
    client_hash: Optional[str] = Field(default=None, max_length=64)


@app.get("/api/stats")
async def get_public_stats(request: Request) -> Dict[str, Any]:
    _check_rate_limit(request)
    return await fetch_stats()


@app.post("/api/stats/ping")
async def post_stats_ping(req: StatsPingRequest, request: Request) -> Dict[str, Any]:
    _check_rate_limit(request)
    raw_hash = req.client_hash or request.headers.get("x-rukpay-client")
    valid_hash = validate_client_hash(raw_hash)
    if valid_hash:
        track_event_bg("ping", valid_hash)
    return {"ok": True}


@app.get("/health")
async def health() -> Dict[str, Any]:
    """Basic process liveness plus safe boolean readiness fields."""
    configured, fallback_configured = is_sarvam_configured()
    va = get_voice_agents_status()
    cw = get_cowork_status()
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
            "prism_decisions": configured,
            "token_factory": configured,
            "dictate": configured,
            "content_studio": configured,
            "voice_agents_samvaad": va["configured"],
            "cowork_managed_agents": cw["configured"],
        },
        "models": {
            "reasoning": os.getenv("SARVAM_CHAT_MODEL", "sarvam-105b"),
            "tts": os.getenv("SARVAM_TTS_MODEL", "bulbul:v4-flash"),
            "stt": os.getenv("SARVAM_STT_MODEL", "saaras:v4"),
            "translate": os.getenv("SARVAM_TRANSLATE_MODEL", "sarvam-translate:v1"),
            "document_ai": "sarvam-vision (doc-ai/v1)",
            "prism": os.getenv("SARVAM_PRISM_MODEL", "sarvam-prism"),
            "token_factory": os.getenv("SARVAM_TOKEN_FACTORY_MODEL", "gemma4"),
            "dictate": os.getenv("SARVAM_DICTATE_MODEL", "dictate-v1"),
        },
        "supported_languages": {k: v["label"] for k, v in LANGUAGE_CONFIG.items()},
        "timestamp": datetime.now().isoformat(),
    }


@app.get("/api/capabilities")
async def capabilities() -> Dict[str, Any]:
    """Expose honest integration readiness for all 11 Sarvam products without secrets."""
    configured, fallback_configured = is_sarvam_configured()
    va = get_voice_agents_status()
    cw = get_cowork_status()
    state_std = "IMPLEMENTED" if configured else "REQUIRES_KEY"
    return {
        "version": app.version,
        "sarvam_configured": configured,
        "fallback_key_configured": fallback_configured,
        "products": [
            {"id": "sarvam_105b", "name": "Sarvam 105B", "model": os.getenv("SARVAM_CHAT_MODEL", "sarvam-105b"), "endpoint": "/v2/chat/completions", "configured": configured, "status": state_std},
            {"id": "saaras", "name": "Saaras STT", "model": os.getenv("SARVAM_STT_MODEL", "saaras:v4"), "endpoint": "/speech-to-text", "configured": configured, "status": state_std},
            {"id": "bulbul", "name": "Bulbul TTS", "model": os.getenv("SARVAM_TTS_MODEL", "bulbul:v4-flash"), "endpoint": "/text-to-speech", "configured": configured, "status": state_std},
            {"id": "translate", "name": "Sarvam Translate / Mayura", "model": os.getenv("SARVAM_TRANSLATE_MODEL", "sarvam-translate:v1"), "endpoint": "/translate", "configured": configured, "status": state_std},
            {"id": "document_ai", "name": "Document AI (Sarvam Vision)", "model": "sarvam-vision", "endpoint": "/doc-ai/v1/job/parse", "configured": configured, "status": state_std},
            {"id": "prism", "name": "Sarvam Prism", "model": os.getenv("SARVAM_PRISM_MODEL", "sarvam-prism"), "endpoint": "/v2/systemone", "configured": configured, "status": state_std},
            {"id": "token_factory", "name": "Token Factory", "model": os.getenv("SARVAM_TOKEN_FACTORY_MODEL", "gemma4"), "endpoint": "/v2/chat/completions", "configured": configured, "status": state_std},
            {"id": "dictate", "name": "Dictate", "model": os.getenv("SARVAM_DICTATE_MODEL", "dictate-v1"), "endpoint": "/v2/dictate", "configured": configured, "status": state_std},
            {"id": "voice_agents", "name": "Voice Agents (Samvaad)", "model": "samvaad", "endpoint": "apps.sarvam.ai", "configured": va["configured"], "status": va["status"], "note": va["note"]},
            {"id": "content_studio", "name": "Content Studio (Dubbing)", "model": "dubbing/jobs", "endpoint": "/dubbing/jobs", "configured": configured, "status": state_std},
            {"id": "cowork", "name": "Cowork (Managed Agents)", "model": os.getenv("SARVAM_COWORK_AGENT_ID") or "unconfigured", "endpoint": "/v1/responses", "configured": cw["configured"], "status": cw["status"], "note": cw["note"]},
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
    track_event_bg("audits", request.headers.get("x-rukpay-client"))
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
    tone: str = Field(default="direct", max_length=16)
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
                tone=req.tone,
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

    track_event_bg("ask_queries", request.headers.get("x-rukpay-client"))
    return {
        **reply,
        "audio": audio_payload,
        "audio_error": audio_error,
    }


def _parse_json_list(raw: str, field_name: str, max_len: int) -> List[Dict[str, Any]]:
    text = (raw or "").strip()
    if not text:
        return []
    try:
        parsed = json.loads(text)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Invalid JSON in {field_name}.") from exc
    if not isinstance(parsed, list):
        raise HTTPException(status_code=400, detail=f"{field_name} must be a JSON array.")
    return [x for x in parsed[:max_len] if isinstance(x, dict)]


async def _prepare_voice_chat_context(
    *,
    request: Request,
    audio: UploadFile,
    merchant: str,
    subtotal_paise: Optional[int],
    total_paise: Optional[int],
    budget_limit_paise: Optional[int],
    fees_json: str,
    items_json: str,
    history_json: str,
    language_code: str,
) -> Dict[str, Any]:
    _check_rate_limit(request)
    lang_norm = (language_code or "en-IN").strip()
    if lang_norm != "auto" and lang_norm not in LANGUAGE_CONFIG:
        raise HTTPException(status_code=400, detail=f"Unsupported language_code: {lang_norm}")

    raw_ct = (audio.content_type or "audio/webm").split(";")[0].strip().lower()
    if raw_ct not in ALLOWED_AUDIO_TYPES:
        raise HTTPException(status_code=400, detail=f"Unsupported audio content type: {raw_ct}")

    audio_bytes = await audio.read(MAX_AUDIO_BYTES + 1)
    if not audio_bytes:
        raise HTTPException(status_code=400, detail="Empty audio recording.")
    if len(audio_bytes) > MAX_AUDIO_BYTES:
        raise HTTPException(status_code=413, detail="Audio recording exceeds maximum allowed size.")

    raw_items = _parse_json_list(items_json, "items_json", 50)
    raw_fees = _parse_json_list(fees_json, "fees_json", 50)
    raw_history = _parse_json_list(history_json, "history_json", 8)

    try:
        items = []
        for it in raw_items:
            if not isinstance(it, dict):
                continue
            clean_it = dict(it)
            if clean_it.get("price") is None:
                clean_it["price"] = 0.0
            if clean_it.get("qty") is None:
                clean_it["qty"] = 1
            if clean_it.get("name") is None:
                clean_it["name"] = ""
            items.append(CartItem(**clean_it).model_dump())

        fees = []
        for fe in raw_fees:
            if not isinstance(fe, dict):
                continue
            clean_fe = dict(fe)
            if clean_fe.get("amount") is None:
                ap = clean_fe.get("amount_paise")
                clean_fe["amount"] = (float(ap) / 100.0) if ap is not None else 0.0
            if clean_fe.get("label") is None:
                continue
            fees.append(FeeItem(**clean_fe).model_dump())
    except Exception as exc:
        raise HTTPException(status_code=400, detail="Invalid cart item or fee entry.") from exc

    history = [
        {"role": str(t.get("role", "")), "content": str(t.get("content", ""))[:300]}
        for t in raw_history
        if t.get("role") in ("user", "assistant") and str(t.get("content", "")).strip()
    ]

    breakdown: Optional[Dict[str, Any]] = None
    clean_merchant = merchant.strip()
    if clean_merchant and (total_paise is not None or items or fees):
        try:
            breakdown = compute_checkout_breakdown(
                merchant=clean_merchant,
                items=items,
                fees=fees,
                stated_subtotal_paise=subtotal_paise,
                stated_total_paise=total_paise,
                budget_limit_paise=budget_limit_paise,
                default_source="merchant_dom",
            )
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc

    return {
        "audio_bytes": audio_bytes,
        "filename": Path(audio.filename or "voice-turn.webm").name[:80],
        "content_type": raw_ct,
        "language_code": lang_norm,
        "history": history,
        "breakdown": breakdown,
    }


@app.post("/api/voice/chat")
async def voice_chat_endpoint(
    request: Request,
    audio: UploadFile = File(...),
    merchant: str = Form("", max_length=60),
    subtotal_paise: Optional[int] = Form(None, ge=0, le=500_000_000),
    total_paise: Optional[int] = Form(None, ge=0, le=500_000_000),
    budget_limit_paise: Optional[int] = Form(None, ge=0, le=500_000_000),
    daily_remaining_paise: Optional[int] = Form(None, ge=-500_000_000, le=500_000_000),
    fees_json: str = Form("[]"),
    items_json: str = Form("[]"),
    history_json: str = Form("[]"),
    language_code: str = Form("en-IN", max_length=16),
    auto_language: bool = Form(False),
    tone: str = Form("direct", max_length=16),
    include_audio: bool = Form(True),
) -> Dict[str, Any]:
    """
    Single-round-trip live voice conversation loop grounded in exact bill math.
    Supports language_code='auto' (or auto_language=true) and tones: calm|direct|confess.
    Audio bytes are processed in memory and never retained on disk.
    """
    ctx = await _prepare_voice_chat_context(
        request=request,
        audio=audio,
        merchant=merchant,
        subtotal_paise=subtotal_paise,
        total_paise=total_paise,
        budget_limit_paise=budget_limit_paise,
        fees_json=fees_json,
        items_json=items_json,
        history_json=history_json,
        language_code=language_code,
    )
    use_auto = auto_language or ctx["language_code"] == "auto"
    fallback_lang = "hi-IN" if ctx["language_code"] == "auto" else ctx["language_code"]

    t_start = time.perf_counter()
    async with _ai_semaphore:
        try:
            t0 = time.perf_counter()
            stt = await transcribe_speech_saaras(
                audio_bytes=ctx["audio_bytes"],
                filename=ctx["filename"],
                content_type=ctx["content_type"],
                language_code="unknown",
                mode="codemix",
            )
            stt_ms = int(round((time.perf_counter() - t0) * 1000))
            transcript = stt.get("transcript", "").strip()
            if not transcript:
                return {
                    "status": "NO_SPEECH",
                    "decision": "RETRY",
                    "transcript": "",
                    "answer": "",
                    "stt": stt,
                    "audio": None,
                    "audio_error": None,
                    "timings_ms": {"stt": stt_ms, "llm": 0, "tts": 0, "total": stt_ms},
                }

            detected_lang = resolve_detected_language(stt.get("language_code"), fallback_lang)
            effective_lang = detected_lang if use_auto else fallback_lang

            t1 = time.perf_counter()
            reply = await ask_rukpay_with_105b(
                question=transcript,
                breakdown=ctx["breakdown"],
                budget_limit_paise=budget_limit_paise,
                daily_remaining_paise=daily_remaining_paise,
                language_code=effective_lang,
                history=ctx["history"],
                tone=tone,
            )
            llm_ms = int(round((time.perf_counter() - t1) * 1000))

            # If user explicitly asked to switch/translate language, speak in that target locale
            speak_lang = effective_lang
            if reply.get("action", {}) and reply["action"].get("type") == "TRANSLATE_BREAKDOWN":
                target_code = reply["action"].get("target_language_code")
                if target_code in LANGUAGE_CONFIG:
                    speak_lang = target_code

            audio_payload: Optional[Dict[str, Any]] = None
            audio_error: Optional[str] = None
            tts_ms = 0
            if include_audio and reply.get("answer"):
                t2 = time.perf_counter()
                try:
                    audio_payload = await synthesize_speech_bulbul(
                        text=reply["answer"][:480],
                        language_code=speak_lang,
                    )
                except Exception as exc:
                    audio_error = str(exc)
                tts_ms = int(round((time.perf_counter() - t2) * 1000))

            total_ms = int(round((time.perf_counter() - t_start) * 1000))
            track_event_bg("voice_turns", request.headers.get("x-rukpay-client"))
            return {
                "status": "OK",
                "transcript": transcript,
                "detected_language": detected_lang,
                "auto_switched": use_auto and detected_lang != fallback_lang,
                "stt": stt,
                **reply,
                "audio": audio_payload,
                "audio_error": audio_error,
                "timings_ms": {"stt": stt_ms, "llm": llm_ms, "tts": tts_ms, "total": total_ms},
            }
        except Exception as exc:
            raise _map_sarvam_error(exc) from exc


@app.post("/api/voice/chat/stream")
async def voice_chat_stream_endpoint(
    request: Request,
    audio: UploadFile = File(...),
    merchant: str = Form("", max_length=60),
    subtotal_paise: Optional[int] = Form(None, ge=0, le=500_000_000),
    total_paise: Optional[int] = Form(None, ge=0, le=500_000_000),
    budget_limit_paise: Optional[int] = Form(None, ge=0, le=500_000_000),
    daily_remaining_paise: Optional[int] = Form(None, ge=-500_000_000, le=500_000_000),
    fees_json: str = Form("[]"),
    items_json: str = Form("[]"),
    history_json: str = Form("[]"),
    language_code: str = Form("auto", max_length=16),
    auto_language: bool = Form(False),
    tone: str = Form("direct", max_length=16),
    include_audio: bool = Form(True),
) -> StreamingResponse:
    """
    Progressive NDJSON stream for live voice:
      1. event='stt' (or 'no_speech') as soon as Saaras finishes
      2. event='answer' (with action chip & tone) as soon as Sarvam 105B finishes
      3. event='audio' (with Bulbul WAV + timings_ms) as soon as TTS finishes
    """
    ctx = await _prepare_voice_chat_context(
        request=request,
        audio=audio,
        merchant=merchant,
        subtotal_paise=subtotal_paise,
        total_paise=total_paise,
        budget_limit_paise=budget_limit_paise,
        fees_json=fees_json,
        items_json=items_json,
        history_json=history_json,
        language_code=language_code,
    )
    use_auto = auto_language or ctx["language_code"] == "auto"
    fallback_lang = "hi-IN" if ctx["language_code"] == "auto" else ctx["language_code"]

    async def event_stream():
        t_start = time.perf_counter()
        async with _ai_semaphore:
            try:
                t0 = time.perf_counter()
                stt = await transcribe_speech_saaras(
                    audio_bytes=ctx["audio_bytes"],
                    filename=ctx["filename"],
                    content_type=ctx["content_type"],
                    language_code="unknown",
                    mode="codemix",
                )
                stt_ms = int(round((time.perf_counter() - t0) * 1000))
                transcript = stt.get("transcript", "").strip()
                if not transcript:
                    yield json.dumps({
                        "event": "no_speech",
                        "stt_ms": stt_ms,
                        "message": "No clear speech detected.",
                    }, ensure_ascii=False) + "\n"
                    return

                detected_lang = resolve_detected_language(stt.get("language_code"), fallback_lang)
                effective_lang = detected_lang if use_auto else fallback_lang
                yield json.dumps({
                    "event": "stt",
                    "transcript": transcript,
                    "detected_language": detected_lang,
                    "effective_language": effective_lang,
                    "auto_switched": use_auto and detected_lang != fallback_lang,
                    "stt_ms": stt_ms,
                    "model": stt.get("model", "saaras:v4"),
                }, ensure_ascii=False) + "\n"

                t1 = time.perf_counter()
                reply = await ask_rukpay_with_105b(
                    question=transcript,
                    breakdown=ctx["breakdown"],
                    budget_limit_paise=budget_limit_paise,
                    daily_remaining_paise=daily_remaining_paise,
                    language_code=effective_lang,
                    history=ctx["history"],
                    tone=tone,
                )
                llm_ms = int(round((time.perf_counter() - t1) * 1000))
                yield json.dumps({
                    "event": "answer",
                    **reply,
                    "llm_ms": llm_ms,
                    "detected_language": detected_lang,
                }, ensure_ascii=False) + "\n"

                audio_payload: Optional[Dict[str, Any]] = None
                audio_error: Optional[str] = None
                tts_ms = 0
                speak_lang = effective_lang
                if reply.get("action") and reply["action"].get("type") == "TRANSLATE_BREAKDOWN":
                    target_code = reply["action"].get("target_language_code")
                    if target_code in LANGUAGE_CONFIG:
                        speak_lang = target_code
                if include_audio and reply.get("answer"):
                    t2 = time.perf_counter()
                    try:
                        audio_payload = await synthesize_speech_bulbul(
                            text=reply["answer"][:480],
                            language_code=speak_lang,
                        )
                    except Exception as exc:
                        audio_error = str(exc)
                    tts_ms = int(round((time.perf_counter() - t2) * 1000))

                total_ms = int(round((time.perf_counter() - t_start) * 1000))
                track_event_bg("voice_turns", request.headers.get("x-rukpay-client"))
                yield json.dumps({
                    "event": "audio",
                    "audio": audio_payload,
                    "audio_error": audio_error,
                    "tts_ms": tts_ms,
                    "timings_ms": {"stt": stt_ms, "llm": llm_ms, "tts": tts_ms, "total": total_ms},
                }, ensure_ascii=False) + "\n"
            except Exception as exc:
                err = _map_sarvam_error(exc)
                yield json.dumps({
                    "event": "error",
                    "status_code": err.status_code,
                    "detail": str(err.detail),
                }, ensure_ascii=False) + "\n"

    return StreamingResponse(
        event_stream(),
        media_type="application/x-ndjson",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


class ConfessRequest(BaseModel):
    merchant: str = "Swiggy"
    items: List[CartItem] = Field(default_factory=list)
    fees: List[FeeItem] = Field(default_factory=list)
    subtotal_paise: Optional[int] = Field(default=None, ge=0, le=500_000_000)
    total_paise: Optional[int] = Field(default=None, ge=0, le=500_000_000)
    hour_local: Optional[int] = Field(default=None, ge=0, le=23)
    language_code: str = "hi-IN"
    include_audio: bool = True


@app.post("/api/confess")
async def confess_checkout_endpoint(req: ConfessRequest, request: Request) -> Dict[str, Any]:
    """Confess Mode: dark-pattern checkout persona explaining extra fees aloud via Sarvam 105B + Bulbul."""
    _check_rate_limit(request)
    if req.language_code not in LANGUAGE_CONFIG:
        raise HTTPException(status_code=400, detail=f"Unsupported language_code: {req.language_code}")
    try:
        breakdown = compute_checkout_breakdown(
            merchant=req.merchant.strip() or "Checkout",
            items=[it.model_dump() for it in req.items],
            fees=[fe.model_dump() for fe in req.fees],
            stated_subtotal_paise=req.subtotal_paise,
            stated_total_paise=req.total_paise,
            default_source="merchant_dom",
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    hour = req.hour_local if req.hour_local is not None else datetime.now().hour
    async with _ai_semaphore:
        try:
            result = await confess_checkout_with_105b(
                breakdown=breakdown,
                language_code=req.language_code,
                hour_local=hour,
            )
            audio_payload: Optional[Dict[str, Any]] = None
            audio_error: Optional[str] = None
            if req.include_audio and result.get("confession"):
                try:
                    audio_payload = await synthesize_speech_bulbul(
                        text=result["confession"][:480],
                        language_code=req.language_code,
                    )
                except Exception as exc:
                    audio_error = str(exc)
            return {
                "status": "OK",
                "merchant": breakdown.get("merchant"),
                **result,
                "audio": audio_payload,
                "audio_error": audio_error,
            }
        except Exception as exc:
            raise _map_sarvam_error(exc) from exc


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
    track_event_bg("bill_scans", request.headers.get("x-rukpay-client"))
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


# ===========================================================================
# Product 6 — Sarvam Prism (Decisions API: POST /v2/systemone)
# ===========================================================================

class PrismAssessRequest(BaseModel):
    merchant: str = Field(default="Checkout", max_length=60)
    items: List[CartItem] = Field(default_factory=list, max_length=50)
    fees: List[FeeItem] = Field(default_factory=list, max_length=50)
    subtotal_paise: Optional[int] = Field(default=None, ge=0, le=500_000_000)
    total_paise: Optional[int] = Field(default=None, ge=0, le=500_000_000)
    discounts_paise: Optional[int] = Field(default=None, ge=0, le=500_000_000)
    budget_limit_paise: Optional[int] = Field(default=None, ge=0, le=500_000_000)
    intention: Optional[str] = Field(default=None, max_length=300)
    hour_local: Optional[int] = Field(default=None, ge=0, le=23)
    data_complete: bool = True
    include_explanation: bool = False
    language_code: str = Field(default="en-IN", max_length=16)


@app.post("/api/prism/assess")
async def prism_assess_endpoint(req: PrismAssessRequest, request: Request) -> Dict[str, Any]:
    """Structured purchase assessment using Sarvam Prism Decisions API (sarvam-prism)."""
    _check_rate_limit(request)
    if req.language_code not in LANGUAGE_CONFIG:
        raise HTTPException(status_code=400, detail=f"Unsupported language_code: {req.language_code}")
    hour = req.hour_local if req.hour_local is not None else datetime.now().hour
    try:
        bd = compute_checkout_breakdown(
            merchant=req.merchant,
            items=[i.model_dump() for i in req.items],
            fees=[f.model_dump() for f in req.fees],
            stated_subtotal_paise=req.subtotal_paise,
            stated_total_paise=req.total_paise,
            discounts_paise=req.discounts_paise,
            budget_limit_paise=req.budget_limit_paise,
            default_source="merchant_dom",
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    async with _ai_semaphore:
        try:
            assessment = await assess_purchase_with_prism(
                breakdown=bd,
                intention=req.intention,
                hour_local=hour,
                data_complete=req.data_complete,
            )
        except Exception as exc:
            raise _map_sarvam_error(exc) from exc

        explanation: Optional[str] = None
        if req.include_explanation:
            try:
                ans = await ask_rukpay_with_105b(
                    question=(
                        f"Briefly explain why Prism assessed this order as '{assessment['decision_label']}' "
                        f"using only the verified cart numbers."
                    ),
                    breakdown=bd,
                    budget_limit_paise=req.budget_limit_paise,
                    language_code=req.language_code,
                )
                explanation = ans.get("answer")
            except Exception:
                explanation = None

    return {
        "assessment": assessment,
        "explanation": explanation,
        "breakdown": bd,
        "summary_text": build_trusted_summary_text(bd),
    }


# ===========================================================================
# Product 7 — Token Factory (gemma4 independent bill second opinion)
# ===========================================================================

@app.post("/api/token-factory/verify-bill")
async def token_factory_verify_bill(
    request: Request,
    file: UploadFile = File(...),
    consent: bool = Form(False),
    doc_ai_draft_json: Optional[str] = Form(None),
) -> Dict[str, Any]:
    """
    Independently inspect an uploaded bill image using Token Factory (gemma4)
    and compare against Document AI extraction without silently altering amounts.
    """
    _check_rate_limit(request)
    if not consent:
        raise HTTPException(
            status_code=400,
            detail="Explicit consent is required before sending an image to Token Factory.",
        )
    raw_ct = (file.content_type or "").split(";")[0].strip().lower()
    if raw_ct not in ("image/png", "image/jpeg", "image/webp"):
        raise HTTPException(
            status_code=400,
            detail="Token Factory visual verification supports PNG, JPEG, or WEBP images.",
        )
    img_bytes = await file.read(MAX_DOCUMENT_BYTES + 1)
    if not img_bytes:
        raise HTTPException(status_code=400, detail="Uploaded image is empty.")
    if len(img_bytes) > MAX_DOCUMENT_BYTES:
        raise HTTPException(status_code=413, detail="Image exceeds maximum allowed size (10 MB).")

    import json as _json
    doc_draft: Optional[Dict[str, Any]] = None
    if doc_ai_draft_json:
        try:
            parsed = _json.loads(doc_ai_draft_json)
            if isinstance(parsed, dict):
                doc_draft = parsed
        except Exception:
            raise HTTPException(status_code=400, detail="Invalid doc_ai_draft_json payload.")

    async with _ai_semaphore:
        try:
            tf = await verify_bill_image_with_token_factory(img_bytes, content_type=raw_ct)
        except Exception as exc:
            raise _map_sarvam_error(exc) from exc

    comparison = compare_extractions(doc_draft, tf["extraction"]) if doc_draft else None
    return {
        "model": tf["model"],
        "extraction": tf["extraction"],
        "comparison": comparison,
        "retained": False,
        "note": "Review differences before accepting. Final amounts are computed deterministically.",
    }


# ===========================================================================
# Product 8 — Sarvam Dictate (Voice Shopping Planner: POST /v2/dictate)
# ===========================================================================

@app.post("/api/dictate/shopping-list")
async def dictate_shopping_list(
    request: Request,
    audio: Optional[UploadFile] = File(None),
    text_fallback: Optional[str] = Form(None),
    language_code: str = Form("auto"),
    mode: str = Form("codemix"),
) -> Dict[str, Any]:
    """
    Create an editable shopping list & proposed budget via Sarvam Dictate (POST /v2/dictate),
    or parse typed fallback text when microphone access is unavailable.
    """
    _check_rate_limit(request)
    if audio is not None:
        raw_ct = (audio.content_type or "audio/webm").split(";")[0].strip().lower()
        if raw_ct not in ALLOWED_AUDIO_TYPES:
            raise HTTPException(status_code=400, detail=f"Unsupported audio content type: {raw_ct}")
        audio_bytes = await audio.read(MAX_AUDIO_BYTES + 1)
        if not audio_bytes:
            raise HTTPException(status_code=400, detail="Empty audio clip.")
        if len(audio_bytes) > MAX_AUDIO_BYTES:
            raise HTTPException(status_code=413, detail="Audio clip exceeds maximum allowed size.")

        async with _ai_semaphore:
            try:
                dic = await dictate_audio(
                    audio_bytes,
                    filename=Path(audio.filename or "list.webm").name[:80],
                    content_type=raw_ct,
                    language_code=language_code,
                    mode=mode,
                )
            except Exception as exc:
                raise _map_sarvam_error(exc) from exc

        parsed = parse_shopping_list_text(dic["text"])
        return {
            "source": "dictate_api",
            "dictate": dic,
            "shopping_list": parsed,
        }

    typed = (text_fallback or "").strip()
    if not typed:
        raise HTTPException(status_code=400, detail="Provide an audio clip or typed shopping note.")
    return {
        "source": "typed_fallback",
        "dictate": None,
        "shopping_list": parse_shopping_list_text(typed),
    }


# ===========================================================================
# Product 9 — Voice Agents (Samvaad) isolated session & read-only HTTPS tools
# ===========================================================================

class VoiceSessionCreateRequest(BaseModel):
    consent: bool = False
    merchant: Optional[str] = Field(default=None, max_length=60)
    items: List[CartItem] = Field(default_factory=list, max_length=50)
    fees: List[FeeItem] = Field(default_factory=list, max_length=50)
    subtotal_paise: Optional[int] = Field(default=None, ge=0, le=500_000_000)
    total_paise: Optional[int] = Field(default=None, ge=0, le=500_000_000)
    budget_limit_paise: Optional[int] = Field(default=None, ge=0, le=500_000_000)
    daily_limit_paise: Optional[int] = Field(default=None, ge=0, le=500_000_000)
    weekly_limit_paise: Optional[int] = Field(default=None, ge=0, le=500_000_000)
    spending_summary: Dict[str, Any] = Field(default_factory=dict)


@app.post("/api/voice-agents/session")
async def create_voice_agent_session(req: VoiceSessionCreateRequest, request: Request) -> Dict[str, Any]:
    """Create a short-lived, isolated read-only tool session for Talk to RukPay."""
    _check_rate_limit(request)
    if not req.consent:
        raise HTTPException(status_code=400, detail="Explicit consent is required to share cart data with a voice session.")
    bd: Optional[Dict[str, Any]] = None
    if req.merchant and (req.total_paise is not None or req.items or req.fees):
        bd = compute_checkout_breakdown(
            merchant=req.merchant,
            items=[i.model_dump() for i in req.items],
            fees=[f.model_dump() for f in req.fees],
            stated_subtotal_paise=req.subtotal_paise,
            stated_total_paise=req.total_paise,
            budget_limit_paise=req.budget_limit_paise,
            default_source="merchant_dom",
        )
    session = voice_sessions.create({
        "breakdown": bd,
        "budget_limit_paise": req.budget_limit_paise,
        "daily_limit_paise": req.daily_limit_paise,
        "weekly_limit_paise": req.weekly_limit_paise,
        "spending_summary": req.spending_summary,
    })
    return {
        **session,
        "samvaad": get_voice_agents_status(),
        "allowed_tools": list(VOICE_AGENT_TOOLS),
    }


@app.delete("/api/voice-agents/session/{session_id}")
async def end_voice_agent_session(session_id: str, request: Request) -> Dict[str, Any]:
    auth = request.headers.get("authorization", "")
    token = auth.removeprefix("Bearer ").strip() if auth.lower().startswith("bearer ") else ""
    deleted = voice_sessions.delete(session_id, token)
    if not deleted:
        raise HTTPException(status_code=401, detail="Invalid or expired voice session token.")
    return {"deleted": True, "session_id": session_id}


@app.get("/api/voice-agents/tools/{session_id}/{tool_name}")
async def call_voice_agent_tool(session_id: str, tool_name: str, request: Request) -> Dict[str, Any]:
    """Read-only HTTPS tool endpoint called by Samvaad Voice Agents with per-session bearer auth."""
    _check_rate_limit(request)
    auth = request.headers.get("authorization", "")
    token = auth.removeprefix("Bearer ").strip() if auth.lower().startswith("bearer ") else ""
    entry = voice_sessions.get_authorized(session_id, token)
    if not entry:
        raise HTTPException(status_code=401, detail="Unauthorized or expired voice agent session.")
    try:
        return execute_read_only_tool(entry, tool_name)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


# ===========================================================================
# Product 10 — Content Studio (Multilingual Dubbing Recap)
# ===========================================================================

class ContentStudioRecapRequest(BaseModel):
    summary: Dict[str, Any] = Field(default_factory=dict)
    source_language_code: str = Field(default="en-IN", max_length=16)
    target_language_codes: List[str] = Field(default_factory=lambda: ["hi-IN"], max_length=10)
    export_options: List[str] = Field(default_factory=lambda: ["audio", "srt"], max_length=3)
    generate_media: bool = False  # Opt-in only to prevent accidental credit spend
    consent: bool = False


@app.post("/api/content-studio/recap")
async def content_studio_recap(req: ContentStudioRecapRequest, request: Request) -> Dict[str, Any]:
    """Preview weekly recap script locally, or start an opt-in Content Studio dubbing job."""
    _check_rate_limit(request)
    script_info = build_weekly_recap_script(req.summary)
    if not req.generate_media:
        return {
            "mode": "preview",
            "script": script_info,
            "job": None,
            "note": "Preview only — set generate_media=true with consent=true to start a paid Dubbing job.",
        }
    if not req.consent:
        raise HTTPException(status_code=400, detail="Explicit consent is required to generate a Content Studio recap.")

    valid_targets = [c for c in req.target_language_codes if c in LANGUAGE_CONFIG]
    if not valid_targets:
        raise HTTPException(status_code=400, detail="No supported target languages selected.")

    async with _ai_semaphore:
        try:
            tts = await synthesize_speech_bulbul(
                text=script_info["script"][:490],
                language_code=req.source_language_code if req.source_language_code in LANGUAGE_CONFIG else "en-IN",
            )
            wav_bytes = decode_base64_audio(tts["audio_base64"])
            job = await create_and_start_dubbing_job(
                source_audio_bytes=wav_bytes,
                source_language_code=req.source_language_code,
                target_language_codes=valid_targets,
                export_options=req.export_options,
                content_type="audio/wav",
            )
        except Exception as exc:
            raise _map_sarvam_error(exc) from exc

    return {
        "mode": "dubbing_started",
        "script": script_info,
        "source_narration_model": tts.get("model"),
        "job": job,
    }


@app.get("/api/content-studio/jobs/{job_id}")
async def content_studio_job_status(job_id: str, request: Request) -> Dict[str, Any]:
    _check_rate_limit(request)
    try:
        return await get_dubbing_job_status(job_id)
    except Exception as exc:
        raise _map_sarvam_error(exc) from exc


# ===========================================================================
# Product 11 — Cowork / Managed Agents (RukPay Savings Analyst)
# ===========================================================================

class CoworkPlanRequest(BaseModel):
    summary: Dict[str, Any] = Field(default_factory=dict)
    consent: bool = False
    language_code: str = Field(default="en-IN", max_length=16)


@app.post("/api/cowork/weekly-plan")
async def cowork_weekly_plan(req: CoworkPlanRequest, request: Request) -> Dict[str, Any]:
    """Generate a weekly spending action plan using a configured Sarvam Cowork agent."""
    _check_rate_limit(request)
    if not req.consent:
        raise HTTPException(
            status_code=400,
            detail="Explicit consent is required before sending aggregate spending records to Cowork.",
        )
    if req.language_code not in LANGUAGE_CONFIG:
        raise HTTPException(status_code=400, detail=f"Unsupported language_code: {req.language_code}")
    async with _ai_semaphore:
        try:
            return await generate_weekly_plan_with_cowork(
                summary=req.summary,
                language_code=req.language_code,
            )
        except Exception as exc:
            raise _map_sarvam_error(exc) from exc


@app.get("/api/cowork/jobs/{job_id}")
async def cowork_job_status(job_id: str) -> Dict[str, Any]:
    job = get_cowork_job(job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Cowork job not found.")
    return job


@app.post("/api/cowork/jobs/{job_id}/cancel")
async def cowork_job_cancel(job_id: str) -> Dict[str, Any]:
    if not cancel_cowork_job(job_id):
        raise HTTPException(status_code=404, detail="Cowork job not found.")
    return {"job_id": job_id, "status": "cancelled"}


class FindCheaperRequest(BaseModel):
    query: str = Field(min_length=3, max_length=140)
    current_merchant: str = Field(default="", max_length=60)
    current_price_paise: Optional[int] = Field(default=None, ge=0, le=500_000_000)
    max_results: int = Field(default=5, ge=1, le=8)


@app.post("/api/compare/find-cheaper")
async def compare_find_cheaper(req: FindCheaperRequest, request: Request) -> Dict[str, Any]:
    """Opt-in live price comparison via Sarvam Cowork web_search with strict citation URL checks."""
    _check_rate_limit(request)
    async with _ai_semaphore:
        try:
            res = await find_cheaper_deals_with_cowork(
                query=req.query,
                current_merchant=req.current_merchant,
                current_price_paise=req.current_price_paise,
                max_results=req.max_results,
            )
            track_event_bg("deal_checks", request.headers.get("x-rukpay-client"))
            return res
        except Exception as exc:
            raise _map_sarvam_error(exc) from exc


if __name__ == "__main__":
    import uvicorn

    port = int(os.getenv("PORT", "8000"))
    uvicorn.run("main:app", host="0.0.0.0", port=port, reload=True)
