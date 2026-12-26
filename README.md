# RukPay · Pause before you pay.

[![Sarvam AI Year-End Hackathon 2026](https://img.shields.io/badge/Hackathon-Sarvam%20AI%202026-FF4D2D)](https://www.sarvam.ai/year-end-hackathon)
[![Live Demo](https://img.shields.io/badge/Live%20Demo-rukpay.onrender.com-0EA5E9)](https://rukpay.onrender.com)
[![Demo Video](https://img.shields.io/badge/Demo%20Video-1m%2028s%20Narrated-E35632)](assets/rukpay-demo.mp4)
[![Track](https://img.shields.io/badge/Track-Save%20More%20Money-10B981)](#)
[![Manifest V3](https://img.shields.io/badge/Chrome-Manifest%20V3-0C0D12)](#quick-start)

> **Live Web App & API:** **https://rukpay.onrender.com** *(Interactive demo at `/` · Health at `/health` · All 11/11 Sarvam products configured on Render)*
>
> **RukPay v0.5.0** — A floating AI checkout agent, streaming Hinglish/Indic voice assistant, and Chrome side panel companion for Indian shoppers integrating all **11 Sarvam AI products** (all 11 configured live; 6 live-verified/auth-verified, 5 implemented & mock-tested) on top of a deterministic **integer-paise** billing engine.

![RukPay homepage in dark mode](assets/screenshots/home-dark.png)

[Light homepage](assets/screenshots/home-light.png) · [Light side panel](assets/screenshots/panel-light.png) · [Dark side panel](assets/screenshots/panel-dark.png)

---

## Demo Video (1m 27s · Narrated with Sarvam Bulbul v4-flash)

[![Watch RukPay live Swiggy demo](assets/rukpay-demo-preview.gif)](assets/rukpay-demo.mp4)

**[▶ Watch / Download Full 1080p Pro Master (`assets/rukpay-demo.mp4`)](assets/rukpay-demo.mp4)** *(6.76 MB — Screen-Studio framing, cinema close-ups, synced captions, stereo synth bed + UI SFX, privacy-blurred address, narrated with Sarvam `bulbul:v4-flash`)*

- **`0:00`** — Branded intro
- **`0:08`** — Live Swiggy checkout detection (zero uploads)
- **`0:17`** — One-click floating AI audit (`Audited in 2.5s` via `Sarvam 105B`)
- **`0:29`** — Live two-way Hinglish voice (`Saaras 1.0s · 105B 0.9s · Bulbul 2.0s · Total 3.9s`)
- **`0:49`** — Chrome side panel: **Shield** (Bill X-Ray, Budget, Document AI, Translate)
- **`1:00`** — **Plan** tab (`Dictate` voice shopping list)
- **`1:06`** — **Voice** tab (hands-free mode & **Confess Mode**)
- **`1:16`** — **Insights** tab (local analytics, `Cowork` plan & `Content Studio` recap) → **`1:22`** outro

---

## Problem & Solution

Indian food-delivery, quick-commerce, and e-commerce checkouts frequently layer platform fees, surge charges, handling fees, packaging charges, taxes, and pre-selected optional add-ons onto the final payable total.

**RukPay** never replaces your shopping site. It lives inside Chrome's side panel and follows your journey:
1. Detects the active store (`Swiggy`, `Blinkit`, `Zepto`, `Zomato`, `Amazon India`, `Flipkart`, `Myntra`) or product browsing page.
2. Reads the visible cart & checkout DOM locally — excluding sponsored items, recommendations, saved-for-later sections, hidden nodes, struck-out prices, and unchecked add-ons.
3. Runs **Bill X-Ray** in exact **integer paise**, tracks **What changed?**, highlights exact fee rows with **Show in store**, and checks your persisted **Smart Budget**.
4. Explains, translates (number-locked), speaks, or answers questions via **Sarvam AI** — only when you explicitly ask — through a **floating checkout AI agent** (Shadow-DOM isolated), streaming **Voice Studio** (`Saaras v4 → 105B → Bulbul v4-flash` via MV3 offscreen audio), and a 5-stage **Sarvam Toolkit** drawer.
5. Lets you **Scan Any Bill** (screenshots/PDFs with `.zip` & split-line OCR support), **Defend Your Cart** by voice or text (including Indic/Hinglish voice actions), set voluntary cooldown pauses (`15m`–`24h`), generate a minimal weekly savings plan via deployed **Sarvam Cowork**, and track local **Insights**.

---

## Sarvam AI Integrations (All 11 Products)

| # | Product | Model / API | Module | Feature | Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | **Sarvam 105B** | `sarvam-105b` (`/v2/chat/completions`) | `backend/sarvam_client.py` | Bill explanation, Voice Studio replies, Ask RukPay | `LIVE-VERIFIED` |
| 2 | **Saaras** | `saaras:v4` (`/speech-to-text`, `codemix`) | `backend/sarvam_client.py` | Streaming Voice Studio STT & Indic/Hinglish commands | `LIVE-VERIFIED` |
| 3 | **Bulbul** | `bulbul:v4-flash` / `v3` (`/text-to-speech`) | `backend/sarvam_client.py` | Spoken alerts & offscreen extension audio replies | `LIVE-VERIFIED` |
| 4 | **Mayura / Translate** *(1 product)* | `sarvam-translate:v1` / `mayura:v1` (`/translate`) | `backend/sarvam_client.py` | Number-locked translation (10 Indian languages) | `MOCK-TESTED` |
| 5 | **Document AI** | `sarvam-vision` (`/doc-ai/v1/job/parse`) | `backend/sarvam_client.py` | **Scan Any Bill** (`.zip` archive + split-line OCR) | `LIVE-VERIFIED` |
| 6 | **Sarvam Prism** | `sarvam-prism` (`/v2/systemone`) | `backend/services/sarvam_prism.py` | **Decision Engine** (`choice`/`noul`/`score`) | `MOCK-TESTED` |
| 7 | **Token Factory** | `gemma4` (`/v2/chat/completions` vision) | `backend/services/token_factory.py` | **Second Opinion** bill verification & diff | `MOCK-TESTED` |
| 8 | **Dictate** | `POST /v2/dictate` | `backend/services/dictate.py` | **Plan → Voice Shopping List** (`or-IN` for Odia) | `MOCK-TESTED` |
| 9 | **Voice Agents (Samvaad)** | `apps.sarvam.ai` + HTTPS tools | `backend/services/voice_agents.py` | **Voice → Samvaad** (5 read-only tools) | `AUTH-VERIFIED` |
| 10 | **Content Studio** | `/dubbing/jobs` (`src_lang` / `target_langs`) | `backend/services/content_studio.py` | **Insights → Weekly Recap** (preview + opt-in) | `MOCK-TESTED` |
| 11 | **Cowork (Managed Agents)** | `/v1/conversations` → `/v1/responses` SSE | `backend/services/cowork.py` | **Insights → Minimal weekly plan card** (`v1` live agent) | `LIVE-VERIFIED` |

> Fallback models are **never** counted as separate products. All 11 products report `configured: true` live at [`https://rukpay.onrender.com/api/capabilities`](https://rukpay.onrender.com/api/capabilities). See [`docs/sarvam-integrations.md`](docs/sarvam-integrations.md).

---

## Supported Merchants (Synthetic Verification)

| Merchant | Domains | Adapter | Live Checkout |
| :--- | :--- | :--- | :--- |
| Swiggy | `swiggy.com` | `extension/adapters/swiggy.js` | Unverified (synthetic pass) |
| Blinkit | `blinkit.com` | `extension/adapters/blinkit.js` | Unverified (synthetic pass) |
| Zepto | `zeptonow.com`, `zepto.com` | `extension/adapters/zepto.js` | Unverified (synthetic pass) |
| Zomato | `zomato.com` | `extension/adapters/zomato.js` | Unverified (synthetic pass) |
| Amazon India | `amazon.in` | `extension/adapters/amazon.js` | Unverified (synthetic pass) |
| Flipkart | `flipkart.com` | `extension/adapters/flipkart.js` | Unverified (synthetic pass) |
| Myntra | `myntra.com` | `extension/adapters/myntra.js` | Unverified (synthetic pass) |

See [`docs/merchant-support.md`](docs/merchant-support.md) for details and exclusions.

## Supported Languages (11 Locales)

`hi-IN` (Hindi / Hinglish), `mr-IN` (Marathi), `ta-IN` (Tamil), `te-IN` (Telugu), `bn-IN` (Bengali), `gu-IN` (Gujarati), `kn-IN` (Kannada), `ml-IN` (Malayalam), `pa-IN` (Punjabi), `od-IN` (Odia), `en-IN` (English — India).

See [`docs/language-matrix.md`](docs/language-matrix.md) for mocked vs live vs human-review status.

---

## Quick Start

### 1. Load the Chrome Extension (Unpacked MV3)
1. Open `chrome://extensions` in desktop Chrome and enable **Developer mode**.
2. Click **Load unpacked** and select the `extension/` folder.
3. Pin **RukPay** and open a supported store tab. Local cart reading, Smart Budget, *What changed?*, cooldown pauses, and Insights work even without a backend.

### 2. Run the Backend & Interactive Web Demo
```bash
python3 -m venv backend/.venv
source backend/.venv/bin/activate
python -m pip install -r backend/requirements.txt
cp backend/.env.example backend/.env   # Add your SARVAM_API_KEY (never commit .env!)
python -m uvicorn main:app --app-dir backend --host 127.0.0.1 --port 8000
```
- Point **Settings → Backend API URL** in the Chrome extension to `https://rukpay.onrender.com` (no local server required), or run locally below.
- Live public demo: `https://rukpay.onrender.com/`
- Health / Readiness / Capabilities: `/health`, `/ready`, `/api/capabilities`

---

## Testing Commands

```bash
# Unit & mocked API tests (zero API spend)
backend/.venv/bin/python -m unittest discover -s tests -v
backend/.venv/bin/python backend/test_sarvam.py
node --test tests/test_ledger.mjs tests/test_services.mjs

# Opt-in live Sarvam tests (consumes API credits)
RUN_LIVE_SARVAM_TESTS=1 backend/.venv/bin/python backend/test_sarvam.py
RUN_LIVE_SARVAM_TESTS=1 backend/.venv/bin/python backend/test_sarvam.py --languages

# Playwright branding, smoke & real MV3 extension tests (with server running & blank keys)
node tests/branding.cjs
node tests/browser-smoke.cjs
node tests/extension-integration.cjs
```

---

## Documentation

- [`docs/architecture.md`](docs/architecture.md) — System diagram, 7-state machine & module map
- [`docs/sarvam-integrations.md`](docs/sarvam-integrations.md) — Honest Sarvam product mapping & guards
- [`docs/merchant-support.md`](docs/merchant-support.md) — Merchant verification matrix & exclusions
- [`docs/language-matrix.md`](docs/language-matrix.md) — 11-locale verification matrix
- [`docs/privacy.md`](docs/privacy.md) — Privacy & security guarantees
- [`docs/deployment.md`](docs/deployment.md) — Docker & Render deployment guide
- [`docs/testing-report.md`](docs/testing-report.md) — Exact test outputs & scope
- [`docs/demo-script.md`](docs/demo-script.md) — 60–90 second hackathon demo script
- [`docs/hackathon-readiness.md`](docs/hackathon-readiness.md) — Hackathon scoring checklist

## Privacy & Limitations
- Never collects card numbers, CVV, UPI PIN, OTP, passwords, cookies, addresses, or full page HTML.
- Product names remain local; checkout URLs are stripped before any API request.
- Translate, Prism, Token Factory, Dictate, and Content Studio are configured live on Render and unit/mock-tested; live per-feature verification across all 11 locales is ongoing.
- Not yet listed on the Chrome Web Store (available unpacked + live web app at `https://rukpay.onrender.com`).
