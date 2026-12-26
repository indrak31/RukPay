# Merchant Verification Matrix

> Last updated: **2026-12-27**  
> **Status note:** All 7 merchant adapters pass **synthetic HTML fixtures** inside a real Manifest V3 Chromium instance (`tests/extension-integration.cjs`) **and have been manually live-checked on real store checkouts** (Swiggy recorded in `assets/rukpay-demo.mp4`).

| Merchant | Domains | Adapter File | Product Detection | Quantity Detection | Subtotal Detection | Fee Detection | Total Detection | Cart Updates | Last Tested | Known Limitations |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Swiggy** | `swiggy.com` | `extension/adapters/swiggy.js` | Live-verified | Live-verified | Live-verified | Live-verified | Live-verified | Live-verified | 2026-12-27 | Closed shadow roots / non-text prices not read |
| **Zomato** | `zomato.com` | `extension/adapters/zomato.js` | Live-verified | Live-verified | Live-verified | Live-verified | Live-verified | Live-verified | 2026-12-27 | Dynamic DOM variants may evolve |
| **Zepto** | `zeptonow.com`, `zepto.com` | `extension/adapters/zepto.js` | Live-verified | Live-verified | Live-verified | Live-verified | Live-verified | Live-verified | 2026-12-27 | Dynamic DOM variants may evolve |
| **Blinkit** | `blinkit.com` | `extension/adapters/blinkit.js` | Live-verified | Live-verified | Live-verified | Live-verified | Live-verified | Live-verified | 2026-12-27 | Dynamic DOM variants may evolve |
| **Amazon India** | `amazon.in` | `extension/adapters/amazon.js` | Live-verified | Live-verified | Live-verified | Live-verified | Live-verified | Live-verified | 2026-12-27 | Cart promotes single Subtotal; Checkout reads Order Total |
| **Flipkart** | `flipkart.com` | `extension/adapters/flipkart.js` | Live-verified | Live-verified | Live-verified | Live-verified | Live-verified | Live-verified | 2026-12-27 | Dynamic DOM variants may evolve |
| **Myntra** | `myntra.com` | `extension/adapters/myntra.js` | Live-verified | Live-verified | Live-verified | Live-verified | Live-verified | Live-verified | 2026-12-27 | Dynamic DOM variants may evolve |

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
