# Deployment Guide

RukPay ships a single Docker container (`backend/Dockerfile`) that serves both the FastAPI backend (`/api/*`, `/health`, `/ready`) and the public product landing page + interactive Demo Mode (`/` and `/#demo`).

## Files Checked
- `backend/Dockerfile` — builds from repo root (`.`) so `simulator/`, `assets/`, `extension/branding/`, `extension/fonts/`, and `extension/stores/` are served by FastAPI.
- `render.yaml` — configured for Render free web service using `backend/Dockerfile` and `/health` health check.
- `backend/requirements.txt` — pinned minimum versions (`fastapi`, `uvicorn[standard]`, `httpx`, `python-dotenv`, `python-multipart`, `pydantic`).
- `backend/.env.example` — blank credential template.

## Environment Variables (Server-Side Only)

| Variable | Required | Default | Purpose |
| :--- | :---: | :--- | :--- |
| `SARVAM_API_KEY` | Yes (for AI) | — | Sarvam Indus API subscription key |
| `SARVAM_API_KEY_FALLBACK` | No | — | Optional backup key used on HTTP `402/429` |
| `RUKPAY_ALLOWED_ORIGINS` | Recommended | localhost origins | Comma-separated CORS origins (e.g. your Render URL) |
| `SARVAM_CHAT_MODEL` | No | `sarvam-105b` | Chat completion model |
| `SARVAM_REASONING_EFFORT` | No | `none` | Reasoning mode for `sarvam-105b` |
| `SARVAM_TTS_MODEL` | No | `bulbul:v4-flash` | Primary TTS model |
| `SARVAM_TTS_FALLBACK_MODEL` | No | `bulbul:v3` | Fallback TTS model |
| `SARVAM_STT_MODEL` | No | `saaras:v4` | Speech-to-text model |
| `SARVAM_TRANSLATE_MODEL` | No | `sarvam-translate:v1` | Primary translation model |
| `SARVAM_TRANSLATE_FALLBACK_MODEL` | No | `mayura:v1` | Fallback translation model |
| `SAMVAAD_API_KEY` / `ORG_ID` / `WORKSPACE_ID` / `APP_ID` | No | — | Optional Sarvam Voice Agents (Samvaad) credentials |
| `RUKPAY_MAX_AUDIO_BYTES` | No | `8388608` | Max audio upload size (8 MB) |
| `RUKPAY_MAX_DOCUMENT_BYTES` | No | `10485760` | Max Document AI upload size (10 MB) |
| `PORT` | No | `8000` | HTTP port bound by Uvicorn |

## Health & Readiness Checks
- `GET /health` — always `200 OK` when process is up; returns honest boolean flags (`ready`, `capabilities`, `version`).
- `GET /ready` — returns `200 OK` when `SARVAM_API_KEY` is configured, `503 Service Unavailable` otherwise.
- `GET /api/capabilities` — product-level readiness matrix with no secrets.

## Render Deployment Steps (Manual — Requires Your Approval)
1. Push your branch to GitHub (`indrak31/RukPay`).
2. In Render, connect the repository and apply `render.yaml` (or create a Web Service pointing to `backend/Dockerfile` with Docker context `.`).
3. Add `SARVAM_API_KEY` (and `RUKPAY_ALLOWED_ORIGINS=https://<your-service>.onrender.com`) in Render Environment Variables.
4. Once live, open the Chrome extension → **Settings** → **Backend API URL** → enter `https://<your-service>.onrender.com` → click **Save & test** (Chrome will ask for host permission for that origin).
5. Note: Free Render instances cold-start after inactivity. Extension health checks use a 4.5s timeout and fall back gracefully to local mode until awake.

## Local Docker Verification
```bash
docker build -f backend/Dockerfile -t rukpay:local .
docker run --rm -p 8000:8000 --env-file backend/.env rukpay:local
```
