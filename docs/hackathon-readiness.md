# RukPay — Hackathon Readiness Checklist (v0.5.0)

> **Track:** Save More Money · **Scoring:** 10% Leaderboard · 90% Judges' Review (`sarvam.ai/year-end-hackathon`, Dec 25–30, 2026)

| Category | Status | Details |
| :--- | :--- | :--- |
| Shipped Chrome MV3 extension + FastAPI + web demo | Ready | Unified **Shield · Plan · Voice · Insights** side panel v0.5.0 |
| All 11 Sarvam products integrated | 9 `MOCK-TESTED` + 2 `BLOCKED BY ACCESS` | 105B, Saaras, Bulbul, Translate/Mayura, Document AI, Prism, Token Factory (`gemma4`), Dictate, Content Studio implemented; Voice Agents & Cowork tool/session layers implemented awaiting workspace/agent IDs |
| Indian languages (10 + English + Hinglish) | 11 configured (`or-IN` handled for Dictate) | Live checks opt-in via `--languages` |
| Financial integrity (integer paise) | Verified | `₹465→₹646→₹571`, `₹505→₹686→₹611 vs ₹620`, `₹1,200.75−₹10.50=₹1,190.25` |
| Unit & API tests | **42 Python + 10 Node passing** | Full error/timeout/consent/isolation coverage |
| Real MV3 Chrome integration tests | Passing (see `docs/testing-report.md`) | Unpacked extension, toolbar action, 7 synthetic layouts, 320–500px |
| Live API verification | Pending user authorization | Use `backend/verify_integrations.py --live --product <id>` |
| Public deployment & demo video | Config & 90s script ready | Deploy via `docs/deployment.md`; record via `docs/demo-script.md` |
