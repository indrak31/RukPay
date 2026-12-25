<p align="left">
  <img src="assets/rukpay-logo.png" alt="RukPay Logo" width="84" />
</p>

# RukPay — Live Checkout Intercept

**Track:** Resolution 03 — Save More Money *(Sarvam AI Year-End Hackathon, Dec 25–30, 2026)*  
**Core idea:** Zero uploads. Zero bank PDFs. Zero onboarding. RukPay is a live Chrome Extension + voice guardian that intercepts Indian checkouts (**Swiggy, Zomato, Amazon, Flipkart, Blinkit, Zepto, Myntra**), exposes hidden/dark-pattern fees right beside the Pay button, passively learns your danger hours, and talks you out of impulse spends in **English, Hinglish, Hindi, Tamil, Marathi, Bengali, or Telugu**.

---

## Sarvam AI Stack (3/3 Products — All Live)

| Product | Model | Role in RukPay |
| :--- | :--- | :--- |
| **Sarvam 105B** | `sarvam-105b` | Real-time dark-pattern audit, risk score (0–100), intervention script, and live defense verdict (`ALLOW` / `FREEZE`) |
| **Bulbul** | `bulbul:v4-flash` *(fallback: `bulbul:v3`)* | Speaks the 10–15s reality check and verdict live inside the checkout overlay & side panel |
| **Saaras** | `saaras:v4` (`mode=codemix`) | Transcribes your spoken defense ("Defend Your Cart") in Hinglish or Indian languages |

---

## Architecture

```text
├── backend/              # FastAPI server wrapping Sarvam 105B, Bulbul & Saaras
│   ├── main.py           # /health, /api/intercept, /api/tts, /api/rebuttal
│   ├── sarvam_client.py  # Verified REST clients for Sarvam AI APIs
│   ├── test_sarvam.py    # End-to-end CLI smoke test for all 3 Sarvam APIs
│   └── requirements.txt
├── extension/            # Chrome Extension (Manifest V3)
│   ├── manifest.json
│   ├── background.js     # Proxies backend calls, passive browser history & Savings Vault
│   ├── content.js        # Live checkout DOM X-Ray, Strip Junk, floating overlay
│   ├── overlay.css
│   ├── sidepanel.html    # Voice Side Panel (Saaras mic + Bulbul playback + Vault)
│   ├── sidepanel.css
│   ├── sidepanel.js
│   └── icons/
└── simulator/
    └── index.html        # 1-click Swiggy / Amazon / Blinkit dark-pattern test checkout
```

---

## Quick Setup (Run in ~2 Minutes)

### 1. Start the Backend
```bash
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
```

### 2. Load the Chrome Extension
1. Open `chrome://extensions` in Chrome.
2. Enable **Developer mode** (top right).
3. Click **Load unpacked** and select the `extension/` folder.
4. Click the **RukPay** toolbar icon anytime to open the **Live Voice Side Panel**.

### 3. Test Instantly (No Login Needed)
Serve the built-in checkout simulator:
```bash
cd simulator
python -m http.server 3000
```
Open `http://localhost:3000` in Chrome. Switch between **Swiggy**, **Amazon**, and **Blinkit** tabs to watch RukPay:
- Expose live **True Cost vs. Extra Fees**
- Flag **pre-ticked tips, donations, warranties, surge & platform fees**
- Play a **live Bulbul voice alert** in your selected Indian language
- **Strip Junk** in 1 click (unchecks pre-ticked boxes live and logs ₹ saved)
- **Freeze 2h** or click **Speak Back** to defend your purchase live via **Saaras v4**

---

## API Endpoints

- `GET /health` — Backend status, key check, and active Sarvam model IDs
- `POST /api/intercept` — Runs `sarvam-105b` checkout audit + `bulbul:v4-flash` audio alert
- `POST /api/tts` — Direct `bulbul` voice synthesis
- `POST /api/rebuttal` — Multipart audio → `saaras:v4` transcription → `sarvam-105b` verdict → `bulbul` spoken reply
