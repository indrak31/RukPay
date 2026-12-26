(function (root) {
  "use strict";
  root.RukPayAdapters?.registerAdapter({
    name: "Zepto",
    hosts: ["zeptonow.com", "zepto.com"],
    cartPathRe: /(?:checkout|cart|bag|payment|basket)/i,
    productPathRe: /\/pn\//i,
    rowSelectors: ['[data-testid="cartItem"]', '[data-testid*="cart-item" i]'],
    nameSelectors: ['[data-testid="product-name"]', '[data-testid*="item-name" i]'],
    drawerSelectors: ['[data-testid="cart-drawer"]', '[role="dialog"]'],
    productTitleSelectors: ['[data-testid="product-name"]', 'h1'],
    productPriceSelectors: ['[data-testid="product-edp-price"]', '[data-testid="product-price"]'],
    hints: "Open the Zepto cart drawer and expand Bill Summary, then refresh.",
  });
})(typeof globalThis !== "undefined" ? globalThis : self);
