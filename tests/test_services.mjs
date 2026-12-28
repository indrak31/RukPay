import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const FeeClassifier = require("../extension/services/fee-classifier.js");
const CartDiff = require("../extension/services/cart-diff.js");
const Budget = require("../extension/services/budget-engine.js");
const Storage = require("../extension/services/storage.js");
const Ledger = require("../extension/ledger.js");
const Adapters = require("../extension/adapters/base.js");
const CartReader = require("../extension/services/cart-reader.js");

test("fee classifier distinguishes mandatory, tax, optional, and discount", () => {
  assert.equal(FeeClassifier.classifyFee("Platform fee", 1200).category, "required_charge");
  assert.equal(FeeClassifier.classifyFee("Platform fee", 1200).insightType, "platform");
  assert.equal(FeeClassifier.classifyFee("Rain & surge", 4900).insightType, "delivery");
  assert.equal(FeeClassifier.classifyFee("GST", 1800).category, "tax");
  assert.equal(FeeClassifier.classifyFee("Delivery partner tip", 5000).category, "optional_addon");
  const disc = FeeClassifier.classifyFee("Coupon SAVE50", 5000);
  assert.equal(disc.category, "discount");
  assert.equal(disc.signedPaise, -5000);
});

test("cart diff separates fee hikes, coupon discounts, and qty changes", () => {
  const prev = {
    items: [{ name: "Biryani", variant: "Half", qty: 1, price: 25000, kind: "line" }],
    fees: [{ label: "Delivery fee", amount_paise: 3000 }],
    total: 28000,
  };
  const next = {
    items: [{ name: "Biryani", variant: "Half", qty: 2, price: 50000, kind: "line" }],
    fees: [
      { label: "Delivery fee", amount_paise: 5000 },
      { label: "Coupon", amount_paise: -1000 },
    ],
    total: 54000,
  };
  const diff = CartDiff.diffBills(prev, next);
  assert.equal(diff.netPaise, 26000);
  assert.ok(diff.notes.some((n) => n.includes("quantity 1 → 2")));
  assert.ok(diff.notes.some((n) => n.includes("Delivery fee +₹20")));
  assert.ok(diff.notes.some((n) => n.includes("Coupon −₹10")));
});

test("budget engine computes exact paise fits and percentages", () => {
  const ev = Budget.evaluateBudget({ totalPaise: 68600, removablePaise: 7500, limitPaise: 62000 });
  assert.equal(ev.underBefore, false);
  assert.equal(ev.removalBringsUnder, true);
  assert.equal(ev.deltaAfterPaise, 900);

  const fit = Budget.evaluateProductFit({ pricePaise: 35000, shoppingBudgetPaise: 50000 });
  assert.equal(fit.fitsShoppingBudget, true);
  assert.equal(fit.shoppingRemainingPaise, 15000);
});

test("storage detects all 7 supported merchant domains and rejects others", () => {
  assert.equal(Storage.detectMerchantFromUrl("https://www.swiggy.com/checkout"), "Swiggy");
  assert.equal(Storage.detectMerchantFromUrl("https://blinkit.com/cart"), "Blinkit");
  assert.equal(Storage.detectMerchantFromUrl("https://www.zeptonow.com/pn/milk"), "Zepto");
  assert.equal(Storage.detectMerchantFromUrl("https://www.zepto.com/cart"), "Zepto");
  assert.equal(Storage.detectMerchantFromUrl("https://www.zomato.com/ncr"), "Zomato");
  assert.equal(Storage.detectMerchantFromUrl("https://www.amazon.in/gp/cart"), "Amazon");
  assert.equal(Storage.detectMerchantFromUrl("https://www.flipkart.com/viewcart"), "Flipkart");
  assert.equal(Storage.detectMerchantFromUrl("https://www.myntra.com/checkout/cart"), "Myntra");
  assert.equal(Storage.detectMerchantFromUrl("https://example.com/shop"), null);
});

test("ledger supports 15m, 30m, 1h, 2h, and 24h pause presets without inflating savings", () => {
  const t0 = 1_700_000_000_000;
  for (const [label, ms] of Object.entries(Ledger.PAUSE_PRESETS_MS)) {
    const out = Ledger.startVoluntaryPause(
      Ledger.emptyLedger(),
      { cartId: `c-${label}`, amountPaise: 50000, merchant: "Swiggy", durationMs: ms },
      t0,
    );
    assert.equal(out.started, true);
    assert.equal(out.pause.unlockAt, t0 + ms);
    const after = Ledger.getActiveTotals(out.vault, t0 + ms + 1);
    assert.equal(after.activePauseCount, 0);
    assert.equal(after.verifiedSavedPaise, 0);
  }
});

test("fee classifier matches Flipkart Fees, Protect Promise Fee, and Secured Packaging Fee", () => {
  for (const label of ["Fees", "Fee", "Protect Promise Fee", "Secured Packaging Fee", "Platform Fee", "Marketplace Fee", "Pay on Delivery Fee", "Total Discount", "Discount on MRP", "Coupon Discount", "Bank Discount", "Instant Discount"]) {
    assert.equal(FeeClassifier.FEE_LINE_RE.test(label), true, `Expected FEE_LINE_RE to match '${label}'`);
  }
  assert.equal(FeeClassifier.FEE_LINE_RE.test("Delivery by Jan 1, Fri"), false);
});

test("expanded Indian stores resolve and compare peer carts by item & category", () => {
  assert.equal(Storage.detectMerchantFromUrl("https://pizzaonline.dominos.co.in/menu"), "Domino's");
  assert.equal(Storage.detectMerchantFromUrl("https://www.bigbasket.com/basket/"), "BigBasket");
  assert.equal(Storage.detectMerchantFromUrl("https://www.nykaa.com/checkout"), "Nykaa");
  assert.equal(Storage.detectMerchantFromUrl("https://www.1mg.com/cart"), "Tata 1mg");
  assert.equal(Storage.detectMerchantFromUrl("https://in.bookmyshow.com/"), "BookMyShow");
  // Every STORE_URLS brand must exist in STORE_CATEGORIES (used by LOCAL_REVIEW allowlist)
  for (const brand of Object.keys(Storage.STORE_URLS)) {
    assert.ok(Storage.STORE_CATEGORIES[brand], `Missing STORE_CATEGORIES entry for '${brand}'`);
  }
  assert.ok(Storage.scoreItemMatch("McSpicy Paneer Burger (1 pc)", "McSpicy Paneer") >= 0.55);
  const peers = Storage.findBestPeerComparisons(
    { merchant: "Swiggy", items: [{ name: "McSpicy Paneer Burger" }] },
    [
      { tabId: 2, merchant: "Zomato", total_paise: 24900, capturedAt: Date.now(), itemNames: ["McSpicy Paneer"] },
      { tabId: 3, merchant: "BigBasket", total_paise: 12000, capturedAt: Date.now(), itemNames: ["Milk"] },
    ],
    29900,
    2,
  );
  assert.equal(peers.length, 1);
  assert.equal(peers[0].merchant, "Zomato");
  assert.equal(peers[0].cheaper, true);
  assert.equal(peers[0].diffPaise, 5000);
  assert.equal(peers[0].itemMatched, true);
  assert.ok(Storage.getComparePeers("Swiggy", "Paneer", 3).length >= 2);
});

test("Flipkart multi-price card picker skips fees, MRP, and warranty add-ons; plural discounts match", () => {
  // Exact screenshot card text when ₹3,990 IS excluded vs NOT excluded by line-through
  assert.equal(
    CartReader.pickPrimaryCardPrice(
      "boAt Airdopes 141 Gen 2 Active Black ↓ 72% ₹1,099 + ₹19 Protect Promise Fee Qty: 1 Save for later Remove",
      Adapters,
    ),
    109900,
  );
  assert.equal(
    CartReader.pickPrimaryCardPrice(
      "boAt Airdopes 141 Gen 2 Active Black ↓ 72% ₹3,990 ₹1,099 + ₹19 Protect Promise Fee Qty: 1 Save for later Remove",
      Adapters,
    ),
    109900,
  );
  // Does not skip valid selling price when "Free delivery" or "+ ₹19 Protect Promise Fee" follows
  assert.equal(CartReader.pickPrimaryCardPrice("boAt ₹1,099 Free delivery ₹40 delivery fee", Adapters), 109900);
  // Skips EMI, Save ₹500, and Extended Warranty add-on prices
  assert.equal(CartReader.pickPrimaryCardPrice("Headphones ₹1,099 ₹366/mo EMI Save ₹500 ₹139 Extended Warranty", Adapters), 109900);

  for (const label of ["Discounts", "Total Discounts", "Seller Discount", "Price Discount", "Savings", "Total Savings"]) {
    assert.equal(FeeClassifier.FEE_LINE_RE.test(label), true, `Expected FEE_LINE_RE to match '${label}'`);
  }
});
