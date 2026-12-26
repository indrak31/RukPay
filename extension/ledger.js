/**
 * RukPay shared paise ledger & cooldown state machine.
 * Works in Chrome MV3 service workers (importScripts), browser pages (<script>),
 * and Node.js automated tests (module.exports).
 *
 * Design guarantees:
 *   - Integer paise internally
 *   - Verified savings separated from unverified estimates and voluntary pauses
 *   - Simulated activity kept distinct from live merchant activity
 *   - Idempotent deduplication by stable cartId / actionId
 *   - Voluntary 2h pause expires to history ONLY (never inflates savings)
 */
(function (root) {
  "use strict";

  const PAUSE_DURATION_MS = 2 * 60 * 60 * 1000;
  const PAUSE_PRESETS_MS = {
    "15m": 15 * 60 * 1000,
    "30m": 30 * 60 * 1000,
    "1h": 60 * 60 * 1000,
    "2h": 2 * 60 * 60 * 1000,
    "24h": 24 * 60 * 60 * 1000,
  };

  function toIntPaise(val) {
    const n = Number(val);
    if (!Number.isFinite(n)) return 0;
    return Math.round(n);
  }

  function rupeesToPaise(val) {
    const n = Number(val);
    if (!Number.isFinite(n)) return 0;
    return Math.round(n * 100);
  }

  function emptyLedger() {
    return {
      schemaVersion: 2,
      verifiedSavedPaise: 0,
      liveVerifiedSavedPaise: 0,
      simVerifiedSavedPaise: 0,
      estimatedUnverifiedPaise: 0,
      interceptCount: 0,
      events: [],
      seenActionIds: {},
      activePauses: [],
      pauseHistory: [],
      // Legacy UI display mirrors computed from above
      junkSavedInr: 0,
      impulseFrozenInr: 0,
      frozenCarts: []
    };
  }

  function migrateLedger(raw, now = Date.now()) {
    if (!raw || typeof raw !== "object") return emptyLedger();
    if (raw.schemaVersion === 2) {
      const next = {
        ...emptyLedger(),
        ...raw,
        events: Array.isArray(raw.events) ? raw.events.slice(0, 200) : [],
        seenActionIds: raw.seenActionIds && typeof raw.seenActionIds === "object" ? { ...raw.seenActionIds } : {},
        activePauses: Array.isArray(raw.activePauses) ? raw.activePauses.map((p) => ({ ...p })) : [],
        pauseHistory: Array.isArray(raw.pauseHistory) ? raw.pauseHistory.map((p) => ({ ...p })) : []
      };
      return syncMirrors(pruneExpiredPauses(next, now));
    }

    // Migrate v1 vault without deleting user history
    const next = emptyLedger();
    const oldJunkInr = Number(raw.junkSavedInr ?? raw.junk ?? 0) || 0;
    if (oldJunkInr > 0) {
      // Preserve legacy total separately as unverified migrated history
      next.estimatedUnverifiedPaise = rupeesToPaise(oldJunkInr);
      next.events.push({
        actionId: "legacy-v1-migration",
        cartId: "legacy",
        kind: "legacy_migrated",
        amountPaise: rupeesToPaise(oldJunkInr),
        source: "migrated_v1",
        merchant: "Migrated history",
        note: "Preserved from v1 storage (unverified legacy total)",
        ts: now
      });
      next.seenActionIds["legacy-v1-migration"] = now;
    }
    next.interceptCount = Math.max(0, Math.round(Number(raw.interceptCount ?? raw.count ?? 0) || 0));

    const oldFrozen = Array.isArray(raw.frozenCarts) ? raw.frozenCarts : [];
    for (let i = 0; i < oldFrozen.length; i++) {
      const fc = oldFrozen[i];
      if (!fc) continue;
      const amtPaise = fc.amountPaise != null ? toIntPaise(fc.amountPaise) : rupeesToPaise(fc.amount || 0);
      const unlockAt = Number(fc.unlockAt || 0) || now;
      const frozenAt = Number(fc.frozenAt || fc.createdAt || unlockAt - PAUSE_DURATION_MS);
      const cartId = String(fc.cartId || `legacy-pause-${i}-${frozenAt}`);
      const item = {
        cartId,
        merchant: String(fc.merchant || "Checkout"),
        amountPaise: Math.max(0, amtPaise),
        note: String(fc.note || "Migrated voluntary pause"),
        source: fc.source === "simulator" ? "simulator" : "migrated_v1",
        frozenAt,
        unlockAt
      };
      if (unlockAt > now) {
        if (!next.activePauses.some((p) => p.cartId === cartId)) {
          next.activePauses.push(item);
        }
      } else {
        next.pauseHistory.push({ ...item, status: "expired", endedAt: unlockAt });
      }
    }
    return syncMirrors(pruneExpiredPauses(next, now));
  }

  function pruneExpiredPauses(vault, now = Date.now()) {
    const stillActive = [];
    const moved = [];
    for (const p of vault.activePauses || []) {
      if (Number(p.unlockAt || 0) > now) {
        stillActive.push(p);
      } else {
        moved.push({
          ...p,
          status: "expired",
          endedAt: Number(p.unlockAt || now)
        });
      }
    }
    if (moved.length > 0) {
      vault.activePauses = stillActive;
      vault.pauseHistory = [...moved, ...(vault.pauseHistory || [])].slice(0, 100);
    }
    return vault;
  }

  function syncMirrors(vault) {
    const activePausedPaise = (vault.activePauses || []).reduce(
      (sum, p) => sum + Math.max(0, toIntPaise(p.amountPaise)),
      0
    );
    vault.activePausedPaise = activePausedPaise;
    vault.junkSavedInr = Math.round(toIntPaise(vault.verifiedSavedPaise) / 100);
    vault.impulseFrozenInr = Math.round(activePausedPaise / 100);
    vault.frozenCarts = (vault.activePauses || []).map((p) => ({
      cartId: p.cartId,
      merchant: p.merchant,
      amount: Math.round(toIntPaise(p.amountPaise) / 100),
      amountPaise: toIntPaise(p.amountPaise),
      note: p.note,
      source: p.source,
      frozenAt: p.frozenAt,
      createdAt: p.frozenAt,
      unlockAt: p.unlockAt
    }));
    return vault;
  }

  function makeStableCartId({ merchant, items, source = "merchant_dom" }) {
    const normMerchant = String(merchant || "checkout").trim().toLowerCase();
    const itemSig = (Array.isArray(items) ? items : [])
      .map((it) => `${String(it.name || "").trim().toLowerCase()}:${toIntPaise(it.unit_price_paise ?? rupeesToPaise(it.price || 0))}:${Math.max(1, Number(it.qty || 1))}`)
      .sort()
      .join("|");
    const raw = `${source}::${normMerchant}::${itemSig}`;
    // Deterministic compact hash (FNV-1a 32-bit hex)
    let h = 0x811c9dc5;
    for (let i = 0; i < raw.length; i++) {
      h ^= raw.charCodeAt(i);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    return `cart-${normMerchant.replace(/[^a-z0-9]/g, "")}-${h.toString(16).padStart(8, "0")}`;
  }

  function recordVerifiedSaving(rawVault, entry, now = Date.now()) {
    const vault = migrateLedger(rawVault, now);
    const amountPaise = Math.max(0, toIntPaise(entry.amountPaise));
    const actionId = String(entry.actionId || "").trim();
    if (!actionId || amountPaise <= 0) {
      return { vault: syncMirrors(vault), recorded: false, reason: "invalid_or_zero" };
    }
    if (vault.seenActionIds[actionId]) {
      return { vault: syncMirrors(vault), recorded: false, reason: "duplicate" };
    }
    const source = entry.source === "simulator" ? "simulator" : "live_merchant";
    vault.seenActionIds[actionId] = now;
    vault.verifiedSavedPaise = toIntPaise(vault.verifiedSavedPaise) + amountPaise;
    if (source === "simulator") {
      vault.simVerifiedSavedPaise = toIntPaise(vault.simVerifiedSavedPaise) + amountPaise;
    } else {
      vault.liveVerifiedSavedPaise = toIntPaise(vault.liveVerifiedSavedPaise) + amountPaise;
    }
    vault.events.unshift({
      actionId,
      cartId: String(entry.cartId || ""),
      kind: "verified_saving",
      amountPaise,
      source,
      merchant: String(entry.merchant || "Checkout"),
      note: String(entry.note || "Verified optional charge reduction"),
      ts: now
    });
    vault.events = vault.events.slice(0, 200);
    return { vault: syncMirrors(vault), recorded: true };
  }

  function recordUnverifiedEstimate(rawVault, entry, now = Date.now()) {
    const vault = migrateLedger(rawVault, now);
    const amountPaise = Math.max(0, toIntPaise(entry.amountPaise));
    const actionId = String(entry.actionId || "").trim();
    if (!actionId || amountPaise <= 0) {
      return { vault: syncMirrors(vault), recorded: false, reason: "invalid_or_zero" };
    }
    if (vault.seenActionIds[actionId]) {
      return { vault: syncMirrors(vault), recorded: false, reason: "duplicate" };
    }
    vault.seenActionIds[actionId] = now;
    vault.estimatedUnverifiedPaise = toIntPaise(vault.estimatedUnverifiedPaise) + amountPaise;
    vault.events.unshift({
      actionId,
      cartId: String(entry.cartId || ""),
      kind: "unverified_estimate",
      amountPaise,
      source: entry.source === "simulator" ? "simulator" : "live_merchant",
      merchant: String(entry.merchant || "Checkout"),
      note: String(entry.note || "Unverified estimate (merchant total not confirmed)"),
      ts: now
    });
    vault.events = vault.events.slice(0, 200);
    return { vault: syncMirrors(vault), recorded: true };
  }

  function startVoluntaryPause(rawVault, entry, now = Date.now()) {
    const vault = migrateLedger(rawVault, now);
    const cartId = String(entry.cartId || "").trim();
    const amountPaise = Math.max(0, toIntPaise(entry.amountPaise));
    if (!cartId || amountPaise <= 0) {
      return { vault: syncMirrors(vault), started: false, reason: "invalid_or_zero" };
    }
    // Idempotency: if this cart already has an active pause, keep a single active pause!
    const existing = (vault.activePauses || []).find((p) => p.cartId === cartId && p.unlockAt > now);
    if (existing) {
      return { vault: syncMirrors(vault), started: false, reason: "already_paused", pause: existing };
    }
    const rawDur = Number(entry.durationMs);
    const durationMs = Number.isFinite(rawDur) && rawDur >= 60_000 && rawDur <= 48 * 60 * 60 * 1000
      ? Math.round(rawDur)
      : PAUSE_DURATION_MS;
    const pause = {
      cartId,
      merchant: String(entry.merchant || "Checkout"),
      amountPaise,
      note: String(entry.note || "Voluntary pause (not counted as savings)"),
      source: entry.source === "simulator" ? "simulator" : "live_merchant",
      frozenAt: now,
      durationMs,
      unlockAt: now + durationMs
    };
    vault.activePauses = [pause, ...(vault.activePauses || [])].slice(0, 25);
    vault.events.unshift({
      actionId: `pause:${cartId}:${now}`,
      cartId,
      kind: "voluntary_pause_started",
      amountPaise,
      source: pause.source,
      merchant: pause.merchant,
      note: pause.note,
      ts: now
    });
    vault.events = vault.events.slice(0, 200);
    return { vault: syncMirrors(vault), started: true, pause };
  }

  function resumeVoluntaryPause(rawVault, cartId, now = Date.now()) {
    const vault = migrateLedger(rawVault, now);
    const idx = (vault.activePauses || []).findIndex((p) => p.cartId === cartId);
    if (idx === -1) {
      return { vault: syncMirrors(vault), resumed: false };
    }
    const [removed] = vault.activePauses.splice(idx, 1);
    vault.pauseHistory = [
      { ...removed, status: "resumed", endedAt: now },
      ...(vault.pauseHistory || [])
    ].slice(0, 100);
    return { vault: syncMirrors(vault), resumed: true, pause: removed };
  }

  function getActiveTotals(rawVault, now = Date.now()) {
    const vault = migrateLedger(rawVault, now);
    const activePausedPaise = (vault.activePauses || []).reduce(
      (sum, p) => sum + Math.max(0, toIntPaise(p.amountPaise)),
      0
    );
    return {
      verifiedSavedPaise: toIntPaise(vault.verifiedSavedPaise),
      liveVerifiedSavedPaise: toIntPaise(vault.liveVerifiedSavedPaise),
      simVerifiedSavedPaise: toIntPaise(vault.simVerifiedSavedPaise),
      estimatedUnverifiedPaise: toIntPaise(vault.estimatedUnverifiedPaise),
      activePausedPaise,
      activePauseCount: (vault.activePauses || []).length,
      interceptCount: Math.max(0, Number(vault.interceptCount || 0))
    };
  }

  const api = {
    PAUSE_DURATION_MS,
    PAUSE_PRESETS_MS,
    toIntPaise,
    rupeesToPaise,
    emptyLedger,
    migrateLedger,
    pruneExpiredPauses,
    syncMirrors,
    makeStableCartId,
    recordVerifiedSaving,
    recordUnverifiedEstimate,
    startVoluntaryPause,
    resumeVoluntaryPause,
    getActiveTotals
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
  root.RukPayLedger = api;
})(typeof globalThis !== "undefined" ? globalThis : self);
