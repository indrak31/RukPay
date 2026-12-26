/**
 * RukPay Smart Budget engine (integer paise internally).
 * Computes cart vs shopping budget, daily/weekly limits, % used, and optional reduction.
 */
(function (root) {
  "use strict";

  function toPaise(rupees) {
    if (rupees === "" || rupees == null) return null;
    const n = Number(rupees);
    if (!Number.isFinite(n) || n < 0) return null;
    return Math.round(n * 100);
  }

  function evaluateBudget({ totalPaise, removablePaise = 0, limitPaise }) {
    if (limitPaise == null || limitPaise < 0) return null;
    const total = Math.max(0, Math.round(Number(totalPaise) || 0));
    const rem = Math.max(0, Math.round(Number(removablePaise) || 0));
    const limit = Math.round(Number(limitPaise) || 0);
    const revised = Math.max(0, total - rem);
    const deltaBefore = limit - total;
    const deltaAfter = limit - revised;
    const pctUsed = limit === 0 ? (total > 0 ? 100 : 0) : Math.min(999, Math.round((total / limit) * 100));
    return {
      limitPaise: limit,
      totalPaise: total,
      revisedPaise: revised,
      removablePaise: rem,
      deltaBeforePaise: deltaBefore,
      deltaAfterPaise: deltaAfter,
      pctUsed,
      underBefore: deltaBefore >= 0,
      underAfter: deltaAfter >= 0,
      removalBringsUnder: deltaBefore < 0 && deltaAfter >= 0,
    };
  }

  function evaluateProductFit({ pricePaise, shoppingBudgetPaise, spentTodayPaise = 0, dailyLimitPaise = null }) {
    if (pricePaise == null || pricePaise < 0) return null;
    const price = Math.round(pricePaise);
    const result = { pricePaise: price };
    if (shoppingBudgetPaise != null && shoppingBudgetPaise >= 0) {
      const rem = shoppingBudgetPaise - price;
      result.shoppingLimitPaise = shoppingBudgetPaise;
      result.shoppingRemainingPaise = rem;
      result.fitsShoppingBudget = rem >= 0;
    }
    if (dailyLimitPaise != null && dailyLimitPaise >= 0) {
      const remToday = dailyLimitPaise - spentTodayPaise;
      const afterToday = remToday - price;
      result.dailyLimitPaise = dailyLimitPaise;
      result.dailyRemainingBeforePaise = remToday;
      result.dailyRemainingAfterPaise = afterToday;
      result.fitsDailyLimit = afterToday >= 0;
    }
    return result;
  }

  function computePeriodSpend(history, now = Date.now()) {
    const startOfDay = new Date(now);
    startOfDay.setHours(0, 0, 0, 0);
    const dayMs = startOfDay.getTime();
    const weekMs = now - 7 * 24 * 60 * 60 * 1000;
    let todayPaise = 0;
    let weekPaise = 0;
    for (const h of Array.isArray(history) ? history : []) {
      if (h.source === "simulator") continue;
      if (h.kind !== "confirmed_spend") continue;
      const amt = Math.max(0, Math.round(Number(h.totalPaise) || 0));
      if (h.ts >= weekMs) weekPaise += amt;
      if (h.ts >= dayMs) todayPaise += amt;
    }
    return { todayPaise, weekPaise };
  }

  const api = { toPaise, evaluateBudget, evaluateProductFit, computePeriodSpend };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.RukPayBudget = api;
})(typeof globalThis !== "undefined" ? globalThis : self);
