/**
 * RukPay base merchant adapter & registry (MV3 content-script safe).
 * All reads are strictly visible, read-only DOM queries on the top document.
 * No mutations, no clicks, no remote requests, no hidden/struck-out prices.
 */
(function (root) {
  "use strict";

  const EXCLUDE_SEL =
    's,del,[hidden],[aria-hidden="true"],[inert],#rukpay-overlay,nav,footer,' +
    '[class*="recommend" i],[data-testid*="upsell" i],[data-testid*="recommend" i],' +
    '[class*="saved-for" i],[data-testid*="saved-for" i],' +
    '[class*="payment-offer" i],[data-testid*="payment-offer" i],' +
    '[class*="sponsored" i],[data-testid*="sponsored" i],[data-component-type="sp-sponsored-result"],' +
    '[class*="ad-banner" i],[class*="advertisement" i],aside[aria-label="Suggestions"]';

  const AMOUNT_RE = /(?:₹|Rs\.?|INR)\s*([\d,]+(?:\.\d{1,2})?)(?![\d.])/gi;

  function isVisible(el) {
    if (!el || typeof el.getClientRects !== "function") return false;
    if (el.getClientRects().length === 0) return false;
    if (el.closest(EXCLUDE_SEL)) return false;
    const cs = getComputedStyle(el);
    if (cs.visibility !== "visible") return false;
    if (el.checkVisibility && !el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) {
      return false;
    }
    if (cs.textDecorationLine && cs.textDecorationLine.includes("line-through")) return false;
    return true;
  }

  function visibleText(node) {
    if (!node) return "";
    const parts = [];
    const walk = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
    for (let t; (t = walk.nextNode()); ) {
      if (t.data.trim() && isVisible(t.parentElement)) parts.push(t.data.trim());
    }
    return parts.join(" ").replace(/\s+/g, " ").replace(/(\d)\s*\.\s*(\d{1,2})\b/g, "$1.$2");
  }

  function parseSingleMoney(str) {
    const matches = [...String(str || "").matchAll(AMOUNT_RE)];
    if (matches.length !== 1) return null;
    const raw = matches[0][1];
    if (!/^(?:\d+|\d{1,3}(?:,\d{3})+|\d{1,2}(?:,\d{2})+,\d{3})(?:\.\d{1,2})?$/.test(raw)) {
      return null;
    }
    const [whole, fraction = ""] = raw.replaceAll(",", "").split(".");
    const value = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
    return Number.isSafeInteger(value) && value <= 500000000 ? value : null;
  }

  function safeText(str, maxLen = 120) {
    const s = String(str || "").trim().replace(/\s+/g, " ");
    if (!s || s.length > maxLen || /@|₹|\d{10}/.test(s)) return "";
    return s;
  }

  const registry = [];
  function registerAdapter(adapter) {
    if (adapter && adapter.name) registry.push(adapter);
  }

  function matchAdapter(hostname) {
    const h = String(hostname || "").toLowerCase();
    for (const adapter of registry) {
      if (adapter.hosts && adapter.hosts.some((d) => h === d || h.endsWith("." + d))) {
        return adapter;
      }
    }
    return null;
  }

  function getGenericAdapter() {
    return registry.find((a) => a.name === "Generic") || null;
  }

  function cleanProductTitle(str, maxLen = 140) {
    const s = String(str || "").trim().replace(/\s+/g, " ");
    if (!s || /@|\d{10}/.test(s)) return "";
    // Remove leading/trailing currency tokens & ellipsis noise rather than dropping long Amazon/Flipkart titles
    const stripped = s.replace(/\s*\.\.\.\s*$/, "").replace(/\s*₹\s*[\d,.]+/g, "").trim();
    if (stripped.length < 3) return "";
    if (stripped.length <= maxLen) return stripped;
    const cut = stripped.slice(0, maxLen);
    const sp = cut.lastIndexOf(" ");
    return (sp > 40 ? cut.slice(0, sp) : cut).trim();
  }

  function readProductFallback(adapter) {
    const titleSels = (adapter.productTitleSelectors || []).concat([
      'h1[itemprop="name"]',
      '[data-testid*="product-title" i]',
      '[data-testid*="item-name" i]',
      "#productTitle",
      "main h1",
      "h1",
    ]);
    const priceSels = (adapter.productPriceSelectors || []).concat([
      '[itemprop="price"]',
      '[data-testid*="product-price" i]',
      '[data-testid*="selling-price" i]',
      ".a-price .a-offscreen",
      '[class*="final-price" i]',
      '[class*="selling-price" i]',
    ]);
    let title = "";
    for (const sel of titleSels) {
      const el = [...document.querySelectorAll(sel)].find((n) => isVisible(n) && cleanProductTitle(visibleText(n), 140));
      if (el) {
        title = cleanProductTitle(visibleText(el), 140);
        break;
      }
    }
    if (!title) return null;
    let pricePaise = null;
    for (const sel of priceSels) {
      const el = [...document.querySelectorAll(sel)].find((n) => {
        if (n.closest(EXCLUDE_SEL)) return false;
        const txt = n.classList?.contains("a-offscreen") ? n.textContent : visibleText(n);
        return parseSingleMoney(txt) != null;
      });
      if (el) {
        const txt = el.classList?.contains("a-offscreen") ? el.textContent : visibleText(el);
        pricePaise = parseSingleMoney(txt);
        break;
      }
    }
    if (pricePaise == null) return null;
    return { name: title, price_paise: pricePaise };
  }

  const api = {
    EXCLUDE_SEL,
    AMOUNT_RE,
    isVisible,
    visibleText,
    parseSingleMoney,
    safeText,
    cleanProductTitle,
    registerAdapter,
    matchAdapter,
    getGenericAdapter,
    readProductFallback,
    registry,
  };

  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.RukPayAdapters = api;
})(typeof globalThis !== "undefined" ? globalThis : self);
