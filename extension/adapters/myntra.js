(function (root) {
  "use strict";
  root.RukPayAdapters?.registerAdapter({
    name: "Myntra",
    hosts: ["myntra.com"],
    cartPathRe: /(?:checkout\/cart|checkout|cart|bag|payment)/i,
    productPathRe: /\/buy$/i,
    rowSelectors: ['[data-testid="bag-item"]', '[class*="itemContainer-base-item"]'],
    nameSelectors: ['[class*="product-title" i]', '[class*="itemContainer-base-brand"]'],
    drawerSelectors: ['[data-testid="cart-drawer"]', '[role="dialog"]'],
    productTitleSelectors: [".pdp-name", ".pdp-title", "h1"],
    productPriceSelectors: [".pdp-price strong", ".pdp-price"],
    hints: "Open the Myntra Bag or Checkout Price Details so Total Amount is visible, then refresh.",
  });
})(typeof globalThis !== "undefined" ? globalThis : self);
