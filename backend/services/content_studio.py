"""
Product 10 — Sarvam Content Studio (Multilingual Dubbing API)
Official async 5-step workflow:
  1. POST https://api.sarvam.ai/dubbing/jobs
  2. PUT  <signed upload_url>
  3. POST https://api.sarvam.ai/dubbing/jobs/{job_id}/start
  4. GET  https://api.sarvam.ai/dubbing/jobs/{job_id}/live-status
  5. GET  https://api.sarvam.ai/dubbing/jobs/{job_id}/export-status

Creates a concise, honest weekly spending recap script from verified local records
(keeping verified savings, potential savings, fees, and paused carts separate),
uses preset voices only (voice_cloning=False), and tracks jobs to avoid duplicate spend.
"""

from __future__ import annotations

import base64
from typing import Any, Dict, List, Optional

import httpx

from billing import format_inr
from core.errors import SarvamInvalidOutputError, SarvamUpstreamError
from core.http import SARVAM_BASE, get_api_keys, post_with_key_fallback, raise_safe_http_error


def build_weekly_recap_script(summary: Dict[str, Any]) -> Dict[str, Any]:
    """Generate a deterministic, accurate weekly narration script from aggregate stats."""
    checkouts = int(summary.get("checkouts_this_week") or 0)
    verified_p = max(0, int(summary.get("live_verified_saved_paise") or 0))
    potential_p = max(0, int(summary.get("optional_expenses_paise") or 0))
    platform_p = max(0, int(summary.get("platform_fees_paise") or 0))
    delivery_p = max(0, int(summary.get("delivery_fees_paise") or 0))
    paused_p = max(0, int(summary.get("active_paused_paise") or 0))
    late_night = max(0, int(summary.get("late_night_checkouts") or 0))
    weekly_limit_p = summary.get("weekly_limit_paise")
    total_reviewed_p = max(0, int(summary.get("total_reviewed_paise") or 0))

    if checkouts == 0:
        script = (
            "This is your RukPay Weekly Recap. No store checkouts were reviewed in the last 7 days, "
            "so no spending totals are reported. Verified savings are Rs 0."
        )
        return {
            "script": script,
            "data_complete": False,
            "expected_amounts": ["0"],
        }

    parts = [
        f"This is your RukPay Weekly Recap. You reviewed {checkouts} checkout{'s' if checkouts != 1 else ''} "
        f"totalling {format_inr(total_reviewed_p, include_symbol=False)}.",
        f"Verified savings: {format_inr(verified_p, include_symbol=False)}.",
        f"Optional expenses seen: {format_inr(potential_p, include_symbol=False)}.",
        f"Mandatory charges spotted include {format_inr(platform_p, include_symbol=False)} in platform and handling fees "
        f"and {format_inr(delivery_p, include_symbol=False)} in delivery and surge fees.",
    ]
    if paused_p > 0:
        parts.append(
            f"Voluntary paused carts total {format_inr(paused_p, include_symbol=False)}, tracked separately from savings."
        )
    if late_night > 0:
        parts.append(f"{late_night} checkouts happened late at night.")
    if isinstance(weekly_limit_p, int) and weekly_limit_p >= 0:
        diff = weekly_limit_p - total_reviewed_p
        if diff >= 0:
            parts.append(f"You are {format_inr(diff, include_symbol=False)} under your weekly budget.")
        else:
            parts.append(f"You are {format_inr(abs(diff), include_symbol=False)} over your weekly budget.")
    parts.append("Review optional add-ons before paying next week.")

    return {
        "script": " ".join(parts),
        "data_complete": True,
        "amounts_require_review": True,
        "note": "Dubbed audio/video numbers cannot be automatically verified until reviewed; cross-check against the printed report.",
    }


async def create_and_start_dubbing_job(
    *,
    source_audio_bytes: bytes,
    source_language_code: str = "en-IN",
    target_language_codes: List[str],
    export_options: Optional[List[str]] = None,
    content_type: str = "audio/wav",
) -> Dict[str, Any]:
    """Execute steps 1–3 of Sarvam Content Studio Dubbing API: create -> PUT upload -> start."""
    if not source_audio_bytes:
        raise ValueError("Source narration audio is required.")
    if not target_language_codes:
        raise ValueError("Select at least one target language.")

    exports = export_options or ["audio", "srt"]
    create_payload = {
        "src_lang": source_language_code,
        "target_langs": target_language_codes[:12],
        "export_options": exports,
        "voice_cloning": False,  # Never clone voices without explicit authorization
        "voice_id": "shubh",  # Preset voice (single-speaker mode with voice_cloning=False)
        "num_speakers": 1,
    }

    timeout = httpx.Timeout(30.0, connect=8.0)
    async with httpx.AsyncClient(timeout=timeout) as client:
        # 1) Create job
        create_resp, used_backup = await post_with_key_fallback(
            client,
            f"{SARVAM_BASE}/dubbing/jobs",
            json_payload=create_payload,
        )
        if create_resp.status_code not in (200, 201, 202):
            raise_safe_http_error(create_resp, "Content Studio (Dubbing)")
        try:
            created = create_resp.json()
            data_obj = created.get("data") if isinstance(created.get("data"), dict) else created
            job_id = str(data_obj.get("job_id") or "").strip()
            upload_url = str(data_obj.get("upload_url") or "").strip()
        except Exception as exc:
            raise SarvamInvalidOutputError("Content Studio returned invalid create-job JSON.") from exc
        if not job_id or not upload_url.startswith("https://"):
            raise SarvamInvalidOutputError("Content Studio missing job_id or signed HTTPS upload_url.")

        # 2) Upload source media to signed upload_url
        try:
            up_resp = await client.put(
                upload_url,
                content=source_audio_bytes,
                headers={"Content-Type": content_type},
            )
        except httpx.HTTPError as exc:
            raise SarvamUpstreamError("Failed uploading source narration to Content Studio.") from exc
        if up_resp.status_code not in (200, 201, 204):
            raise SarvamUpstreamError(f"Content Studio media upload failed (HTTP {up_resp.status_code}).")

        # 3) Start job
        start_resp, b2 = await post_with_key_fallback(
            client,
            f"{SARVAM_BASE}/dubbing/jobs/{job_id}/start",
            json_payload={},
        )
        if start_resp.status_code not in (200, 201, 202):
            raise_safe_http_error(start_resp, "Content Studio start")

    return {
        "job_id": job_id,
        "status": "queued",
        "source_language_code": source_language_code,
        "target_language_codes": target_language_codes[:12],
        "export_options": exports,
        "voice_cloning": False,
        "backup_key_used": used_backup or b2,
        "amounts_require_review": True,
    }


async def get_dubbing_job_status(job_id: str) -> Dict[str, Any]:
    """Poll live-status and export-status for a Content Studio dubbing job."""
    clean_id = (job_id or "").strip()
    if not clean_id or len(clean_id) > 80:
        raise ValueError("Invalid job_id.")
    keys = get_api_keys()
    headers = {"api-subscription-key": keys[0]}
    timeout = httpx.Timeout(20.0, connect=8.0)

    async with httpx.AsyncClient(timeout=timeout) as client:
        try:
            live_resp = await client.get(f"{SARVAM_BASE}/dubbing/jobs/{clean_id}/live-status", headers=headers)
        except httpx.HTTPError as exc:
            raise SarvamUpstreamError("Could not poll Content Studio live status.") from exc
        if live_resp.status_code != 200:
            raise_safe_http_error(live_resp, "Content Studio live-status")
        live_data = live_resp.json()
        inner_live = live_data.get("data") if isinstance(live_data.get("data"), dict) else live_data
        status = str(inner_live.get("status") or "unknown").lower()

        exports: List[Dict[str, Any]] = []
        if status in ("completed", "partial_failure"):
            exp_resp = await client.get(
                f"{SARVAM_BASE}/dubbing/jobs/{clean_id}/export-status",
                headers=headers,
            )
            if exp_resp.status_code == 200:
                exp_json = exp_resp.json()
                exp_data = exp_json.get("data") if isinstance(exp_json.get("data"), dict) else exp_json
                raw_exports = exp_data.get("exports") or []
                for e in raw_exports:
                    if isinstance(e, dict):
                        exports.append({
                            "id": e.get("id"),
                            "export_type": e.get("export_type"),
                            "target_language": e.get("target_language"),
                            "status": e.get("status"),
                            "download_url": e.get("download_url"),
                        })

    return {
        "job_id": clean_id,
        "status": status,
        "progress": inner_live.get("progress"),
        "current_step": inner_live.get("current_step"),
        "exports": exports,
        "amounts_require_review": True,
        "note": "Verify spoken financial amounts against the written weekly summary.",
    }


def decode_base64_audio(b64: str) -> bytes:
    return base64.b64decode(b64, validate=True)
