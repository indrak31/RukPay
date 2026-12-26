# Testing Report (RukPay v0.4.0)

> Executed: **2026-12-26** (macOS, Python 3.14.7 `backend/.venv`, Node v26.8.2, Playwright 1.66.1 with Chromium 1260, **blank Sarvam API keys** — zero paid API calls).

## Automated Unit & Mocked API Tests

| Command | Result | Coverage |
| :--- | :--- | :--- |
| `backend/.venv/bin/python -m unittest discover -s tests -v` | **31 passed** | Integer-paise math, Swiggy/Amazon/Blinkit/₹465/₹620/₹600/₹1,200.75−₹10.50 fixtures, `parse_bill_text_to_draft`, `/health`, `/ready`, `/api/capabilities`, `/api/breakdown`, `/api/intercept`, `/api/translate` (incl. numeric mutation rejection), `/api/ask` (with & without cart), `/api/bill/scan` (consent, MIME, mocked Document AI parse), `/api/bill/explain`, `/api/rebuttal` (NO_SPEECH, MIME, size), `/api/rebuttal/text`, budget numbers in rebuttal validator, mocked Bulbul across all 11 locales, invalid WAV check |
| `backend/.venv/bin/python backend/test_sarvam.py` | **Passed (offline fixture)** | Verifies ₹465 items, ₹646 before, ₹75 optional, ₹106 remaining, ₹571 after without spending credits |
| `node --test tests/test_ledger.mjs tests/test_services.mjs` | **10 passed** | Ledger v1 migration, verified vs unverified savings separation, duplicate prevention, pause presets (`15m`, `30m`, `1h`, `2h`, `24h`) expiry & resume, fee classifier, cart diff, budget engine, 7-merchant URL detection |
| `node --check` (all extension, adapter, service, branding, and test scripts + simulator inline scripts) | **Passed** | Zero syntax errors |

## Browser & Real MV3 Extension Verification

| Command | Result | Verified Flows |
| :--- | :--- | :--- |
| `node tests/branding.cjs` | **Passed (`BRANDING_OK`)** | Original MP4 splash fade at 2,006 ms, 1× & 2× light/dark wordmarks, favicons, skip, repeat suppression, reduced motion |
| `node tests/browser-smoke.cjs` | **Passed (`SMOKE_OK`)** | Homepage, mobile, interactive demo, ₹686 → ₹611 optional removal confirm, side panel, dark mode, Swiggy Bill X-Ray fixture, **zero horizontal overflow at 320px / 360px / 390px / 430px / 500px** and 200% CSS zoom, conflicting totals (`incomplete_checkout`), ₹1,200.75 − ₹10.50 = ₹1,190.25, tab isolation, mocked WAV playback & mic cancel |
| `node tests/extension-integration.cjs` | **Passed (`INTEGRATION_OK`)** | Unpacked Chrome MV3 with real service worker, CDP toolbar action, 7 synthetic merchant layouts (Swiggy, Blinkit, Amazon, Flipkart, Zomato, Zepto, Myntra), mutation burst & *What changed?*, *Show in store* outline without merchant clicks, SPA drawer, closed tab & two-window isolation, worker stop/reconnect, intro skip/repeat, **16/32/48/128px light & dark icon decoding**, settings, missing reader, overlay opt-in |

## Explicitly Unverified (Requires User Authorization / Hardware)
- Live Sarvam API responses, latency, and voice/translation quality (run opt-in `RUN_LIVE_SARVAM_TESTS=1 backend/.venv/bin/python backend/test_sarvam.py` and `--languages`).
- Live Sarvam Document AI (`POST /doc-ai/v1/job/parse`) with real receipt photos/PDFs.
- Sarvam Voice Agents (Samvaad) — requires workspace credentials.
- Live authenticated merchant checkouts (all 7 store adapters verified against synthetic fixtures only).
- Physical microphone hardware & native browser zoom / VoiceOver.
