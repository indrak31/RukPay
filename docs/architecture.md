# RukPay Architecture (v0.4.0)

RukPay follows a strict **local-first, deterministic-math-first** architecture. Financial calculations are computed in integer paise on the client and server — Sarvam AI is never permitted to override or invent monetary amounts.

## System Diagram

```mermaid
flowchart LR
  subgraph Store["Active Merchant Tab (MV3 Isolated World)"]
    A["adapters/*.js<br/>(Swiggy, Blinkit, Zepto, Zomato, Amazon, Flipkart, Myntra, Generic)"]
    CR["services/cart-reader.js + reader.js<br/>MutationObserver, SPA nav, Show in store"]
    A --> CR
  end

  subgraph Ext["Chrome Extension Side Panel & Service Worker"]
    BG["background.js + ledger.js<br/>(Tab isolation, cooldowns, storage lock)"]
    SP["sidepanel.html / sidepanel.js<br/>(7-state machine, Bill X-Ray, Insights, Ask, Scan)"]
    SVC["services/{budget-engine,fee-classifier,cart-diff,storage,api-client}.js"]
    CR <-->|"Port: rukpay-bill"| SP
    SP <--> BG
    SP --> SVC
  end

  subgraph API["FastAPI Backend (backend/)"]
    MAIN["main.py<br/>(/health, /ready, /api/*)"]
    BILL["billing.py<br/>(Integer paise engine + receipt parser)"]
    SC["sarvam_client.py<br/>(Key failover + strict JSON/WAV/amount guards)"]
    MAIN --> BILL
    MAIN --> SC
  end

  subgraph Sarvam["Sarvam AI Cloud"]
    S1["Sarvam 105B<br/>(/v2/chat/completions)"]
    S2["Bulbul TTS<br/>(/text-to-speech)"]
    S3["Saaras STT<br/>(/speech-to-text)"]
    S4["Translate / Mayura<br/>(/translate)"]
    S5["Document AI<br/>(/doc-ai/v1/job/parse)"]
    S6["Voice Agents (Samvaad)<br/>(Optional workspace hook)"]
  end

  SP -->|"Explicit user action only"| MAIN
  SC --> S1
  SC --> S2
  SC --> S3
  SC --> S4
  SC --> S5
  SC -.-> S6
```

## Extension State Machine

1. **Unsupported website** — Shows site status, shopping budget, language, supported store shortcuts, Ask RukPay, Scan a Bill, and sample demo link (when local/demo server is up).
2. **Merchant detected (`merchant_browsing`)** — Recognizes the active store (e.g. Swiggy), displays budget, watches automatically for cart/checkout visibility.
3. **Product browsing (`product_browsing`)** — Extracts visible product name & price (never guesses), compares directly against remaining shopping/daily budget.
4. **Cart detected (`cart_detected`)** — Shows items, variants, quantities, unit/line prices, subtotal, charges, total, budget bar, and *What changed?* diff.
5. **Checkout detected (`checkout_detected`)** — Automatically activates **Bill X-Ray** with categorized fees, *Show in store*, *Translate*, voluntary cooldowns (`15m`–`24h`), *Defend Your Cart*, and audio controls.
6. **Incomplete checkout (`incomplete_checkout`)** — Explains exactly what could not be verified, shows merchant-specific expand-bill instructions, refresh, screenshot upload, and manual entry.
7. **Backend unavailable** (orthogonal) — Local DOM reading, integer-paise arithmetic, budget checks, *What changed?*, and manual bill entry continue functioning offline.

## Key Modules

| Layer | Path | Purpose |
| :--- | :--- | :--- |
| Merchant adapters | `extension/adapters/*.js` | Semantic DOM hints & product-browsing selectors per store |
| Shared services | `extension/services/*.js` | Fee classification, cart diff, budget engine, storage helpers, API client, cart reader |
| Ledger & cooldowns | `extension/ledger.js` | Integer-paise vault, v1 migration, duplicate-savings prevention, `15m–24h` pauses |
| Content orchestrator | `extension/reader.js` | Debounced MutationObserver, SPA navigation, *Show in store* highlight |
| Side panel UI | `extension/sidepanel.{html,css,js}` | State machine, Insights tab, Ask RukPay drawer, Scan Any Bill drawer, Settings |
| Service worker | `extension/background.js` | Tab isolation, serialized storage lock, 16/32/48/128px themed toolbar icon |
| Deterministic billing | `backend/billing.py` | Integer-paise breakdown, amount verification, Document AI draft parser |
| Sarvam client | `backend/sarvam_client.py` | Key failover, strict JSON/WAV/numeric guards, async Document AI polling |
| Web demo & landing | `simulator/index.html`, `assets/playground.css` | Product landing page + clearly labelled interactive Demo Mode |
