(function (root) {
  "use strict";
  root.RukPayAdapters?.registerAdapter({
    name: "Swiggy",
    hosts: ["swiggy.com"],
    cartPathRe: /(?:checkout|cart|bag|payment|basket)/i,
    productPathRe: /(?:restaurants\/|instamart\/item|\/p\/)/i,
    rowSelectors: ['[data-test-id="cart-item"]', '[data-testid*="cart-item" i]'],
    nameSelectors: ['[data-test-id="item-name"]', '[data-testid*="item-name" i]'],
    drawerSelectors: ['[data-testid="cart-drawer"]', '[data-testid="instamart-cart-drawer"]'],
    productTitleSelectors: ['[data-testid="item-name"]', '[data-test-id="item-name"]'],
    productPriceSelectors: ['[data-testid="item-price"]', '[data-testid="normal-price-value"]'],
    hints: "Expand the Swiggy Bill Details section so Item Total and To Pay are visible, then refresh.",
  });
})(typeof globalThis !== "undefined" ? globalThis : self);
