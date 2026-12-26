# RukPay — Hackathon Readiness Checklist (v0.5.0)

> **Track:** Save More Money · **Scoring:** 10% Leaderboard · 90% Judges' Review (`sarvam.ai/year-end-hackathon`, Dec 25–30, 2026)

| Category | Status | Details |
| :--- | :--- | :--- |
| Shipped Chrome MV3 extension + FastAPI + web demo | Live | **https://rukpay.onrender.com** + floating AI agent + 5-stage **Sarvam Toolkit** drawer |
| All 11 Sarvam products integrated | **11/11 configured live** | 5 `LIVE-VERIFIED` (`105B`, `Saaras`, `Bulbul`, `Document AI`, `Cowork`), 1 `AUTH-VERIFIED` (`Samvaad`), 5 `MOCK-TESTED` (`Translate`, `Prism`, `Token Factory`, `Dictate`, `Content Studio`) |
| Indian languages (10 + English + Hinglish) | 11 configured (`or-IN` handled for Dictate) | Live checks opt-in via `--languages` |
| Financial integrity (integer paise) | Verified | `₹465→₹646→₹571`, `₹505→₹686→₹611 vs ₹620`, `₹1,200.75−₹10.50=₹1,190.25` |
| Unit & API tests | **47 Python + 10 Node passing** | Full error/timeout/consent/isolation/SSE/Cowork coverage |
| Real MV3 Chrome integration tests | Passing (see `docs/testing-report.md`) | Unpacked extension, toolbar action, 7 synthetic layouts, 320–500px |
| Live API verification | Partial live-verified | `105B`, `Saaras`, `Bulbul`, `Document AI`, `Cowork` live-tested; `Samvaad` auth `200 OK`; others opt-in via `verify_integrations.py --live` |
| Public deployment & demo video | **Live URL deployed** · Video pending | Live at `https://rukpay.onrender.com` (Docker + `render.yaml`); 90s script in `docs/demo-script.md` |
