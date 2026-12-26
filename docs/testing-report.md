# Testing Report (RukPay v0.5.0)

> Executed: **2026-12-26** (macOS, Python 3.14.7 `backend/.venv`, Node v26.8.2, Playwright 1.66.1 with Chromium 1260, **blank Sarvam API keys** — zero paid API calls).

## Automated Unit & Mocked API Tests

| Command | Result | Coverage |
| :--- | :--- | :--- |
| `backend/.venv/bin/python -m unittest discover -s tests -v` | **42 passed** | Integer-paise billing, receipt parser, **all 11 Sarvam products** (`sarvam_105b`, `saaras`, `bulbul`, `translate`, `document_ai`, `prism`, `token_factory`, `dictate`, `voice_agents`, `content_studio`, `cowork`), error/rate-limit/access/timeout mapping, bearer session isolation & cross-session denial, consent gates, PII redaction |
| `backend/.venv/bin/python backend/test_sarvam.py` | **Passed** | Offline ₹465→₹646→₹571 fixture |
| `backend/.venv/bin/python backend/verify_integrations.py` | **Passed (dry run)** | Reports 9 `MOCK_OR_DRY_RUN_READY` + 2 `BLOCKED_BY_ACCESS` (`voice_agents`, `cowork`) |
| `node --test tests/test_ledger.mjs tests/test_services.mjs` | **10 passed** | Ledger migration, duplicate savings prevention, `15m–24h` pauses, fee classifier, cart diff, budget engine, 7-merchant URL detection |
| `node --check` | **Passed** | All extension, adapter, service, branding, and test scripts |

## Browser & Real MV3 Extension Verification

| Command | Result |
| :--- | :--- |
| `node tests/branding.cjs` | **Passed (`BRANDING_OK`)** |
| `node tests/browser-smoke.cjs` | **Passed (`SMOKE_OK`)** — including `Shield · Plan · Voice · Insights`, 320–500px & 200% zoom, `#radar-stats.radar-empty` |
| `node tests/extension-integration.cjs` | **Passed (`INTEGRATION_OK`)** — real MV3 service worker, 7 synthetic merchant layouts, two windows, worker stop/reconnect, 16/32/48/128px icons |

## Status Summary (Honest Classification)
- **`MOCK-TESTED` (9 products)**: Sarvam 105B, Saaras, Bulbul, Mayura/Sarvam Translate, Document AI, Sarvam Prism, Token Factory (`gemma4`), Dictate, Content Studio.
- **`BLOCKED BY ACCESS` (2 products)**: Voice Agents (Samvaad — needs `SAMVAAD_*` workspace/app IDs) and Cowork (Managed Agents — needs `SARVAM_COWORK_AGENT_ID`). Their tool endpoints, session isolation, consent gates, and cancellation logic are implemented and mock-tested.
- **`LIVE-VERIFIED`**: None executed without explicit credit-spend authorization. Use `RUN_LIVE_SARVAM_TESTS=1 backend/.venv/bin/python backend/verify_integrations.py --product <id>`.
