(function (root) {
  "use strict";
  root.RukPayAdapters?.registerAdapter({
    name: "Flipkart",
    hosts: ["flipkart.com"],
    cartPathRe: /(?:viewcart|checkout|cart|bag|payment)/i,
    productPathRe: /\/p\//i,
    rowSelectors: ["[data-item-index]", '[data-testid*="cart-item" i]'],
    nameSelectors: ['a[href*="/p/"]', '[class*="product-title" i]'],
    drawerSelectors: ['[data-testid="cart-drawer"]', '[role="dialog"]'],
    productTitleSelectors: ['span.VU-ZEz', 'h1 span', 'h1'],
    productPriceSelectors: ['div.Nx9bqj', '[class*="selling-price" i]'],
    hints: "Open the Flipkart cart or checkout Price Details box so Total Amount is visible, then refresh.",
  });
})(typeof globalThis !== "undefined" ? globalThis : self);
