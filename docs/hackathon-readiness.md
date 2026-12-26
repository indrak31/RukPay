# Sarvam AI Year-End Hackathon 2026 — Readiness Checklist

> Verified against official site guidance (`sarvam.ai/year-end-hackathon`, Dec 25–30, 2026).  
> **Scoring split:** **10% Leaderboard** · **90% Judges' Review** (prioritize real execution, utility, originality, and trustworthy engineering).

| Category | Status | Evidence / Action Needed |
| :--- | :--- | :--- |
| **Shipped stage (MV3 extension + FastAPI + web demo)** | Ready | Installable unpacked `extension/` v0.4.0, runnable `backend/`, interactive `/` and `/#demo` |
| **Genuine Sarvam product integrations (target 6)** | 5 implemented + 1 config-gated | **105B**, **Bulbul TTS**, **Saaras STT**, **Translate/Mayura** *(1 product)*, **Document AI (`doc-ai/v1/job/parse`)**, plus optional **Samvaad** status hook |
| **Working Indian languages (target 10+)** | 11 locales configured | `hi-IN`, `mr-IN`, `ta-IN`, `te-IN`, `bn-IN`, `gu-IN`, `kn-IN`, `ml-IN`, `pa-IN`, `od-IN`, `en-IN` (live check opt-in via `--languages`) |
| **Deterministic financial accuracy** | Verified (unit + API) | Integer paise internally; all 3 mandatory regression fixtures pass |
| **Public deployment** | Config ready | `backend/Dockerfile` + `render.yaml` ready; push & deploy when approved |
| **Working demo video (60–90s)** | Script ready | Record using [`docs/demo-script.md`](demo-script.md) |
| **Professional README & docs** | Ready | `README.md` + full `docs/` suite |
| **Live API verification** | Requires user authorization | Run `RUN_LIVE_SARVAM_TESTS=1 python backend/test_sarvam.py` and `--languages` with your Indus key |
| **Real authenticated store checkout testing** | Requires user verification | Test on real Swiggy/Blinkit/Zepto/Zomato/Amazon/Flipkart/Myntra carts (currently synthetic fixtures) |
| **Build streak & social updates** | User action | Post real daily build progress with `#SarvamYearEndHackathon` (up to 5/day on X/Twitter) |
