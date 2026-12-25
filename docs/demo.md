# RukPay — 60-Second Demo & Recording Script

> **Important:** Clearly label all demo carts in the recording as **Simulated Demo Checkouts**. Do **not** substitute the launch splash animation (`rukpay-splash.mp4`) for a working product walkthrough.

## Pre-Recording Checklist
- Start backend locally or open the verified public deployment URL (do **not** invent a URL before deploying).
- Ensure `GET /ready` returns HTTP `200` (`"ready": true`) so all 4 Sarvam capabilities are live.
- Use **only synthetic simulator carts** (no real orders, bank pages, or personal recordings).
- Reset demo state via **Reset demo** so the ledger starts cleanly at `₹0 Demo saved · ₹0 Paused (2h) · 0 Scans`.

## Timed Sequence (0:00 – 1:00)

| Time | Action | Expected On-Screen Evidence |
| :--- | :--- | :--- |
| **0:00 – 0:06** | Load `/` (let `rukpay-splash.mp4` play & fade out, or click **Skip**) | Smooth fade into the **Swiggy** simulated cart (`₹505` items, `₹686` before, `₹75` pre-selected optional, `₹106` remaining, `₹611` revised) |
| **0:06 – 0:16** | Choose **Hindi / Hinglish** (or **Tamil** / **Gujarati**) → click **Run X-Ray Audit** | `sarvam-105b` returns structured risk explanation preserving exact numbers (`₹686`, `₹75`, `₹611`); `bulbul:v4-flash` plays spoken alert |
| **0:16 – 0:25** | Click **Translate Breakdown** | `sarvam-translate:v1` (or `mayura:v1` fallback flagged honestly) displays translated breakdown preserving exact digits |
| **0:25 – 0:36** | Enter `620` in **Budget Pause** → click **Check**; then test `600` | `620` shows removing `₹75` puts cart `₹9` under `₹620`; `600` shows `₹11` still over `₹600` |
| **0:36 – 0:46** | Click **Review Optional Add-Ons** → inspect preview → confirm **Remove ₹75** | Bill updates live: `₹686 → ₹611`, `Demo saved` becomes `₹75` (verified delta); clicking again does **not** double-credit |
| **0:46 – 0:54** | Record a short spoken explanation (or use the **typed box** fallback) | `saaras:v4` transcribes speech → `sarvam-105b` returns `ALLOW` or `SUGGESTED PAUSE` (silence returns neutral `NO_SPEECH / RETRY`) |
| **0:54 – 1:00** | Click **Start 2h Pause** → confirm | Voluntary pause reminder appears (`₹611`), tracked separately from `Demo saved` (`₹75`); clicking **Resume / Undo** restores cleanly |

## Required Evidence for Final Project Update
1. Verified public URL (or clear note if demoing locally).
2. Screen recording showing the live flow above (with simulated carts clearly labelled).
3. Table mapping each Sarvam product to code and output (`105B`, `Bulbul`, `Saaras`, `Translate/Mayura` as **1** product).
4. Current test output from `python -m unittest discover -s tests -v` and `node --test tests/test_ledger.mjs`.
5. Honest status note from [`docs/language-matrix.md`](language-matrix.md) separating mocked vs live-verified locales.
