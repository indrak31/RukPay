<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/rukpay-wordmark-dark.png" />
  <source media="(prefers-color-scheme: light)" srcset="assets/rukpay-wordmark-light.png" />
  <img alt="RukPay logo" src="assets/rukpay-wordmark-light.png" width="320" />
</picture>

### **Stop paying hidden checkout fees before you tap Pay.**

A real-time Indian checkout guardian & voice companion powered by **all 4 Sarvam AI APIs** — exposing dark-pattern fees, translating line items into **10 Indian languages (+ English)**, speaking live reality checks, and judging your spoken defense before impulse spending hits your bank account.

[![Sarvam AI 4/4 Products](https://img.shields.io/badge/Sarvam_AI-4%2F4_Products_Live-c73a18?style=flat-square)](https://indus.sarvam.ai)
[![Languages](https://img.shields.io/badge/Languages-10_Indian_%2B_EN-047857?style=flat-square)](#supported-languages)
[![Chrome MV3](https://img.shields.io/badge/Extension-Manifest_V3_v0.2.0-11151d?style=flat-square)](#2-install-the-chrome-extension)
[![FastAPI](https://img.shields.io/badge/Backend-FastAPI_%2B_Docker-0284c7?style=flat-square)](#one-click-deploy)
[![Hackathon](https://img.shields.io/badge/Sarvam_Year--End_Hackathon-Resolution_03-b45309?style=flat-square)](https://github.com/indrak31/RukPay)

[**Try Zero-Install Demo**](#quick-start) · [**Architecture**](#architecture) · [**11 Languages**](#supported-languages) · [**API Reference**](#api-reference) · [**Deploy on Render**](#one-click-deploy)

</div>

---

## Preview

| Zero-Install Live Web Demo (`/`) | Chrome Extension — Active Intercept |
| :---: | :---: |
| <img src="assets/screenshots/web-demo.png" alt="RukPay Live Web Demo showing Swiggy checkout simulator and live X-Ray panel" width="600" /> | <img src="assets/screenshots/sidepanel-active.png" alt="RukPay Chrome Extension Side Panel active intercept view" width="235" /> |

<details>
<summary><strong>More views — Bright &amp; Dark themes with limited-edition Holiday Snowfall (Dec 15 – Jan 2)</strong></summary>
<br />
<p align="center">
  <img src="assets/screenshots/sidepanel-holiday-light.png" alt="RukPay Side Panel bright theme with snowfall" width="250" />
  &nbsp;&nbsp;&nbsp;
  <img src="assets/screenshots/sidepanel-holiday-dark.png" alt="RukPay Side Panel dark theme with snowfall" width="250" />
</p>
<p align="center"><sub>Auto-switches logo, toolbar icon, side panel, and overlay between light &amp; dark themes. Snowfall auto-expires after Jan 2, 2027 and can be toggled in Settings.</sub></p>
</details>

---

## Why RukPay?

Most personal-finance tools ask you to **upload bank PDFs** and scold you *two weeks after* you already overspent. **RukPay intervenes at the only second that matters — right beside the Pay button.**

| Pain Point | How RukPay Solves It |
| :--- | :--- |
| **Zero onboarding friction** | No bank logins, no SMS scraping, no PDF uploads. Works live on checkout DOMs or immediately at `/`. |
| **Sneaky Indian checkout fees** | Flags pre-ticked tips, donations, damage protection, surge/rain fees, small-cart surcharges, packaging padding, and inflated MRPs. |
| **1-click remediation** | **Strip Junk** unchecks pre-ticked add-ons directly on the page and logs exact ₹ saved into your local **Savings Vault**. |
| **Language barrier on fee screens** | Translates fee breakdowns live into **10 Indian languages (+ English)** via Sarvam Translate / Mayura. |
| **Impulse late-night spending** | Hold/tap the mic and *defend your cart* out loud in Hinglish or your native tongue. **Saaras v4 → Sarvam 105B → Bulbul** delivers a spoken `ALLOW` or `FREEZE` verdict live. |

**Protected storefronts:** Swiggy · Zomato · Amazon.in · Flipkart · Blinkit · Zepto · Myntra

---

## Sarvam AI Stack (4/4 Products — All Verified Live)

| Product | Primary Model | Fallback | Role in RukPay | Verified Live |
| :--- | :--- | :--- | :--- | :---: |
| **Sarvam 105B** | `sarvam-105b` (`reasoning_effort: none`) | — | Real-time dark-pattern audit, risk score (`0–100`), spoken intervention script, and defense verdict (`ALLOW` / `FREEZE`) | `0.90s` |
| **Bulbul** | `bulbul:v4-flash` | `bulbul:v3` | Speaks reality checks and verdicts using **11 verified native personas** | `1.69s` · `11/11` |
| **Saaras** | `saaras:v4` (`mode=codemix`) | — | Transcribes Hinglish & regional spoken justifications (*Defend Your Cart*) | `0.87s` |
| **Sarvam Translate / Mayura** | `sarvam-translate:v1` (`mode: formal`) | `mayura:v1` | Translates English checkout fee breakdowns & dark-pattern warnings live | `HTTP 200` |

> **Full 3-API voice loop latency (measured live):** **3.46s** end-to-end (`105B` audit → `Bulbul v4 Flash` WAV → `Saaras v4` codemix round-trip).  
> **Why `sarvam-translate:v1` as primary over `mayura:v1`?** Live testing across 6 regional languages showed `mayura:v1` mistranslated *"Pre-ticked tip"* as *"pre-ticket"* / *"premium ticket"* in `kn-IN`, `ml-IN`, `pa-IN`, and `od-IN`, whereas `sarvam-translate:v1` (`mode: formal`) rendered every fee term accurately.

---

## Architecture

```mermaid
flowchart LR
    subgraph Client["User Surface"]
        EXT["Chrome Extension (MV3)"]
        DEMO["Zero-Install Web Demo (/)"]
    end

    subgraph API["FastAPI Backend (backend/main.py)"]
        INT["POST /api/intercept"]
        TR["POST /api/translate"]
        REB["POST /api/rebuttal"]
        TTS["POST /api/tts"]
    end

    subgraph Sarvam["Sarvam AI Cloud (Primary + 402/429 Failover)"]
        M105["Sarvam 105B"]
        MBUL["Bulbul v4 Flash / v3"]
        MSAR["Saaras v4 (codemix)"]
        MTRA["Sarvam Translate / Mayura"]
    end

    EXT --> INT & TR & REB
    DEMO --> INT & TR & REB & TTS

    INT --> M105 --> MBUL
    TR --> MTRA
    REB --> MSAR --> M105 --> MBUL
    TTS --> MBUL
```

- **Local-first privacy:** Browsing history, Savings Vault totals, and frozen carts live strictly in `chrome.storage.local` (extension) or `localStorage` (web demo). Zero uploads, zero database required.
- **Resilient key handling:** Optional `SARVAM_API_KEY_FALLBACK` retries automatically on HTTP `402` / `429` without ever printing or exposing key values.

---

## Supported Languages

All **11 `bulbul:v4-flash` personas** below were verified live (`HTTP 200`) against `https://api.sarvam.ai/text-to-speech`:

| Language | BCP-47 Code | `bulbul:v4-flash` Persona | `bulbul:v3` Fallback |
| :--- | :---: | :--- | :--- |
| **Hindi / Hinglish** | `hi-IN` | `shubh_enhi_ads` | `shubh` |
| **Tamil** | `ta-IN` | `arun_ta_customer` | `kavya` |
| **Marathi** | `mr-IN` | `nilesh_mr_conversation` | `shubh` |
| **Bengali** | `bn-IN` | `roopa_bn_conversational` | `roopa` |
| **Telugu** | `te-IN` | `pooja_te_conversation` | `pooja` |
| **Gujarati** | `gu-IN` | `pooja_gu_conversational` | `ratan` |
| **Kannada** | `kn-IN` | `chaitra_kn_conversation` | `shubh` |
| **Malayalam** | `ml-IN` | `anagha_ml_companion` | `pooja` |
| **Punjabi** | `pa-IN` | `anand_pa_conversation` | `mani` |
| **Odia** | `od-IN` | `subhashree_or_customer` | `ritu` |
| **English (India)** | `en-IN` | `shubh_en_ads` | `shubh` |

---

## Quick Start

### 1. Boot the Backend and Live Web Demo
```powershell
git clone https://github.com/indrak31/RukPay.git
cd RukPay\backend

pip install -r requirements.txt
copy .env.example .env      # add your SARVAM_API_KEY from indus.sarvam.ai

python test_sarvam.py       # live smoke test for all 4 Sarvam APIs
python main.py              # serves API + Live Web Demo at http://localhost:8000
```
Open **`http://localhost:8000/`** — test every single Sarvam AI feature immediately with **zero install**.

### 2. Install the Chrome Extension

*Optional — for intercepting live Swiggy, Zomato, Amazon, Flipkart, Blinkit, Zepto, and Myntra checkouts:*
1. Navigate to `chrome://extensions` in Chrome.
2. Toggle **Developer mode** (top right).
3. Click **Load unpacked** and select `RukPay/extension/`.
4. Click the **RukPay** toolbar icon to open the **Utility Ledger Side Panel** (**Shield** · **Activity** · **Settings**).
5. To point the extension at a hosted backend, update **Backend API URL** under **Settings**.

---

## One-Click Deploy

### Render Blueprint *(Recommended — Free Public Live Link)*
1. Fork or push this repo to GitHub.
2. In [Render](https://render.com), choose **New → Blueprint** and select `RukPay`.
3. Render picks up [`render.yaml`](render.yaml) and builds [`backend/Dockerfile`](backend/Dockerfile) from the repo root (so FastAPI serves `simulator/`, `assets/`, and self-hosted `fonts/` cleanly at `/`).
4. Add `SARVAM_API_KEY` *(and optional `SARVAM_API_KEY_FALLBACK`)* in Render's Environment tab.
5. Share your single public URL — `/` hosts the interactive Live Web Demo and `/api/*` powers the Chrome extension.

### Docker (Any Host)
```bash
docker build -f backend/Dockerfile -t rukpay .
docker run -p 8000:8000 -e SARVAM_API_KEY=your_key rukpay
```

---

## 60-Second Demo Script

| Time | Action | What Judges See |
| :--- | :--- | :--- |
| **0:00–0:10** | Open `/` on **Swiggy** (`11:42 PM · Late night`) | Realistic cart stuffed with **₹181** in hidden surge/platform fees + pre-ticked tip & donation |
| **0:10–0:22** | Pick **Hindi / Hinglish** (or **Gujarati / Tamil / Odia**) → click **Run X-Ray Audit** | `sarvam-105b` flags dark patterns in **<1s** and **Bulbul v4 Flash** speaks the reality check live |
| **0:22–0:34** | Click **Translate Breakdown** | `sarvam-translate:v1` translates every hidden fee into the selected Indian language |
| **0:34–0:44** | Click **Strip Junk Fees** | Pre-ticked add-ons uncheck live, `To Pay` drops, and ₹ saved updates in the **Savings Vault** |
| **0:44–0:60** | Click **Speak Your Defense** & explain in Hinglish | **Saaras v4 → Sarvam 105B → Bulbul** transcribes codemixed speech and speaks back `ALLOW` or `FREEZE` |

---

## API Reference

| Method | Endpoint | Purpose |
| :---: | :--- | :--- |
| `GET` | `/` | Zero-install Live Web Demo (`simulator/index.html`) |
| `GET` | `/health` | Health status, key booleans (`sarvam_key_configured`, `fallback_key_configured`), active models & 11 languages |
| `POST` | `/api/intercept` | Runs `sarvam-105b` checkout audit + `bulbul:v4-flash` WAV voice alert |
| `POST` | `/api/translate` | Translates checkout fees & dark-pattern text via `sarvam-translate:v1` (fallback: `mayura:v1`) |
| `POST` | `/api/tts` | Direct `bulbul` text-to-speech synthesis in any supported BCP-47 language |
| `POST` | `/api/rebuttal` | Multipart audio → `saaras:v4` (`codemix`) → `sarvam-105b` verdict → `bulbul` spoken reply |

<details>
<summary><strong>Sample <code>POST /api/translate</code> request</strong></summary>

```json
{
  "text": "Swiggy checkout total is Rs 644, including Rs 179 in extra fees. Pre-ticked delivery tip Rs 50.",
  "source_language_code": "en-IN",
  "target_language_code": "gu-IN",
  "mode": "formal"
}
```
</details>

---

## Project Structure

```text
RukPay/
├── backend/
│   ├── main.py              # FastAPI server: /, /health, /api/intercept, /api/translate, /api/tts, /api/rebuttal
│   ├── sarvam_client.py     # Verified Sarvam AI REST clients + 402/429 backup-key failover
│   ├── test_sarvam.py       # Live end-to-end smoke test across all 4 Sarvam APIs
│   ├── Dockerfile           # Single-container production image (context: repo root)
│   ├── .env.example         # Safe configuration template
│   └── requirements.txt
├── extension/               # Chrome Extension (Manifest V3, v0.2.0)
│   ├── manifest.json
│   ├── background.js        # API proxy, live toolbar icon theme sync & Savings Vault
│   ├── content.js           # Live checkout DOM X-Ray, Strip Junk, Translate & overlay
│   ├── overlay.css          # Matte light/dark receipt overlay + seasonal snowfall
│   ├── sidepanel.html       # Full-bleed utility ledger (Shield / Activity / Settings)
│   ├── sidepanel.css        # Bright-paper & dark-obsidian design tokens
│   ├── sidepanel.js         # Voice recorder, live radar bars, frozen cart countdowns & snow
│   ├── fonts/               # Self-hosted Bricolage Grotesque variable WOFF2 (with ₹ support)
│   └── icons/               # Light, dark & borderless mascot PNGs
├── simulator/
│   └── index.html           # Zero-install Live Web Demo (extension-compatible data-rukpay-* DOM)
├── assets/
│   ├── rukpay-logo.png          # Dark-theme square mascot icon (512×512)
│   ├── rukpay-logo-light.png    # Bright-theme square mascot icon (512×512)
│   ├── rukpay-wordmark-dark.png # Dark-theme horizontal logo lockup (transparent)
│   ├── rukpay-wordmark-light.png# Bright-theme horizontal logo lockup (transparent)
│   ├── rukpay-wordmark.svg      # Horizontal logo SVG asset
│   └── screenshots/             # Rendered UI previews
└── render.yaml              # One-click Render deployment blueprint
```

---

<div align="center">
  <sub>Built for the <strong>Sarvam AI Year-End Hackathon</strong> (Dec 25–30, 2026) · Track: <strong>Resolution 03 — Save More Money</strong></sub><br />
  <sub>Zero bank uploads · Zero API keys committed · 4/4 Sarvam AI APIs live</sub>
</div>
