<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/rukpay-wordmark-dark.png" />
  <source media="(prefers-color-scheme: light)" srcset="assets/rukpay-wordmark-light.png" />
  <img alt="RukPay logo" src="assets/rukpay-wordmark-light.png" width="320" />
</picture>

### **Stop paying hidden checkout fees before you tap Pay.**

A real-time Indian checkout review & voice companion built with **Sarvam AI** (`105B`, `Bulbul`, `Saaras`, and `Sarvam Translate / Mayura` counted as one translation product) — separating mandatory charges from pre-selected optional add-ons, computing every rupee deterministically in integer paise, translating breakdowns across **10 Indian languages + English**, and offering a voluntary **2-hour pause** before impulse spending.

[![Sarvam AI](https://img.shields.io/badge/Sarvam_AI-105B_%7C_Bulbul_%7C_Saaras_%7C_Translate-c73a18?style=flat-square)](https://indus.sarvam.ai)
[![Languages](https://img.shields.io/badge/Languages-10_Indian_%2B_EN-047857?style=flat-square)](#supported-languages)
[![Chrome MV3](https://img.shields.io/badge/Extension-Manifest_V3_v0.3.0-11151d?style=flat-square)](#2-install-the-chrome-extension)
[![FastAPI](https://img.shields.io/badge/Backend-FastAPI_%2B_Docker-0284c7?style=flat-square)](#deploy-on-render--docker)
[![Hackathon](https://img.shields.io/badge/Sarvam_Year--End_Hackathon-Resolution_03-b45309?style=flat-square)](https://github.com/indrak31/RukPay)

[**Quick Start**](#quick-start) · [**Architecture**](#architecture) · [**Fixtures & Billing**](#verified-billing-fixtures) · [**Languages**](#supported-languages) · [**Privacy**](#privacy--data-flow) · [**Tests**](#automated-tests)

</div>

> **Live deployment status:** No verified public URL is configured in this repo yet. Run locally with the Quick Start below or deploy with [`render.yaml`](render.yaml).

---

## Preview

| Zero-Install Live Web Demo (`/`) | Chrome Extension — Side Panel |
| :---: | :---: |
| <img src="assets/screenshots/web-demo.png" alt="RukPay Live Web Demo showing simulated Swiggy checkout and X-Ray panel" width="600" /> | <img src="assets/screenshots/sidepanel-holiday-light.png" alt="RukPay Chrome Extension Side Panel" width="235" /> |

<details>
<summary><strong>More views — Mobile checkout and dark extension panel</strong></summary>
<br />
<p align="center">
  <img src="assets/screenshots/mobile-demo.png" alt="Mobile checkout playground" width="250" />
  &nbsp;&nbsp;&nbsp;
  <img src="assets/screenshots/sidepanel-holiday-dark.png" alt="RukPay Side Panel dark theme with snowfall" width="250" />
</p>
<p align="center"><sub>The dark panel shows a simulated checkout with sample data.</sub></p>
</details>

---

## Sarvam AI Product Mapping

| Product | Primary Model | Fallback | Code Location | Visible Output |
| :--- | :--- | :--- | :--- | :--- |
| **Sarvam 105B** | `sarvam-105b` (`reasoning_effort: none`) | None (raises `502` on invalid output) | `backend/sarvam_client.py` (`analyze_checkout_with_105b`, `judge_rebuttal_with_105b`) | Structured risk explanation, factual tags, `ALLOW` / `SUGGESTED PAUSE` verdict (voice & typed) |
| **Bulbul** | `bulbul:v4-flash` | `bulbul:v3` | `backend/sarvam_client.py` (`synthesize_speech_bulbul`) | Validated WAV spoken alert & reply (`fallback_used` reported honestly) |
| **Saaras** | `saaras:v4` (`mode=codemix`) | None | `backend/sarvam_client.py` (`transcribe_speech_saaras`) | Codemix transcript (`NO_SPEECH / RETRY` on silence — never a fake `FREEZE`) |
| **Sarvam Translate / Mayura** *(1 product)* | `sarvam-translate:v1` (`mode: formal`) | `mayura:v1` | `backend/sarvam_client.py` (`translate_with_sarvam`) | Translated fee breakdown with numeric amount verification (`amounts_verified`) |

> **Honest verification note:** Default local tests and CI mock all provider calls so they pass with no API key. Re-verification of live latencies and all 11 locales on v0.3.0 is tracked in [`docs/language-matrix.md`](docs/language-matrix.md).

---

## Verified Billing Fixtures

All bill math lives in [`backend/billing.py`](backend/billing.py) (and mirrored in [`simulator/index.html`](simulator/index.html)) using **integer paise** internally. Removability is never guessed — only explicitly verified `default_selected` optional add-ons are suggested for removal.

| Fixture | Items | Before | Optional Removed | After | Remaining Charges |
| :--- | ---: | ---: | ---: | ---: | ---: |
| **Swiggy** *(simulator)* | ₹505 | ₹686 | ₹75 | ₹611 | ₹106 |
| **Amazon** *(simulator)* | ₹2,499 | ₹3,012 | ₹498 | ₹2,514 | ₹15 |
| **Blinkit** *(simulator)* | ₹185 | ₹294 | ₹30 | ₹264 | ₹79 |
| **Zomato** *(simulator)* | ₹349 | ₹418 | ₹30 | ₹388 | ₹39 |
| **Flipkart** *(simulator)* | ₹1,499 | ₹1,717 | ₹199 | ₹1,518 | ₹19 |
| **Zepto** *(simulator)* | ₹159 | ₹196 | ₹25 | ₹171 | ₹12 |
| **Myntra** *(simulator)* | ₹699 | ₹768 | ₹49 | ₹719 | ₹20 |
| **Swiggy** *(separate launch smoke fixture in `test_sarvam.py`)* | ₹465 | ₹646 | ₹75 | ₹571 | ₹106 |

**Budget Pause** (local-only spending limit check):
- On the Swiggy ₹686 cart: a **₹620** limit becomes **₹9 under** after removing ₹75 optional add-ons (₹611).
- A **₹600** limit leaves **₹11 over** (₹611), prompting an optional voluntary 2-hour pause.

---

## Architecture

```mermaid
flowchart LR
    subgraph Client["User Surfaces (Vanilla JS)"]
        DEMO["Live Web Demo (/)"]
        EXT["Chrome Extension (MV3 v0.3.0)"]
    end

    subgraph API["FastAPI Backend (backend/main.py)"]
        BD["billing.py (integer paise)"]
        INT["POST /api/intercept"]
        BDP["POST /api/breakdown"]
        TR["POST /api/translate"]
        REB["POST /api/rebuttal & /api/rebuttal/text"]
        TTS["POST /api/tts"]
    end

    subgraph Sarvam["Sarvam AI Cloud (Server-Side Key)"]
        M105["Sarvam 105B"]
        MBUL["Bulbul v4 Flash / v3"]
        MSAR["Saaras v4"]
        MTRA["Sarvam Translate / Mayura"]
    end

    DEMO & EXT --> BDP & INT & TR & REB
    DEMO --> TTS
    INT & REB & BDP --> BD
    INT --> M105 --> MBUL
    TR --> MTRA
    REB --> MSAR --> M105 --> MBUL
    TTS --> MBUL
```

---

## Supported Languages

All 11 locales configured in `LANGUAGE_CONFIG`: `hi-IN`, `ta-IN`, `mr-IN`, `bn-IN`, `te-IN`, `gu-IN`, `kn-IN`, `ml-IN`, `pa-IN`, `od-IN`, `en-IN`.  
See [`docs/language-matrix.md`](docs/language-matrix.md) for mocked vs live verification vs native human review status.

---

## Quick Start

### 1. Boot the Backend + Live Web Demo

**macOS / Linux:**
```bash
git clone https://github.com/indrak31/RukPay.git
cd RukPay
python3 -m venv backend/.venv
backend/.venv/bin/pip install -r backend/requirements.txt
cp backend/.env.example backend/.env   # add SARVAM_API_KEY from indus.sarvam.ai
cd backend && .venv/bin/python main.py
```

**Windows (PowerShell):**
```powershell
git clone https://github.com/indrak31/RukPay.git
cd RukPay\backend
python -m venv .venv
.\.venv\Scripts\pip install -r requirements.txt
copy .env.example .env               # add SARVAM_API_KEY from indus.sarvam.ai
.\.venv\Scripts\python main.py
```

Open **`http://localhost:8000/`**. Even without an API key, `/`, `/health`, `/api/breakdown`, bill math, removal previews, Budget Pause, and voluntary 2h pauses work locally (`GET /ready` returns `503` until `SARVAM_API_KEY` is configured).

Pick a store logo to switch demo carts. Change quantities or tick an add-on to update the Bill X-Ray chart. **Review add-ons** shows the proposed changes before you confirm. Prices and fees are examples. Merchant icons are cached locally in `extension/stores/` from the stores’ favicons via Google’s favicon service.

### 2. Install the Chrome Extension

*Optional — for inspecting simulated checkouts and read-only fee extraction on supported storefronts:*
1. Open `chrome://extensions` and enable **Developer mode**.
2. Click **Load unpacked** and select `RukPay/extension/`.
3. Open the **RukPay** side panel (**Shield · Activity · Settings**).
4. Set **Backend API URL** in **Settings** if using a hosted backend.

---

## Environment Variables

See [`backend/.env.example`](backend/.env.example):
- `SARVAM_API_KEY` — required for live AI calls (`GET /ready` returns `503` when missing/placeholder)
- `SARVAM_API_KEY_FALLBACK` — optional backup key retried on HTTP `402`/`429`
- `RUKPAY_ALLOWED_ORIGINS` — comma-separated CORS allowlist (defaults to local dev origins + `chrome-extension://*` regex)
- `RUKPAY_MAX_AUDIO_BYTES` — audio upload cap (default `8388608` bytes / 8 MB)
- `RUKPAY_RATE_LIMIT_PER_MIN` — per-IP rate limit on AI endpoints (default `60`)
- `RUKPAY_MAX_CONCURRENT_AI` — concurrency cap on AI calls (default `6`)
- Model overrides: `SARVAM_CHAT_MODEL`, `SARVAM_REASONING_EFFORT`, `SARVAM_TTS_MODEL`, `SARVAM_TTS_FALLBACK_MODEL`, `SARVAM_STT_MODEL`, `SARVAM_TRANSLATE_MODEL`, `SARVAM_TRANSLATE_FALLBACK_MODEL`

---

## Privacy & Data Flow

- **API keys stay server-side only** — never bundled into the extension or web demo.
- **What leaves your device:** When you trigger an AI action (Audit, Translate, Voice Defense, or Typed Defense), RukPay sends the structured cart summary (merchant, items, charges, selected language, local hour) — and, only when you record or type a defense, that audio or text — to the configured FastAPI server and **Sarvam AI**.
- **What is stripped / never stored:** Full checkout URLs and query strings are not forwarded to Sarvam AI. RukPay stores no database and does not persist base64 audio blobs in `chrome.storage.local`.
- **What stays local:** Ledger history, verified reductions, unverified estimates, Budget Pause limit, and voluntary 2-hour pauses live strictly in `chrome.storage.local` (extension) or `localStorage` (demo).

---

## Automated Tests

No API key or credits required for default tests:

```bash
# Python billing math, fixtures, validators & mocked FastAPI API tests
backend/.venv/bin/python -m unittest discover -s tests -v

# Verify opt-in live smoke fixture locally (no API call)
backend/.venv/bin/python backend/test_sarvam.py

# JS paise ledger, deduplication, v1->v2 migration & fake-clock pause expiry
node --test tests/test_ledger.mjs

# Opt-in live Sarvam smoke test (spends API credits; requires SARVAM_API_KEY)
RUN_LIVE_SARVAM_TESTS=1 backend/.venv/bin/python backend/test_sarvam.py
```

---

## 60-Second Demo Sequence

See [`docs/demo.md`](docs/demo.md) for the full timed recording script and evidence checklist.

---

## Limitations & Support Status

- **Simulator vs live merchants:** Automated removal with settled-total verification is tested on the simulator's explicit `data-rukpay-*` checkout DOM. On unverified live merchant sites (Swiggy, Zomato, Amazon.in, Flipkart, Blinkit, Zepto, Myntra), ambiguous DOM rows are treated as **read-only** so RukPay never clicks unrelated checkboxes, payment choices, or submit buttons.
- **Voluntary pauses:** A 2-hour pause is strictly a local reminder — it does not block merchants and is never counted as savings.
- **Local-only fallback:** When Sarvam AI is unconfigured or unreachable, local bill math, removal previews, Budget Pause, and voluntary pauses continue working; AI controls clearly show `unavailable` / `Local mode`.

---

## Deploy on Render / Docker

```bash
docker build -f backend/Dockerfile -t rukpay .
docker run -p 8000:8000 -e SARVAM_API_KEY=your_key rukpay
```

[`.dockerignore`](.dockerignore) excludes `.env` files, virtualenvs, caches, git metadata, tests, and docs from images. [`render.yaml`](render.yaml) configures Docker deployment from repo root with `/health` health check.

---

<div align="center">
  <sub>Built for the <strong>Sarvam AI Year-End Hackathon</strong> (Dec 25–30, 2026) · Track: <strong>Resolution 03 — Save More Money</strong></sub>
</div>
