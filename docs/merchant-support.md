# Merchant Verification Matrix

> Last updated: **2026-12-26**  
> **Important:** All merchant adapters are tested against **synthetic HTML fixtures** inside a real Manifest V3 Chromium instance (`tests/extension-integration.cjs`). No authenticated live merchant checkout captures were supplied, so live checkout compatibility is honestly marked **Unverified**.

| Merchant | Domains | Adapter File | Product Detection | Quantity Detection | Subtotal Detection | Fee Detection | Total Detection | Cart Updates | Last Tested (Synthetic) | Known Limitations |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Swiggy** | `swiggy.com` | `extension/adapters/swiggy.js` | Synthetic pass | Synthetic pass | Synthetic pass | Synthetic pass | Synthetic pass | Synthetic pass | 2026-12-26 | Live checkout unverified; closed shadow roots / non-text prices not read |
| **Blinkit** | `blinkit.com` | `extension/adapters/blinkit.js` | Synthetic pass | Synthetic pass | Synthetic pass | Synthetic pass | Synthetic pass | Synthetic pass (incl. drawer & burst) | 2026-12-26 | Live checkout unverified |
| **Zepto** | `zeptonow.com`, `zepto.com` | `extension/adapters/zepto.js` | Synthetic pass | Synthetic pass | Synthetic pass | Synthetic pass | Synthetic pass | Synthetic pass | 2026-12-26 | Live checkout unverified |
| **Zomato** | `zomato.com` | `extension/adapters/zomato.js` | Synthetic pass | Synthetic pass | Synthetic pass | Synthetic pass | Synthetic pass | Synthetic pass | 2026-12-26 | Live checkout unverified |
| **Amazon India** | `amazon.in` | `extension/adapters/amazon.js` | Synthetic pass | Synthetic pass | Synthetic pass | Synthetic pass | Synthetic pass | Synthetic pass | 2026-12-26 | Live checkout unverified |
| **Flipkart** | `flipkart.com` | `extension/adapters/flipkart.js` | Synthetic pass | Synthetic pass | Synthetic pass | Synthetic pass | Synthetic pass | Synthetic pass | 2026-12-26 | Live checkout unverified |
| **Myntra** | `myntra.com` | `extension/adapters/myntra.js` | Synthetic pass | Synthetic pass | Synthetic pass | Synthetic pass | Synthetic pass | Synthetic pass | 2026-12-26 | Live checkout unverified |

## Explicit Reader Exclusions

The shared reader (`extension/adapters/base.js` + `extension/services/cart-reader.js`) explicitly excludes:
- Recommended / upsell products
- Sponsored results / advertisements
- Saved-for-later sections
- Hidden DOM duplicates (`hidden`, `aria-hidden="true"`, `inert`, `display:none`, zero client rects)
- Struck-out prices (`<s>`, `<del>`, `line-through`)
- Unchecked optional add-on checkboxes (`:not(:checked)`, `aria-checked="false"`)
- Payment offer banners

When a checkout cannot be verified cleanly (multiple conflicting totals or missing payable total), RukPay enters **State 6 — Incomplete checkout** and provides *Refresh*, merchant-specific expand-bill instructions, *Upload screenshot*, and *Manual bill entry*.
