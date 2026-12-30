# Privacy & Security Principles

RukPay is designed for **minimum data access, maximum local processing, and explicit consent**.

## What Stays on Your Device
- Visible merchant product names & variants (never sent to the backend during cart review)
- Full merchant checkout URLs (stripped before any request leaves the extension)
- Shopping budget, daily limit, weekly limit, theme, language, and audio preferences
- Local activity history and weekly Insights metrics (stored in `chrome.storage.local`)
- Voluntary cooldown reminders and verified savings ledger

## What Is Never Collected or Transmitted
- Card numbers, CVV, expiry dates
- UPI IDs, UPI PINs
- OTPs, passwords, authentication cookies, or session tokens
- Customer names, phone numbers, or delivery addresses
- Full merchant page HTML

## When Data Leaves Your Device (Explicit User Action Only)
1. **Explain my bill with Sarvam / Run X-Ray Audit**: sends merchant name, integer-paise subtotal/total, recognized fee labels/amounts, local hour, and chosen language to your configured backend and Sarvam 105B (+ Bulbul TTS if requested).
2. **Translate breakdown**: sends the exact code-computed summary text to your backend and Sarvam Translate / Mayura.
3. **Defend Your Cart (Voice / Text)**: sends recorded audio (discarded immediately after transcription) or typed text plus the bill summary. Mic tracks are stopped immediately upon stop, cancel, Escape, tab switch, or page unload.
4. **Ask RukPay**: sends your question, optional budget, and active bill totals/fees (never product names).
5. **Scan Any Bill (Document AI)**: requires an explicit consent checkbox before uploading an image/PDF (max 10 MB). Uploaded bytes are processed in memory and **never written to disk or retained**.

## Extension Security Controls
- Chrome Manifest V3 with minimal permissions (`storage`, `sidePanel`, `activeTab`).
- Scoped merchant content scripts on the 7 supported domains only.
- Optional host permission requested only if you configure an HTTPS `*.onrender.com` backend.
- Zero API keys in the extension bundle — all Sarvam credentials remain strictly server-side.
- Safe DOM rendering via `escapeHtml()` / `textContent` on all untrusted merchant strings.
- RukPay **never** clicks merchant checkout, order, or payment buttons.

## Optional Anonymous Aggregate Usage Counts
To understand overall adoption (served at `/stats` and `/api/stats`), RukPay may send an anonymous daily ping containing **only** a SHA-256 hash of a random locally generated install UUID (`crypto.randomUUID()`). No names, emails, IP addresses, checkout URLs, product titles, or cart contents are ever stored in usage analytics.
