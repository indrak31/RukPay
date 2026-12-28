/**
 * RukPay cart & page state reader (shared logic used by reader.js and unit tests).
 */
(function (root) {
  "use strict";

  const TOTAL_LABEL_RE =
    /^(?:to pay|grand total|order total|total payable|amount payable|total amount|payable amount|total|you pay)$/i;
  const SUBTOTAL_LABEL_RE =
    /^(?:items?\s*(?:sub\s?)?total|sub\s?total|bag total|total mrp|selling price|seller price|product price|cart total|price)(?:\s*\(\d+\s*items?\))?$/i;

  const CARD_PRICE_SKIP_BEFORE_RE = /(?:\+|mrp\s*:?|save\s*|off\s*|cashback\s*|extra\s*)\s*$/i;
  const CARD_PRICE_SKIP_AFTER_RE =
    /^\s*(?:\/\s*mo\b|(?:per\s+)?month\b|emi\b|off\b|save\b|cashback\b|discount\b|voucher\b|coupon\b|(?:protect|promise|warranty|extended|handling|platform|packaging|secured)\b|(?:delivery|shipping)\s+(?:fee|charge)s?\b|fees?\b)/i;

  function pickPrimaryCardPrice(cardTxt, A) {
    const single = A.parseSingleMoney(cardTxt);
    if (single != null) return single;
    const candidates = [];
    const allMatches = [...String(cardTxt || "").matchAll(new RegExp(A.AMOUNT_RE.source, "gi"))];
    for (const m of allMatches) {
      const idx = m.index ?? 0;
      const before = cardTxt.slice(Math.max(0, idx - 12), idx);
      const after = cardTxt.slice(idx + m[0].length, idx + m[0].length + 28);
      if (CARD_PRICE_SKIP_BEFORE_RE.test(before) || CARD_PRICE_SKIP_AFTER_RE.test(after)) {
        continue;
      }
      const parsed = A.parseSingleMoney(m[0]);
      if (parsed != null && parsed > 0) candidates.push(parsed);
    }
    return candidates.length ? Math.min(...candidates) : null;
  }

  function readPageSnapshot(adapter, feeTargetsOut = null) {
    const A = root.RukPayAdapters;
    const F = root.RukPayFeeClassifier;
    const generic = A.getGenericAdapter();
    const merchant = adapter.name;
    const feeTargets = feeTargetsOut || new Map();
    feeTargets.clear();

    const drawerSels = [...new Set([...(adapter.drawerSelectors || []), ...(generic?.drawerSelectors || [])])].join(",");
    const rootCandidates = [
      ...document.querySelectorAll(
        `main,[role=main],#sc-active-cart,[data-testid*="cart" i],#activeCartViewForm,${drawerSels}`,
      ),
    ].filter(A.isVisible);

    const cartPath = adapter.cartPathRe.test(location.pathname);
    const productPath = Boolean(adapter.productPathRe && adapter.productPathRe.test(location.pathname));
    const drawer = rootCandidates.find(
      (n) =>
        (adapter.drawerSelectors || []).some((s) => n.matches(s) && s !== '[role="dialog"]') ||
        n.matches('[data-testid="cart-drawer"],[data-testid="instamart-cart-drawer"],#ewc-content') ||
        (n.matches("[role=dialog]") && /cart|basket|bag|order summary|bill details/i.test(A.visibleText(n).slice(0, 220))),
    );

    // On product pages (e.g. Amazon /dp/ with persistent #ewc-content sidebar), prioritize product_browsing
    if (!cartPath && productPath) {
      const product = A.readProductFallback(adapter);
      if (product) {
        return {
          state: "product_browsing",
          merchant,
          product,
          hint: adapter.hints,
        };
      }
    }

    if (!cartPath && !drawer) {
      const product = A.readProductFallback(adapter);
      if (product) {
        return {
          state: "product_browsing",
          merchant,
          product,
          hint: adapter.hints,
        };
      }
      return {
        state: "merchant_browsing",
        merchant,
        hint: adapter.hints,
      };
    }

    const area =
      (cartPath
        ? rootCandidates.find((n) => n.matches("main,[role=main]")) || document.body
        : drawer || rootCandidates.find((n) => n.matches("main,[role=main]")) || document.body);

    const orderKey = JSON.stringify([
      location.pathname,
      new URLSearchParams(location.search).get("orderId"),
      area.getAttribute("data-order-id") || area.querySelector("[data-order-id]")?.getAttribute("data-order-id"),
    ]);

    const rowSel = [...new Set([...(adapter.rowSelectors || []), ...(generic?.rowSelectors || [])])].join(",");
    const nameSel = [...new Set([...(adapter.nameSelectors || []), ...(generic?.nameSelectors || [])])].join(",");

    const items = [];
    const seen = new Set();
    for (const row of area.querySelectorAll(rowSel)) {
      if (
        !A.isVisible(row) ||
        [...row.querySelectorAll(rowSel)].some((child) => A.isVisible(child) && child.querySelector(nameSel)) ||
        [...seen].some((other) => other.contains(row))
      ) {
        continue;
      }
      const title = [...row.querySelectorAll(nameSel)].find((el) => A.isVisible(el) && A.visibleText(el));
      const name = (A.cleanProductTitle || A.safeText)(A.visibleText(title), 120);
      if (!name) continue;
      const qtyEl = row.querySelector(
        'select[name*="quantity" i],input[name*="quantity" i],[data-testid*="quantity" i],.a-dropdown-prompt,[class*="quantity" i]',
      );
      const qtyStr =
        (A.isVisible(qtyEl) && (qtyEl.value || A.visibleText(qtyEl))) ||
        A.visibleText(row).match(/(?:qty|quantity)\s*:?\s*(\d{1,2})\b/i)?.[1];
      const qty = Number(String(qtyStr || "").match(/^\D*(\d{1,2})\D*$/)?.[1]) || null;
      const unit = [
        ...row.querySelectorAll('[data-testid="unit-price"],[itemprop="price"],.sc-product-price'),
      ].find(A.isVisible);
      const line = [
        ...row.querySelectorAll('[data-testid="line-total"],[class*="line-total"]'),
      ].find(A.isVisible);
      const price = A.parseSingleMoney(A.visibleText(line || unit || row));
      const variantEl = [...row.querySelectorAll('[data-testid="variant"],.variant,[itemprop="size"]')].find(A.isVisible);
      const detail = A.safeText(A.visibleText(variantEl), 64);
      if (items.some((it) => it.name === name && it.variant === detail && it.qty === qty && it.price === price)) {
        continue;
      }
      items.push({
        name,
        variant: detail,
        qty,
        price,
        kind: line ? "line" : unit ? "each" : "shown",
      });
      seen.add(row);
      if (items.length === 50) break;
    }

    // Fallback for React/obfuscated cart rows (e.g. Flipkart viewcart) with product links + Remove/Save for later
    // Handles cards with extra "+ ₹19 Protect Promise Fee" lines cleanly so item names are never dropped.
    if (items.length === 0) {
      const linkSeen = new Set();
      for (const link of area.querySelectorAll('a[href*="/p/"],a[href*="/dp/"]')) {
        if (!A.isVisible(link) || linkSeen.has(link)) continue;
        const name = (A.cleanProductTitle || A.safeText)(A.visibleText(link), 120);
        if (!name || name.length < 4) continue;
        let card = link.parentElement;
        for (let depth = 0; card && depth < 10; depth += 1) {
          if (card === area || card === document.body) { card = null; break; }
          const cardTxt = A.visibleText(card);
          if (cardTxt.length > 900) { card = null; break; }
          if (/\b(?:remove|save for later|move to wishlist|buy this now)\b/i.test(cardTxt)) break;
          card = card.parentElement;
        }
        if (!card || seen.has(card)) continue;
        const cardTxt = A.visibleText(card);
        const qtyNum = Number(cardTxt.match(/(?:qty|quantity)\s*:?\s*(\d{1,2})\b/i)?.[1]) || 1;
        // Handle multi-price cards (MRP + net selling price + "+ ₹19 Protect Promise Fee") cleanly
        const price = pickPrimaryCardPrice(cardTxt, A);
        linkSeen.add(link);
        seen.add(card);
        items.push({
          name,
          variant: "",
          qty: qtyNum,
          price,
          kind: price != null ? "each" : "shown",
        });
        if (items.length === 50) break;
      }
    }

    const fees = [];
    const totals = new Set();
    const subtotals = new Set();
    const mrpSubtotals = new Set();
    let hasMrpDiscount = false;
    const lines = [...area.querySelectorAll("div,li,tr,p,span,label,dt,section")].slice(0, 5000);
    const matched = new Set();
    for (const el of lines.reverse()) {
      if (
        el.children.length > 5 ||
        el.textContent.length > 145 ||
        el.closest(rowSel) ||
        !A.isVisible(el) ||
        [...matched].some((child) => el.contains(child))
      ) {
        continue;
      }
      const raw = A.visibleText(el);
      const value = A.parseSingleMoney(raw);
      if (value === null) continue;
      const label = raw
        .replace(A.AMOUNT_RE, "")
        .replace(/[−:+–-]/g, " ")
        .trim()
        .replace(/\s+/g, " ");
      if (TOTAL_LABEL_RE.test(label)) {
        totals.add(value);
      } else if (SUBTOTAL_LABEL_RE.test(label)) {
        if (/mrp/i.test(label)) mrpSubtotals.add(value);
        else subtotals.add(value);
      } else if (F.FEE_LINE_RE.test(label)) {
        if (/discount\s+on\s+mrp/i.test(label)) hasMrpDiscount = true;
        const option =
          el.closest('label,[role="checkbox"],[data-fee-row],li,tr') ||
          (el.parentElement?.querySelector("input[type=checkbox]") && A.visibleText(el.parentElement) === raw
            ? el.parentElement
            : el);
        if (
          (option.control?.type === "checkbox" && !option.control.checked) ||
          option.matches('[aria-checked="false"]') ||
          option.querySelector('input[type=checkbox]:not(:checked),[role="checkbox"][aria-checked="false"]')
        ) {
          continue;
        }
        const isDiscount = /coupon|discount|promo|savings?/i.test(label) || /[−–-]\s*(?:₹|Rs\.?|INR)/i.test(raw);
        const key = label.toLowerCase() + "|" + value;
        if (feeTargets.has(key)) {
          feeTargets.set(key, null);
          matched.add(el);
          continue;
        }
        feeTargets.set(key, { el, raw });
        const classified = F.classifyFee(label, isDiscount ? -value : value, {
          rawText: raw,
          removable: false,
        });
        fees.push({
          label,
          amount_paise: classified.signedPaise,
          category: classified.category,
          insight_type: classified.insightType,
          removable: false,
          selected: true,
          selection_state: "unknown",
          source: "merchant_dom",
        });
      } else {
        continue;
      }
      matched.add(el);
    }

    // Amazon India cart page exposes explicit subtotal elements outside <main> / inside #ewc-content
    if (subtotals.size === 0 && adapter.allowSubtotalAsCartTotal) {
      for (const sel of [
        "#sc-subtotal-amount-buybox .sc-price",
        "#sc-subtotal-amount-activecart .sc-price",
        ".ewc-subtotal-amount",
      ]) {
        const el = document.querySelector(sel);
        if (el && A.isVisible(el)) {
          const val = A.parseSingleMoney(A.visibleText(el) || el.textContent);
          if (val != null && val > 0) subtotals.add(val);
        }
      }
    }

    if (totals.size > 1) {
      return {
        state: "incomplete_checkout",
        merchant,
        conflict: true,
        orderKey,
        missing: ["Single payable total (multiple conflicting totals visible)"],
        items,
        fees: fees.reverse().slice(0, 50),
        hint: adapter.hints,
      };
    }

    const isCheckoutStage = /(?:\/checkout|\/gp\/buy|\/spc\/|payment)/i.test(location.pathname);
    if (totals.size === 0 && adapter.allowSubtotalAsCartTotal && subtotals.size === 1 && !isCheckoutStage) {
      totals.add([...subtotals][0]);
    }

    if (totals.size === 0) {
      if (items.length === 0) {
        const product = A.readProductFallback(adapter);
        if (product) return { state: "product_browsing", merchant, product, hint: adapter.hints };
        return { state: "merchant_browsing", merchant, hint: adapter.hints };
      }
      return {
        state: "incomplete_checkout",
        merchant,
        conflict: false,
        orderKey,
        missing: ["Final payable total (scroll or expand the bill summary)"],
        items,
        fees: fees.reverse().slice(0, 50),
        subtotal: subtotals.size === 1 ? [...subtotals][0] : null,
        hint: adapter.hints,
      };
    }

    for (const fee of fees) {
      const key = fee.label.toLowerCase() + "|" + Math.abs(fee.amount_paise);
      if (feeTargets.get(key)) fee.target = key;
    }

    const knownItems =
      items.length && items.every((i) => i.price != null && (i.kind === "line" || (i.kind === "each" && i.qty) || (i.kind === "shown" && (i.qty == null || i.qty === 1))));
    const computed = knownItems
      ? items.reduce((n, i) => n + i.price * (i.kind === "each" ? i.qty : 1), 0)
      : null;

    const finalFeesRaw = fees.reverse().slice(0, 50);
    // Avoid double-counting "Discount on MRP" when subtotal is already net selling price;
    // when subtotal is absent and Total MRP + Discount on MRP exist (e.g. Myntra), pair them cleanly.
    const useMrpBasis = subtotals.size === 0 && mrpSubtotals.size === 1 && hasMrpDiscount;
    let finalFees = useMrpBasis
      ? finalFeesRaw
      : finalFeesRaw.filter((f) => !/discount\s+on\s+mrp/i.test(f.label));

    // Drop umbrella "Fees" summary row when itemized fee rows sum to the exact same amount
    // (e.g. Flipkart shows both "Fees ₹19" and child "Protect Promise Fee ₹19").
    const umbrellaRows = finalFees.filter((f) => /^fees?$/i.test(f.label) && f.amount_paise > 0);
    const specificPosSum = finalFees
      .filter((f) => !/^fees?$/i.test(f.label) && f.category === "required_charge" && f.amount_paise > 0)
      .reduce((n, f) => n + f.amount_paise, 0);
    if (umbrellaRows.length && specificPosSum > 0 && umbrellaRows.some((u) => u.amount_paise === specificPosSum)) {
      finalFees = finalFees.filter((f) => !/^fees?$/i.test(f.label));
    }

    const totalPaise = [...totals][0];
    const sumFinalFees = finalFees.reduce((n, f) => n + f.amount_paise, 0);
    let resolvedSubtotal =
      subtotals.size === 1
        ? [...subtotals][0]
        : useMrpBasis
          ? [...mrpSubtotals][0]
          : null;

    // On Flipkart's layout where "Selling Price" actually prints MRP (₹3,990) while the item card
    // shows the real net price (₹1,099) and discount wasn't matched, trust exact item sum when
    // computed + fees === total (₹1,099 + ₹19 === ₹1,118 -> zero unexplained diff!).
    if (
      computed != null &&
      resolvedSubtotal != null &&
      resolvedSubtotal > computed &&
      Math.abs(computed + sumFinalFees - totalPaise) < Math.abs(resolvedSubtotal + sumFinalFees - totalPaise)
    ) {
      resolvedSubtotal = computed;
    }

    const hasFeeOrCheckoutPath =
      finalFees.length > 0 || /(?:checkout|payment|order)/i.test(location.pathname);

    return {
      state: hasFeeOrCheckoutPath ? "checkout_detected" : "cart_detected",
      merchant,
      orderKey,
      items,
      computed,
      fees: finalFees,
      total: totalPaise,
      subtotal: resolvedSubtotal,
      hint: adapter.hints,
    };
  }

  const api = { readPageSnapshot, pickPrimaryCardPrice };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.RukPayCartReader = api;
})(typeof globalThis !== "undefined" ? globalThis : self);
