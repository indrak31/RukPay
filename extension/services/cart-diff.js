/**
 * RukPay deterministic cart diff engine (shared across extension & tests).
 * Compares two stable readings of the same cart session without confusing
 * item quantity changes with fee hikes.
 */
(function (root) {
  "use strict";

  function formatPaise(paise) {
    const abs = Math.max(0, Math.round(Number(paise) || 0));
    const r = Math.floor(abs / 100);
    const p = abs % 100;
    return p === 0
      ? `₹${r.toLocaleString("en-IN")}`
      : `₹${r.toLocaleString("en-IN")}.${String(p).padStart(2, "0")}`;
  }

  function diffBills(prev, next) {
    if (!prev || !next) return { notes: [], details: [], netPaise: 0 };
    const details = [];
    const notes = [];
    const signed = (n) => (n > 0 ? "+" : "−") + formatPaise(Math.abs(n));
    const itemKey = (i) => [i.name, i.variant].filter(Boolean).join(" · ");

    const prevItems = new Map((prev.items || []).map((i) => [itemKey(i), i]));
    for (const item of next.items || []) {
      const key = itemKey(item);
      const was = prevItems.get(key);
      if (!was) {
        const text = `${key} added`;
        notes.push(text);
        details.push({ kind: "item_added", label: key, text, deltaPaise: null });
      } else {
        if (was.qty && item.qty && was.qty !== item.qty) {
          const text = `${key} quantity ${was.qty} → ${item.qty}`;
          notes.push(text);
          details.push({ kind: "item_qty", label: key, text, from: was.qty, to: item.qty });
        }
        if (
          was.price != null &&
          item.price != null &&
          was.kind === item.kind &&
          was.price !== item.price
        ) {
          const delta = item.price - was.price;
          const text = `${key} ${item.kind === "line" ? "line" : "price"} ${signed(delta)}`;
          notes.push(text);
          details.push({ kind: "item_price", label: key, text, deltaPaise: delta });
        }
      }
      prevItems.delete(key);
    }
    for (const key of prevItems.keys()) {
      const text = `${key} removed`;
      notes.push(text);
      details.push({ kind: "item_removed", label: key, text, deltaPaise: null });
    }

    const groupFees = (fees) => {
      const map = new Map();
      for (const f of fees || []) {
        map.set(f.label, (map.get(f.label) || 0) + (Number(f.amount_paise) || 0));
      }
      return map;
    };
    const before = groupFees(prev.fees);
    const after = groupFees(next.fees);
    for (const key of new Set([...before.keys(), ...after.keys()])) {
      const delta = (after.get(key) || 0) - (before.get(key) || 0);
      if (delta !== 0) {
        const isDiscount = /discount|coupon|promo/i.test(key);
        const text = `${key}${after.has(key) ? " " : " removed "}${signed(delta)}`;
        notes.push(text);
        details.push({
          kind: isDiscount ? "coupon_change" : "fee_change",
          label: key,
          text,
          deltaPaise: delta,
        });
      }
    }

    const netPaise = (Number(next.total) || 0) - (Number(prev.total) || 0);
    if (netPaise !== 0) {
      const text = `Total ${signed(netPaise)}`;
      notes.push(text);
      details.push({ kind: "total", label: "Total", text, deltaPaise: netPaise });
    }
    return { notes, details, netPaise };
  }

  const api = { diffBills, formatPaise };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.RukPayCartDiff = api;
})(typeof globalThis !== "undefined" ? globalThis : self);
