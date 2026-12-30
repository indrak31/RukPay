# Security Policy

## Supported Versions

Only the latest code on the `main` branch and the active deployment at `https://rukpay.onrender.com` receive security updates.

| Version | Supported |
| :--- | :--- |
| `main` (`0.5.x`) | Yes |
| Older commits / tags | No |

## Reporting a Vulnerability

**Please do not open a public GitHub issue for security vulnerabilities.**

Instead, report vulnerabilities privately through:

- **GitHub Private Vulnerability Reporting:** [github.com/indrak31/RukPay/security/advisories/new](https://github.com/indrak31/RukPay/security/advisories/new)

Please include:

- A short description of the issue and potential impact
- Steps or a minimal proof of concept to reproduce it
- Any suggested fix or mitigation (optional)

We aim to acknowledge reports within **72 hours** and share a fix or mitigation plan once reproduced.

## Security Design Summary

- **No client-side API keys:** All Sarvam AI credentials remain strictly server-side (environment variables / gitignored `backend/.env`).
- **No payment or credential collection:** RukPay never reads or stores card numbers, CVV, UPI PINs, OTPs, passwords, cookies, or session tokens.
- **Read-only Chrome extension (MV3):** Never places orders, modifies merchant checkboxes, or clicks checkout/payment buttons.
- **In-memory receipt scanning:** Document AI uploads are bounded and processed without writing user receipts to disk.
- **Safe DOM rendering & link checks:** Untrusted merchant strings are escaped; Deal Radar renders only verified `https://` links from allowlisted Indian store domains.

See [`docs/privacy.md`](docs/privacy.md) for the full privacy and security overview.

## Out of Scope

- Rate limits or cold-start delays on the Render free tier
- Third-party merchant DOM changes that break parsing without creating a security vulnerability (use the **Merchant layout issue** template instead)
- Issues requiring physical access to the user's unlocked device or browser profile
