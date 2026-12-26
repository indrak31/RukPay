# RukPay 0.3.1 local review

Reviewed 26 December 2026, local time. The checkout was on `main` at `34211d72e2385a7a8e52ec9c860af1b9db2f690e`, with 0.3.1 already present as local changes. Preserved that work. No publication, orders or live AI requests.

## Changes and evidence

| Area | Before | Current behavior |
|---|---|---|
| Launch | Homepage had no intro. Panel waited for a 2.6 second video and an extra hold. | The supplied portrait MP4 plays at 1.3× for two seconds, then fades for 320 ms. Skip, Escape, reduced motion and repeat opens bypass the wait. Direct demo links and detected carts skip the intro. |
| Identity | Website always used the light logo. Overlay rebuilt the name beside an icon. | Supplied full wordmarks on the homepage, demo, panel, settings header and overlay. Square robot icons on the toolbar and favicon. The web preference follows the OS until manually changed. The extension uses its own Settings preference. |
| Cart state | A changed total produced a new review ID and discarded the budget. | One anonymous session ID per reader document and order. Consecutive readings show fee, product, quantity and total changes. The budget recalculates. Tab changes clear the bill, comparison, recording, input and verdict. |
| Extraction | The reader could count repeated charges and use struck prices. Ambiguous totals had a generic empty screen. | Visible rows, explicit price basis, variants, signed discounts, differences and an expand-and-refresh instruction. Show in store rechecks the snapshot and only outlines a unique visible row. |
| AI | The overlay could start a bill audit automatically. A wrong paise value could pass an integer-only check. | Explicit AI button, timeouts, narrower requests, decimal validation and rejection of translated number changes. Local scans never assign a risk score. |
| Audio and layout | Stale messages could reset controls. A fixed dock competed with short bills. | Cancel recording stops tracks. The bill and controls share the same scroll area. |

## Merchant verification

All fixtures were written for this test. No permitted captures from authenticated merchant checkouts were supplied. The host-specific selectors are experimental. Chrome loaded the unpacked extension against intercepted HTTPS requests in a disposable profile. Each fixture includes a product, variant, quantity, line total, struck price, subtotal, delivery, duplicate platform fee, unchecked tip, hidden total, saved-for-later section and payable amount.

| Store | Synthetic layout tested on 2026-12-26 | Result | Live checkout |
|---|---|---|---|
| Swiggy | Cart row with test ID, plus generic unit-price rows in the browser smoke test | Passed | Unverified |
| Blinkit | Basket row, cart drawer, fee update burst and order change | Passed | Unverified |
| Amazon India | List item and product title | Passed | Unverified |
| Flipkart | Indexed row and product link | Passed | Unverified |
| Zomato | Cart item and product name property | Passed | Unverified |
| Zepto | Cart item and name test IDs | Passed | Unverified |
| Myntra | Bag item and title | Passed | Unverified |

**Reader limits.** Only the top document is read. Closed shadow roots, cross-origin frames, non-text prices and unsupported labels may be missed. Identical label/amount rows collapse to one. Two genuinely identical fees can therefore appear as a difference. Quantity and unit price stay unknown without evidence. A new order on the same URL without a changed order ID or an empty cart may be indistinguishable from an update. No savings are attributed to live changes.

## Reproduction and results

Use the [setup instructions](../README.md#quick-start). The review used the existing Python environment in `backend/.venv` and Playwright 1.66.1 installed outside the checkout. Start the app on port 8000 before the browser tests.

| Command | Result |
|---|---|
| `python -m unittest discover -s tests` | 24 passed, including billing, API errors, silence, invalid WAV, mocked speech and amount checks |
| `python backend/test_sarvam.py` | Offline fixture passed, ₹465 items and ₹646 before removal, ₹571 after |
| `node --test tests/test_ledger.mjs` | 5 passed, including pause expiry, idempotence and resume |
| `node --check` on extension scripts, browser tests and extracted inline scripts | Passed |
| `node tests/branding.cjs` | Web fade started at 2,001 ms in the release run. Light/dark wordmark and favicon paths, skip, repeat and reduced motion passed at desktop 1× and phone 2× |
| `node tests/browser-smoke.cjs` | Mock messaging, settings, keyboard shortcut link, 320/360/390/430 px bills, short height, 200% CSS zoom overflow, demo, budget, late replies, silent WAV playback, fake mic cancellation, pause, resume and clear passed |
| `node tests/extension-integration.cjs` | Chrome for Testing with MV3, real toolbar action via CDP, side panel, worker stop/reconnect, two windows, navigation, tab closure, drawer, Show in store, icon decoding, settings, missing reader and overlay gating passed |
| `git diff --check` | Passed |

The Swiggy sample had ₹505 in items, ₹106 required and ₹75 pre-selected. Removing ₹75 once reduced ₹686 to ₹611, leaving ₹9 against a ₹620 budget. The separate no-product fixture reconciled ₹1,200.75 minus ₹10.50 to ₹1,190.25.

**Scope of verification.** The temporary Chrome profile exercised the missing-reader path on an inaccessible page and an unsupported origin. Manually revoking an individual merchant permission in Chrome remains unverified. The tests checked CSS zoom and keyboard input, without native browser zoom, VoiceOver or physical high-DPI toolbar inspection. Toolbar PNGs were decoded at 16, 48 and 128 pixels in each theme. The worker was explicitly stopped rather than waiting for idle suspension. The smoke test used synthetic audio and media devices. Live Sarvam quality, actual microphone hardware and real store markup remain unverified. Number checks validate numeric tokens and cannot establish linguistic accuracy.

**Language coverage.** Mocked English reasoning and transcription, Hindi audit and Tamil translation paths were exercised. Bulbul request and WAV response handling used fixtures for en-IN, hi-IN, ta-IN, mr-IN, bn-IN, te-IN, gu-IN, kn-IN, ml-IN, pa-IN and od-IN. No native language or live speech quality claims follow from these tests.

## Files

- Web and launch assets include `simulator/index.html`, `assets/playground.css`, `extension/branding/intro.js`, `extension/branding/intro.css`, the supplied `extension/icons/rukpay-wordmark-{light,dark}.png` and four new previews under `assets/screenshots/`.
- Extension changes cover `manifest.json`, `reader.js`, `background.js`, `content.js`, `overlay.css`, `sidepanel.html`, `sidepanel.css` and `sidepanel.js` inside `extension/`.
- Server and validation changes cover `backend/main.py`, `backend/billing.py`, `backend/sarvam_client.py` and `backend/Dockerfile`.
- Tests and documentation include `tests/test_api.py`, `tests/branding.cjs`, `tests/browser-smoke.cjs`, `tests/extension-integration.cjs`, `.github/workflows/ci.yml`, `README.md`, `docs/demo.md`, `docs/language-matrix.md` and this review. The pre-existing local `.gitignore` edit was preserved.

See the [60-second walkthrough](demo.md).
