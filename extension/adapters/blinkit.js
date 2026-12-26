(function (root) {
  "use strict";
  root.RukPayAdapters?.registerAdapter({
    name: "Blinkit",
    hosts: ["blinkit.com"],
    cartPathRe: /(?:checkout|cart|bag|payment|basket)/i,
    productPathRe: /\/prn\//i,
    rowSelectors: ['[data-testid="basket-row"]', '[data-testid*="cart-item" i]'],
    nameSelectors: ['[data-testid="product-title"]', '[data-testid*="product-name" i]'],
    drawerSelectors: ['[data-testid="cart-drawer"]', '[role="dialog"]'],
    productTitleSelectors: ['[data-testid="product-title"]', 'h1'],
    productPriceSelectors: ['[data-testid="product-price"]', '[class*="ProductVariants__Price" i]'],
    hints: "Open the Blinkit cart drawer so Bill Details and Grand Total are visible, then refresh.",
  });
})(typeof globalThis !== "undefined" ? globalThis : self);
