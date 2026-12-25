import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const Ledger = require("../extension/ledger.js");

test("migrates v1 vault without deleting user history", () => {
  const now = 1_700_000_000_000;
  const v1 = {
    junkSavedInr: 120,
    impulseFrozenInr: 500,
    interceptCount: 4,
    frozenCarts: [
      { merchant: "Swiggy", amount: 611, createdAt: now - 1000, unlockAt: now + 60_000 },
      { merchant: "Amazon", amount: 900, createdAt: now - 9_000_000, unlockAt: now - 1000 }
    ]
  };
  const v2 = Ledger.migrateLedger(v1, now);
  assert.equal(v2.schemaVersion, 2);
  assert.equal(v2.interceptCount, 4);
  assert.equal(v2.estimatedUnverifiedPaise, 12000);
  assert.equal(v2.verifiedSavedPaise, 0);
  assert.equal(v2.activePauses.length, 1);
  assert.equal(v2.activePauses[0].amountPaise, 61100);
  assert.equal(v2.pauseHistory.length, 1);
  assert.equal(v2.pauseHistory[0].status, "expired");
});

test("deduplicates verified savings and separates simulator from live", () => {
  const now = 1_700_000_000_000;
  let v = Ledger.emptyLedger();
  const r1 = Ledger.recordVerifiedSaving(v, {
    actionId: "strip:cart-1:68600:tip",
    cartId: "cart-1",
    amountPaise: 7500,
    merchant: "Swiggy",
    source: "simulator"
  }, now);
  assert.equal(r1.recorded, true);

  // Duplicate event is ignored
  const r2 = Ledger.recordVerifiedSaving(r1.vault, {
    actionId: "strip:cart-1:68600:tip",
    cartId: "cart-1",
    amountPaise: 7500,
    merchant: "Swiggy",
    source: "simulator"
  }, now + 500);
  assert.equal(r2.recorded, false);
  assert.equal(r2.reason, "duplicate");

  // Live verified saving tracked separately from simulator
  const r3 = Ledger.recordVerifiedSaving(r2.vault, {
    actionId: "strip:live-2:50000:tip",
    cartId: "live-2",
    amountPaise: 2000,
    merchant: "Blinkit",
    source: "live_merchant"
  }, now + 1000);
  const totals = Ledger.getActiveTotals(r3.vault, now + 1000);
  assert.equal(totals.simVerifiedSavedPaise, 7500);
  assert.equal(totals.liveVerifiedSavedPaise, 2000);
  assert.equal(totals.verifiedSavedPaise, 9500);
});

test("unverified estimates never count toward verified savings", () => {
  const now = 1_700_000_000_000;
  const r = Ledger.recordUnverifiedEstimate(Ledger.emptyLedger(), {
    actionId: "est:1",
    cartId: "cart-1",
    amountPaise: 5000,
    merchant: "Swiggy",
    source: "live_merchant"
  }, now);
  const totals = Ledger.getActiveTotals(r.vault, now);
  assert.equal(totals.verifiedSavedPaise, 0);
  assert.equal(totals.estimatedUnverifiedPaise, 5000);
});

test("duplicate pause calls for same ₹611 cart leave one active pause and expiry never inflates savings", () => {
  const t0 = 1_700_000_000_000;
  const cartId = Ledger.makeStableCartId({
    merchant: "Swiggy",
    items: [{ name: "Paneer", price: 365, qty: 1 }, { name: "Coffee", price: 140, qty: 1 }],
    source: "simulator"
  });
  const first = Ledger.startVoluntaryPause(Ledger.emptyLedger(), {
    cartId,
    amountPaise: 61100,
    merchant: "Swiggy",
    source: "simulator"
  }, t0);
  assert.equal(first.started, true);

  const second = Ledger.startVoluntaryPause(first.vault, {
    cartId,
    amountPaise: 61100,
    merchant: "Swiggy",
    source: "simulator"
  }, t0 + 10_000);
  assert.equal(second.started, false);
  assert.equal(second.reason, "already_paused");

  let totals = Ledger.getActiveTotals(second.vault, t0 + 10_000);
  assert.equal(totals.activePauseCount, 1);
  assert.equal(totals.activePausedPaise, 61100);
  assert.equal(totals.verifiedSavedPaise, 0);

  // Advance fake clock past 2 hours
  const afterExpiry = t0 + Ledger.PAUSE_DURATION_MS + 1;
  totals = Ledger.getActiveTotals(second.vault, afterExpiry);
  assert.equal(totals.activePauseCount, 0);
  assert.equal(totals.activePausedPaise, 0);
  assert.equal(totals.verifiedSavedPaise, 0); // MUST stay zero!
  const migrated = Ledger.migrateLedger(second.vault, afterExpiry);
  assert.equal(migrated.pauseHistory[0].status, "expired");
});

test("resume cancels active pause cleanly", () => {
  const t0 = 1_700_000_000_000;
  const started = Ledger.startVoluntaryPause(Ledger.emptyLedger(), {
    cartId: "cart-x",
    amountPaise: 29400,
    merchant: "Blinkit",
    source: "simulator"
  }, t0);
  const resumed = Ledger.resumeVoluntaryPause(started.vault, "cart-x", t0 + 5000);
  assert.equal(resumed.resumed, true);
  assert.equal(resumed.vault.activePauses.length, 0);
  assert.equal(resumed.vault.pauseHistory[0].status, "resumed");
});
