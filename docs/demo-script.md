# RukPay — 60–90 Second Demo Script

**Track:** Save More Money · **Tagline:** *Pause before you pay.*

---

## 0:00–0:10 — Hook
- **Screen:** Chrome with a Swiggy/Blinkit checkout visible, or RukPay homepage (`/`).
- **Say:** *"Every late-night order quietly stacks platform fees, surge charges, packaging, and pre-ticked add-ons. RukPay sits inside your Chrome side panel so you pause with real numbers before you pay."*

## 0:10–0:25 — Live Merchant Detection & Bill X-Ray
- **Screen:** Open RukPay side panel (2-second splash animates cleanly, or skips on click).
- **Show:** Status drawer showing separate indicators (Website, Cart reader, Backend, Sarvam AI, Mic). Switch to the cart — Bill X-Ray shows items, mandatory charges, optional extras, and *What changed?* diff. Click **Show in store** to highlight a fee row without clicking Pay.

## 0:25–0:42 — Deterministic Math + Sarvam 105B + Translate + Bulbul
- **Screen:** Enter a ₹620 budget on the ₹686 Swiggy demo cart (`/#demo`).
- **Show:** Notice how RukPay computes in **integer paise**: removing ₹75 in pre-selected optional add-ons drops ₹686 → ₹611 (₹9 under budget!).
- **Click:** **Explain my bill with Sarvam** (105B), **Translate Breakdown** into Hindi/Marathi/Tamil (amount-locked verification), and **Play Voice Alert** (Bulbul TTS).

## 0:42–0:58 — Defend Your Cart (Saaras v4) + Ask RukPay
- **Screen:** Click **Tap to speak** (or use typed fallback): *"I just finished a late shift and need dinner."*
- **Show:** Saaras v4 transcribes Hinglish/English, Sarvam 105B gives a fair, non-judgemental verdict (`ALLOW` or `SUGGESTED PAUSE`), or set a voluntary cooldown (`15m–24h`) tracked strictly separately from verified savings.

## 0:58–1:15 — Scan Any Bill (Document AI) & Insights
- **Screen:** Open **Scan a bill** → upload a receipt screenshot with explicit consent → show extracted breakdown & math verification badge. Briefly switch to the **Insights** tab to show local weekly spend, fee breakdown, and late-night activity.

## 1:15–1:25 — Close
- **Screen:** Privacy footer + GitHub repo.
- **Say:** *"Zero card data, zero fake savings, exact paise math, powered by Sarvam AI across 11 Indian locales. RukPay — pause before you pay."*
