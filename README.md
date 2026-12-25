<p align="left">
  <img src="assets/rukpay-logo.png" alt="RukPay Logo" width="84" />
  <img src="assets/rukpay-wordmark.svg" alt="RukPay — Live Checkout Intercept" width="320" />
</p>

# RukPay — Live Checkout Intercept

**Track:** Resolution 03 — Save More Money *(Sarvam AI Year-End Hackathon, Dec 25–30, 2026)*  
**Core idea:** Zero uploads. Zero bank PDFs. Zero onboarding. RukPay is a live Chrome Extension + voice guardian that intercepts Indian checkouts (**Swiggy, Zomato, Amazon, Flipkart, Blinkit, Zepto, Myntra**), exposes hidden/dark-pattern fees right beside the Pay button, passively learns your danger hours, and talks you out of impulse spends in **English, Hinglish, Hindi, Tamil, Marathi, Bengali, or Telugu**.
**Core idea:** Zero uploads. Zero bank PDFs. Zero onboarding. RukPay intercepts Indian checkouts (**Swiggy, Zomato, Amazon, Flipkart, Blinkit, Zepto, Myntra**), exposes hidden/dark-pattern fees before you pay, translates the fee breakdown into **10 Indian languages (+ English)**, speaks a live reality check, and judges your spoken defense in real time.

> **Try it with zero install:** Run the FastAPI backend and open `http://localhost:8000/` (or your deployed Render URL) for the built-in **Live Web Demo** with editable Swiggy, Amazon, and Blinkit checkouts + side-by-side **RukPay X-Ray Panel**.

---

## Sarvam AI Stack (3/3 Products — All Live)
## Sarvam AI Stack (4/4 Products — All Live)

| Product | Model | Role in RukPay |
| :--- | :--- | :--- |
| **Sarvam 105B** | `sarvam-105b` | Real-time dark-pattern audit, risk score (0–100), intervention script, and live defense verdict (`ALLOW` / `FREEZE`) |
| **Bulbul** | `bulbul:v4-flash` *(fallback: `bulbul:v3`)* | Speaks the 10–15s reality check and verdict live inside the checkout overlay & side panel |
| **Saaras** | `saaras:v4` (`mode=codemix`) | Transcribes your spoken defense ("Defend Your Cart") in Hinglish or Indian languages |
| Product | Model | Fallback | Role in RukPay |
| :--- | :--- | :--- | :--- |
| **Sarvam 105B** | `sarvam-105b` (`reasoning_effort: none`) | — | Sub-second dark-pattern audit, risk score (0–100), intervention script, and live defense verdict (`ALLOW` / `FREEZE`) |
| **Bulbul** | `bulbul:v4-flash` | `bulbul:v3` | Speaks checkout alerts and defense verdicts using native personas across 10 Indian languages + English |
| **Saaras** | `saaras:v4` (`mode=codemix`) | — | Transcribes your spoken defense (*Defend Your Cart*) in Hinglish or regional Indian languages |
| **Sarvam Translate / Mayura** | `sarvam-translate:v1` | `mayura:v1` | Translates English checkout fee lines and dark-pattern explanations live (`POST /api/translate`) |

---

## Supported Languages (10 Indian Languages + English)

| Language | BCP-47 Code | `bulbul:v4-flash` Persona | `bulbul:v3` Fallback |
| :--- | :--- | :--- | :--- |
| Hindi / Hinglish | `hi-IN` | `shubh_enhi_ads` | `shubh` |
| Tamil | `ta-IN` | `arun_ta_customer` | `kavya` |
| Marathi | `mr-IN` | `nilesh_mr_conversation` | `shubh` |
| Bengali | `bn-IN` | `roopa_bn_conversational` | `roopa` |
| Telugu | `te-IN` | `pooja_te_conversation` | `pooja` |
| Gujarati | `gu-IN` | `pooja_gu_conversational` | `ratan` |
| Kannada | `kn-IN` | `chaitra_kn_conversation` | `shubh` |
| Malayalam | `ml-IN` | `anagha_ml_companion` | `pooja` |
| Punjabi | `pa-IN` | `anand_pa_conversation` | `mani` |
| Odia | `od-IN` | `subhashree_or_customer` | `ritu` |
| English (India) | `en-IN` | `shubh_en_ads` | `shubh` |

*(All `bulbul:v4-flash` persona IDs verified live against `https://api.sarvam.ai/text-to-speech`.)*

---

## Architecture

```text
├── backend/              # FastAPI server wrapping Sarvam 105B, Bulbul & Saaras
│   ├── main.py           # /health, /api/intercept, /api/tts, /api/rebuttal
│   ├── sarvam_client.py  # Verified REST clients for Sarvam AI APIs
│   ├── test_sarvam.py    # End-to-end CLI smoke test for all 3 Sarvam APIs
├── backend/              # FastAPI server serving APIs + Live Web Demo at "/"
│   ├── main.py           # /, /health, /api/intercept, /api/tts, /api/translate, /api/rebuttal
│   ├── sarvam_client.py  # Live REST clients for 105B, Bulbul, Saaras & Translate/Mayura
│   ├── test_sarvam.py    # End-to-end CLI smoke test for all 4 Sarvam APIs
│   ├── Dockerfile        # Single-container image (build context: repo root)
│   └── requirements.txt
├── extension/            # Chrome Extension (Manifest V3)
├── extension/            # Chrome Extension (Manifest V3 — bright & dark themes)
│   ├── manifest.json
│   ├── background.js     # Proxies backend calls, passive browser history & Savings Vault
│   ├── content.js        # Live checkout DOM X-Ray, Strip Junk, floating overlay
│   ├── background.js     # Proxies backend calls, theme icon sync & Savings Vault
│   ├── content.js        # Live checkout DOM X-Ray, Strip Junk, Translate & overlay
│   ├── overlay.css
│   ├── sidepanel.html    # Voice Side Panel (Saaras mic + Bulbul playback + Vault)
│   ├── sidepanel.html    # Shield / Activity / Settings utility ledger
│   ├── sidepanel.css
│   ├── sidepanel.js
│   └── icons/
└── simulator/
    └── index.html        # 1-click Swiggy / Amazon / Blinkit dark-pattern test checkout
│   ├── fonts/            # Self-hosted Bricolage Grotesque variable WOFF2
│   └── icons/            # Light, dark & borderless mascot icons
├── simulator/
│   └── index.html        # Zero-install Live Web Demo (served directly at "/")
├── assets/               # RukPay logo & wordmark assets
└── render.yaml           # One-click Render deployment blueprint
```

---

## Quick Setup (Run in ~2 Minutes)
## Quick Start (Local — ~2 Minutes)

### 1. Start the Backend
```bash
### 1. Start the Backend + Live Web Demo
```powershell
cd backend
python -m venv .venv
# Windows PowerShell:
.venv\Scripts\Activate.ps1
# macOS/Linux:
# source .venv/bin/activate

pip install -r requirements.txt
copy .env.example .env   # then paste your SARVAM_API_KEY from indus.sarvam.ai
python test_sarvam.py    # optional: verify all 3 Sarvam APIs respond live
python main.py           # runs at http://localhost:8000
copy .env.example .env   # add your SARVAM_API_KEY from indus.sarvam.ai
python test_sarvam.py    # verifies all 4 Sarvam APIs live
python main.py           # serves API + Live Web Demo at http://localhost:8000
```
Open **`http://localhost:8000/`** in your browser — no extension required to test every Sarvam feature live.

### 2. Load the Chrome Extension
### 2. Install the Chrome Extension *(Optional — for real checkouts)*
1. Open `chrome://extensions` in Chrome.
2. Enable **Developer mode** (top right).
3. Click **Load unpacked** and select the `extension/` folder.
4. Click the **RukPay** toolbar icon anytime to open the **Live Voice Side Panel**.
3. Click **Load unpacked** and select `extension/`.
4. Click the **RukPay** toolbar icon to open the **Voice Shield Side Panel** (Shield, Activity & Settings tabs, Light/Dark themes, and limited-edition Holiday Snowfall through Jan 2).
5. To point the extension at a deployed backend instead of localhost, update **Backend API URL** in **Settings**.

### 3. Test Instantly (No Login Needed)
Serve the built-in checkout simulator:
---

## One-Click Deploy (Free Public Live Link)

### Render (Blueprint)
1. Push this repo to GitHub.
2. On [Render](https://render.com), click **New → Blueprint** and select this repository.
3. Render reads [`render.yaml`](render.yaml) automatically and builds [`backend/Dockerfile`](backend/Dockerfile) from the repo root.
4. Set `SARVAM_API_KEY` (and optional `SARVAM_API_KEY_FALLBACK`) in the Render environment dashboard.
5. Once live, your single public URL serves both the **Live Web Demo** (`/`) and all backend APIs (`/api/*`).

### Docker (Any Host)
```bash
cd simulator
python -m http.server 3000
docker build -f backend/Dockerfile -t rukpay .
docker run -p 8000:8000 -e SARVAM_API_KEY=your_key rukpay
```
Open `http://localhost:3000` in Chrome. Switch between **Swiggy**, **Amazon**, and **Blinkit** tabs to watch RukPay:
- Expose live **True Cost vs. Extra Fees**
- Flag **pre-ticked tips, donations, warranties, surge & platform fees**
- Play a **live Bulbul voice alert** in your selected Indian language
- **Strip Junk** in 1 click (unchecks pre-ticked boxes live and logs ₹ saved)
- **Freeze 2h** or click **Speak Back** to defend your purchase live via **Saaras v4**

---

## 60-Second Demo Script

1. **0:00–0:10:** Open the Live Web Demo (`/`) on the **Swiggy** late-night tab (`11:42 PM · ₹181` in extra fees & pre-ticked tip/donation).
2. **0:10–0:22:** Pick **Hindi / Hinglish** (or **Gujarati / Tamil / Odia**) and click **Run X-Ray Audit** — `sarvam-105b` flags the dark patterns in <1s and **Bulbul v4 Flash** speaks the reality check live.
3. **0:22–0:34:** Click **Translate Breakdown** — `sarvam-translate:v1` translates every hidden fee and dark pattern into the selected Indian language instantly.
4. **0:34–0:44:** Click **Strip Junk Fees** — pre-ticked add-ons uncheck live, `To Pay` drops, and ₹ saved updates in the **Savings Vault**.
5. **0:44–0:60:** Click **Speak Your Defense**, explain why you need the order in Hinglish (*"Bhai fridge khaali hai, emergency hai"* or *"Just craving paneer"*), and hear **Saaras v4 → Sarvam 105B → Bulbul** issue an `ALLOW` or `FREEZE` verdict live.

---

## API Endpoints

- `GET /health` — Backend status, key check, and active Sarvam model IDs
- `GET /` — Zero-install **Live Web Demo** (`simulator/index.html`)
- `GET /health` — Backend status, key check, active models, and all 11 supported languages
- `POST /api/intercept` — Runs `sarvam-105b` checkout audit + `bulbul:v4-flash` audio alert
- `POST /api/tts` — Direct `bulbul` voice synthesis
- `POST /api/tts` — Direct `bulbul` voice synthesis in any supported language
- `POST /api/translate` — `sarvam-translate:v1` (fallback: `mayura:v1`) checkout breakdown translation
- `POST /api/rebuttal` — Multipart audio → `saaras:v4` transcription → `sarvam-105b` verdict → `bulbul` spoken reply
