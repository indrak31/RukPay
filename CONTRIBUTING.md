# Contributing to RukPay

Thanks for helping make online checkouts more transparent across India!

## Ways to Contribute

- **Fix a merchant layout:** Stores like Swiggy, Zomato, Amazon India, Flipkart, Myntra, Zepto, and Blinkit change their checkout DOM frequently. Use the **Merchant layout issue** template or open a PR updating `extension/adapters/` or `extension/services/cart-reader.js`.
- **Add tests:** Cover fee classification, multi-price cards, ledger logic, or API validation in `tests/`.
- **Improve translations & docs:** Keep language notes honest in `docs/language-matrix.md` and `docs/sarvam-integrations.md`.
- **Report bugs or propose features:** Open an issue using the templates in `.github/ISSUE_TEMPLATE/`.

## Local Setup

### 1. Backend (optional if testing UI against `https://rukpay.onrender.com`)

```bash
python -m venv backend/.venv
# Windows: backend\.venv\Scripts\activate
# macOS/Linux: source backend/.venv/bin/activate
python -m pip install -r backend/requirements.txt
cp backend/.env.example backend/.env   # Add your SARVAM_API_KEY (never commit .env!)
python backend/main.py
```

### 2. Chrome Extension

1. Open `chrome://extensions` in desktop Chrome and enable **Developer mode**.
2. Click **Load unpacked** and select `extension/`.
3. To test against a local backend, switch **Settings → Backend API URL** to `http://localhost:8000`.

## Running Checks (Matches CI)

Before opening a pull request, run:

```bash
# Python unit, billing & API tests (no API keys required)
python -m unittest discover -s tests -v

# Opt-in smoke fixture check (no credits spent)
python backend/test_sarvam.py

# Node ledger, fee classifier, diff, budget & merchant tests
node --test tests/test_ledger.mjs tests/test_services.mjs

# Syntax-check extension JS
node --check extension/ledger.js
node --check extension/background.js
node --check extension/content.js
node --check extension/reader.js
node --check extension/agent-overlay.js
node --check extension/sidepanel.js
node --check extension/mic-permission.js
```

## Non-Negotiable Project Rules

- **LLMs never do money math:** Keep totals, subtotals, taxes, fees, discounts, and differences strictly in deterministic **integer paise** (`backend/billing.py` and `extension/services/`).
- **No fabricated data:** Never hardcode fake prices, fake URLs, or unverified savings estimates. Deal Radar links must remain citation-verified.
- **Read-only by design:** RukPay never clicks merchant payment, checkout, or order buttons, and never bypasses CAPTCHAs or login walls.
- **Privacy & secrets:** Never commit `backend/.env`, API keys, tokens, full page HTML, or personal order details. Redact screenshots of carts before attaching them to issues or PRs.
- **Honest status labeling:** Distinguish `MOCK-TESTED`, `AUTH-VERIFIED`, and `LIVE-VERIFIED` clearly in docs and PR descriptions.

## Pull Request Workflow

1. Fork the repo and create a focused branch (e.g., `fix/flipkart-fee-dedupe`).
2. Make minimal, well-scoped changes.
3. Add or update unit tests for any logic fix.
4. Run the checks listed above and fill out the PR template checklist.
5. Push your branch and open a pull request against `main`.

## Code of Conduct

All contributors are expected to follow our [Code of Conduct](CODE_OF_CONDUCT.md).
