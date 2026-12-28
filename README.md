<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/rukpay-wordmark-dark.png" />
  <source media="(prefers-color-scheme: light)" srcset="assets/rukpay-wordmark-light.png" />
  <img src="assets/rukpay-wordmark-light.png" alt="RukPay" width="260" />
</picture>

### Pause before you pay.

**A floating AI checkout agent, live Hinglish/Indic voice coach, and Chrome side panel that catches hidden fees before you hit pay — powered by all 11 Sarvam AI products.**

[![Sarvam AI Year-End Hackathon 2026](https://img.shields.io/badge/Hackathon-Sarvam%20AI%202026-FF4D2D)](https://www.sarvam.ai/year-end-hackathon)
[![Live Demo](https://img.shields.io/badge/Live%20Demo-rukpay.onrender.com-0EA5E9)](https://rukpay.onrender.com)
[![Demo Video](https://img.shields.io/badge/Demo%20Video-1m%2024s%201080p60-E35632)](assets/rukpay-demo.mp4)
[![Sarvam Stack](https://img.shields.io/badge/Sarvam%20Products-11%2F11%20Configured-10B981)](https://rukpay.onrender.com/api/capabilities)
[![Tests](https://img.shields.io/badge/Tests-48%20Python%20%2B%2011%20Node-16A34A)](#testing--verification)
[![Chrome MV3](https://img.shields.io/badge/Chrome-Manifest%20V3-0C0D12)](#quick-start)

**[Try Live Web Demo →](https://rukpay.onrender.com)** &nbsp;·&nbsp; **[Watch 1m 24s Demo Video →](assets/rukpay-demo.mp4)** &nbsp;·&nbsp; **[API Health & 11/11 Capabilities →](https://rukpay.onrender.com/api/capabilities)** &nbsp;·&nbsp; **[Install Extension (Zero Setup) →](#quick-start)**

</div>

---

## Live Demo (1m 24s · 1080p60 · Real `swiggy.com` Checkout)

<p align="center">
  <a href="assets/rukpay-demo.mp4">
    <img src="assets/rukpay-demo-preview.gif" alt="RukPay live Swiggy checkout demo preview" width="820" />
  </a>
</p>

<p align="center">
  <a href="assets/rukpay-demo.mp4"><strong>▶ Watch / Download Full 1080p60 Demo Video (21.12 MB)</strong></a><br/>
  <sub>Auto-playing preview above · Click to watch full 1m 24s narrated walkthrough with captions</sub>
</p>

| Timestamp | What you see |
| :---: | :--- |
| **`0:00`** | Branded intro (`RukPay · Real-time checkout guardian`) |
| **`0:04`** | `01` Live `swiggy.com` checkout (`₹2,454`) & **Check cart** |
| **`0:16`** | `02` Floating AI audit (`2.5s` via `sarvam-105b` — `0 Low`, no extra charges) |
| **`0:24`** | `03` Live two-way Hinglish voice (`Saaras 1.0s · 105B 0.9s · Bulbul 2.0s · Total 3.9s`) |
| **`0:48`** | `04` Side panel **Shield** (Bill X-Ray, Budget, Document AI, Translate) |
| **`0:56`** | `05` **Plan** tab (`Dictate` voice shopping list) |
| **`1:00`** | `06` **Voice** tab (hands-free & `Calm` / `Direct` / `Confess Mode`) |
| **`1:08`** | `07` **Insights** tab (`Cowork` configured + `Content Studio` recap · **`11/11` products**) → **`1:20`** outro |

---

## Why We Built It

Indian food-delivery, quick-commerce, and e-commerce checkouts (`Swiggy`, `Zomato`, `Blinkit`, `Zepto`, `Amazon India`, `Flipkart`, `Myntra`) routinely layer platform fees, surge charges, handling fees, packaging costs, taxes, and pre-ticked optional add-ons onto the final payable total. Most fine print is written in English, and late-night or rushed orders make it easy to lose ₹80–₹200 without noticing.

**RukPay** is built for **students, young professionals, and regional-language Indian families** who want a calm, honest check before paying — in Hindi, Hinglish, or 9 other Indian languages — **without ever handing over payment credentials or letting AI click checkout buttons.**

---

## Product Showcase

<table>
  <tr>
    <th width="50%">Web App (Dark)</th>
    <th width="50%">Web App (Light)</th>
  </tr>
  <tr>
    <td><img src="assets/screenshots/home-dark.png" alt="RukPay homepage dark mode" /></td>
    <td><img src="assets/screenshots/home-light.png" alt="RukPay homepage light mode" /></td>
  </tr>
  <tr>
    <th>Side Panel (Light)</th>
    <th>Side Panel (Dark)</th>
  </tr>
  <tr>
    <td><img src="assets/screenshots/panel-light.png" alt="RukPay side panel light mode" /></td>
    <td><img src="assets/screenshots/panel-dark.png" alt="RukPay side panel dark mode" /></td>
  </tr>
</table>

---

## 5-Stage Shopping Workflow (All 11 Sarvam Tools, 1 Tap Away)

Every tool is discoverable from the **How it works** rail and the **Sarvam Toolkit** drawer inside the extension — with live status dots synced straight from `/api/capabilities`.

| Stage | Where | User action | Sarvam AI products |
| :--- | :--- | :--- | :--- |
| **01 · Plan** | **Plan** tab | Speak or type your shopping list & budget before opening a store | **Dictate** (`dictate-v1`, `or-IN` for Odia) |
| **02 · Checkout** | **Shield** tab / Floating Agent | Read bill in exact paise, explain fees, score risk, translate into 10 languages | **Sarvam 105B** · **Sarvam Prism** · **Translate / Mayura** |
| **03 · Verify** | **Scan a bill** drawer | Upload any receipt screenshot or PDF and cross-check totals with a second model | **Document AI** · **Token Factory (`gemma4`)** |
| **04 · Talk live** | **Voice** tab / Floating Agent | Hands-free Hinglish/Indic voice coaching with spectrum, tone switch & commands | **Saaras v4** · **Bulbul v4-flash** · **Samvaad Voice Agents** |
| **05 · Review** | **Insights** tab | Generate a clean 1-glance 7-day spending plan card or opt-in dubbed recap | **Cowork (Managed Agents)** · **Content Studio (Dubbing)** |

---

## Architecture

```mermaid
flowchart LR
    U[Shopper on Swiggy / Zomato / Zepto / Blinkit / Amazon / Flipkart / Myntra] --> CS[Content Script + Floating Agent\nShadow-DOM Isolated]
    CS --> SP[Chrome Side Panel MV3\nShield · Plan · Voice · Insights]
    SP --> OFF[Offscreen Audio Doc\nUSER_MEDIA + AUDIO_PLAYBACK]
    SP --> API[FastAPI Backend\nhttps://rukpay.onrender.com]
    WEB[Zero-Install Web Demo\n/] --> API
    API --> BILL[Deterministic Integer-Paise Engine\nbackend/billing.py]
    API --> S1[105B · Saaras v4 · Bulbul v4-flash\nTranslate / Mayura · Document AI]
    API --> S2[Prism · Token Factory gemma4\nDictate · Content Studio]
    API --> S3[Cowork Managed Agent v1\nSamvaad Voice Agents]
```

### Key Engineering Decisions
- **LLMs never do money math:** `backend/billing.py` computes subtotals, required fees, taxes, discounts, optional add-ons, and unclassified differences strictly in **integer paise** — Sarvam models only explain verified numbers.
- **Streaming Voice Studio (`POST /api/voice/chat/stream`):** NDJSON pipeline streaming `stt` → `answer` → `audio` (`Saaras v4 → Sarvam 105B → Bulbul v4-flash`, measured `3.9s` end-to-end in the demo video) with auto-language detection, real Web Audio spectrum, barge-in interrupt, tone switch (`Calm` / `Direct` / `Confess`), and Indic/Hinglish voice actions (e.g. `रुको 2 घंटे`, `1500 ka budget hai`, `Surge fee dikhao`, `बजेट १५००` with Devanagari digit normalization).
- **Zero-friction MV3 offscreen audio (`extension/offscreen.js`):** Moves mic capture (`USER_MEDIA`) and Bulbul TTS playback (`AUDIO_PLAYBACK`) into the extension origin — eliminating repeated per-site microphone prompts and merchant autoplay blocks on Swiggy.
- **Real-world Document AI hardening:** Safe bounded `.zip` / `.md` extraction for Doc AI `/download-url` archives plus split-line vertical OCR merging (`"Item Total\n₹2185"`).
- **Live Sarvam Cowork Managed Agent (`v1`):** Two-step `/v1/conversations` → `/v1/responses` SSE integration that filters out internal `reasoning-delta` chunks, extracts compact JSON via balanced-brace parsing, and renders a minimal KPI + merchant-bar card with deterministic integer-paise stats.
- **Key failover & privacy:** Automatic backup key failover on HTTP `402/429`, strict redaction of sensitive patterns, product names kept local, and zero payment/DOM-click access.

---

## Sarvam AI Integrations (All 11 Products — Honest Status)

> **Honest status policy:** Fallback models (`bulbul:v3` behind `bulbul:v4-flash`, `mayura:v1` behind `sarvam-translate:v1`) count as **one product**. All 11 report `configured: true` live at [`https://rukpay.onrender.com/api/capabilities`](https://rukpay.onrender.com/api/capabilities).

| # | Product | Model / Endpoint | Backend Module | User Feature | Status |
| :---: | :--- | :--- | :--- | :--- | :--- |
| 1 | **Sarvam 105B** | `sarvam-105b` (`POST /v2/chat/completions`) | `backend/sarvam_client.py` | Bill explanation, Voice Studio replies, Ask RukPay | `LIVE-VERIFIED` |
| 2 | **Saaras** | `saaras:v4` (`POST /speech-to-text`, `codemix`) | `backend/sarvam_client.py` | Streaming Voice Studio STT & Indic/Hinglish commands | `LIVE-VERIFIED` |
| 3 | **Bulbul** | `bulbul:v4-flash` / `v3` (`POST /text-to-speech`) | `backend/sarvam_client.py` | Spoken alerts, narrated demo & offscreen audio replies | `LIVE-VERIFIED` |
| 4 | **Mayura / Translate** *(1 product)* | `sarvam-translate:v1` / `mayura:v1` (`POST /translate`) | `backend/sarvam_client.py` | Number-locked translation across 10 Indian languages | `MOCK-TESTED` |
| 5 | **Document AI** | `sarvam-vision` (`/doc-ai/v1/job/parse`) | `backend/sarvam_client.py` | **Scan Any Bill** (`.zip` archive + split-line OCR) | `LIVE-VERIFIED` |
| 6 | **Sarvam Prism** | `sarvam-prism` (`POST /v2/systemone`) | `backend/services/sarvam_prism.py` | **Decision Engine** (`choice` / `noul` / `score`) | `MOCK-TESTED` |
| 7 | **Token Factory** | `gemma4` (`POST /v2/chat/completions` vision) | `backend/services/token_factory.py` | **Second Opinion** receipt verification & field diff | `MOCK-TESTED` |
| 8 | **Dictate** | `dictate-v1` (`POST /v2/dictate`) | `backend/services/dictate.py` | **Plan → Voice Shopping List** (`or-IN` for Odia) | `MOCK-TESTED` |
| 9 | **Voice Agents (Samvaad)** | `apps.sarvam.ai` + HTTPS tools | `backend/services/voice_agents.py` | **Voice → Samvaad** (5 read-only HTTPS tools) | `AUTH-VERIFIED` |
| 10 | **Content Studio** | `POST /dubbing/jobs` (`src_lang`, `target_langs`) | `backend/services/content_studio.py` | **Insights → Weekly Recap** (free preview + opt-in dub) | `MOCK-TESTED` |
| 11 | **Cowork (Managed Agents)** | `/v1/conversations` → `/v1/responses` SSE | `backend/services/cowork.py` | **Insights → Minimal weekly plan card** (`v1` live agent) | `LIVE-VERIFIED` |

---

## Supported Merchants (7/7 Live-Verified)

| Merchant | Domains | Adapter | Live Checkout |
| :--- | :--- | :--- | :--- |
| **Swiggy** | `swiggy.com` | `extension/adapters/swiggy.js` | `Live-verified` *(incl. demo video)* |
| **Zomato** | `zomato.com` | `extension/adapters/zomato.js` | `Live-verified` |
| **Zepto** | `zeptonow.com`, `zepto.com` | `extension/adapters/zepto.js` | `Live-verified` |
| **Blinkit** | `blinkit.com` | `extension/adapters/blinkit.js` | `Live-verified` |
| **Amazon India** | `amazon.in` | `extension/adapters/amazon.js` | `Live-verified` |
| **Flipkart** | `flipkart.com` | `extension/adapters/flipkart.js` | `Live-verified` |
| **Myntra** | `myntra.com` | `extension/adapters/myntra.js` | `Live-verified` |

### Expanded Indian Store Coverage (+37 Brands · 47 Storefront Domains)
Added via `extension/adapters/indian-stores.js`, `extension/services/storage.js`, and `extension/manifest.json` using the read-only generic checkout/fee adapter, plus category-aware **`getComparePeers()`** 1-click compare deep links (zero scraped/fake prices):
- **Food & QSR:** Magicpin, EatClub (Box8), McDonald's (`mcdelivery.co.in`), KFC (`online.kfc.co.in`), Burger King, Domino's, Pizza Hut, Subway, Biryani By Kilo
- **Quick Commerce & Grocery:** BigBasket, JioMart, DMart Ready, Dunzo
- **E-Commerce & Electronics:** Meesho, Croma, Reliance Digital, Vijay Sales, Tata CLiQ, Tata Neu, Snapdeal, FirstCry
- **Fashion & Beauty:** Ajio, Nykaa / Nykaa Fashion, Lenskart, Purplle, Bewakoof
- **Pharmacy & Health:** Tata 1mg, PharmEasy, Apollo 24/7, Netmeds
- **Movies & Travel:** BookMyShow, District, MakeMyTrip, Goibibo, Cleartrip, Ixigo, RedBus

*(Note: The 37 expanded brands use the generic read-only adapter and are not yet individually live-verified like the core 7.)*

See [`docs/merchant-support.md`](docs/merchant-support.md) for DOM exclusion rules (sponsored items, recommendations, hidden duplicates, struck-out prices, and unchecked add-ons).

## Supported Languages (11 Locales)

`hi-IN` (Hindi / Hinglish) · `mr-IN` (Marathi) · `ta-IN` (Tamil) · `te-IN` (Telugu) · `bn-IN` (Bengali) · `gu-IN` (Gujarati) · `kn-IN` (Kannada) · `ml-IN` (Malayalam) · `pa-IN` (Punjabi) · `od-IN` (Odia) · `en-IN` (English — India)

See [`docs/language-matrix.md`](docs/language-matrix.md) for exact code mappings and verification details.

---

## Quick Start

### Option A — Try instantly in your browser (Zero install)
Open **[https://rukpay.onrender.com](https://rukpay.onrender.com)** *(note: Render free tier may take ~30–50s to wake after idle)*.

### Option B — Load the Chrome Extension (Zero backend setup)
The extension **defaults directly to `https://rukpay.onrender.com`** — no Python or `.env` needed.
1. Clone or download this repo.
2. Open `chrome://extensions` in desktop Chrome and enable **Developer mode**.
3. Click **Load unpacked** and select the **`extension/`** folder.
4. Pin **RukPay**, open Swiggy / Zomato / Zepto (or any supported store), and click **Check this tab**.

### Option C — Run the Backend Locally (or via Docker)
```bash
python -m venv backend/.venv
# Windows: backend\.venv\Scripts\activate   |   macOS/Linux: source backend/.venv/bin/activate
python -m pip install -r backend/requirements.txt
cp backend/.env.example backend/.env        # Add your SARVAM_API_KEY (never commit .env!)
python backend/main.py
```
Or with Docker using the root [`Dockerfile`](Dockerfile):
```bash
docker build -t rukpay .
docker run --rm -p 8000:8000 --env-file backend/.env rukpay
```
Then point **Settings → Backend API URL** in the extension to `http://localhost:8000`.

---

## Testing & Verification

| Suite | Command | Result |
| :--- | :--- | :--- |
| Python unit, API, SSE & Cowork tests | `backend/.venv/bin/python -m unittest discover -s tests -p "test_*.py"` | **48 / 48 passed** |
| Ledger, diff, budget & merchant tests | `node --test tests/test_ledger.mjs tests/test_services.mjs` | **11 / 11 passed** |
| Integration dry-run (all 11 products) | `backend/.venv/bin/python backend/verify_integrations.py` | **11 / 11 configured** |
| Live backend health & capabilities | `GET https://rukpay.onrender.com/health` & `/api/capabilities` | **`200 OK` · `11/11` ready** |
| Opt-in live CLI checks *(uses credits)* | `RUN_LIVE_SARVAM_TESTS=1 backend/.venv/bin/python backend/verify_integrations.py --product prism` | Opt-in |
| Playwright MV3 & branding *(needs Playwright)* | `node tests/branding.cjs && node tests/browser-smoke.cjs && node tests/extension-integration.cjs` | See [`docs/testing-report.md`](docs/testing-report.md) |

---

## Documentation

| Doc | Contents |
| :--- | :--- |
| [`docs/architecture.md`](docs/architecture.md) | System diagram, 7-state machine & module map |
| [`docs/sarvam-integrations.md`](docs/sarvam-integrations.md) | Detailed 11-product Sarvam mapping & guards |
| [`docs/merchant-support.md`](docs/merchant-support.md) | Merchant verification matrix & DOM exclusions |
| [`docs/language-matrix.md`](docs/language-matrix.md) | 11-locale verification matrix |
| [`docs/privacy.md`](docs/privacy.md) | Privacy & security guarantees |
| [`docs/deployment.md`](docs/deployment.md) | Docker & Render deployment guide |
| [`docs/testing-report.md`](docs/testing-report.md) | Exact test outputs & scope |
| [`docs/demo-script.md`](docs/demo-script.md) | 60–90s hackathon demo script |
| [`docs/hackathon-readiness.md`](docs/hackathon-readiness.md) | Hackathon readiness checklist |

---

## Privacy, Security & Honest Limitations

- **Never collects** card numbers, CVV, UPI PIN, OTP, passwords, cookies, delivery addresses, or full page HTML.
- **Read-only by design:** never places orders, modifies merchant checkboxes, or auto-clicks payment buttons.
- **Data minimization:** product names stay local; checkout URLs are stripped before API calls; Cowork receives only consent-gated aggregate 7-day totals (no product names/URLs).
- **Secrets & keys:** all API keys live strictly server-side (Render env / gitignored `backend/.env`), never shipped in the Chrome extension.
- **Current limitations:**
  - `Translate`, `Prism`, `Token Factory`, `Dictate`, and `Content Studio` are configured live on Render and unit/mock-tested; live per-feature passes across all 11 locales are ongoing.
  - Merchant DOM layouts evolve frequently; fallback **Scan a bill** (Document AI) and manual entry cover unexpected layout changes.
  - Not yet published on the Chrome Web Store (available unpacked pointing straight to `https://rukpay.onrender.com`, plus the zero-install live web app).
