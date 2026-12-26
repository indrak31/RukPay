(function (root) {
  "use strict";
  root.RukPayAdapters?.registerAdapter({
    name: "Zomato",
    hosts: ["zomato.com"],
    cartPathRe: /(?:checkout|cart|bag|payment|basket|order)/i,
    productPathRe: /\/order\//i,
    rowSelectors: ["[data-cart-item]", '[data-testid*="cart-item" i]'],
    nameSelectors: ['[itemprop="name"]', '[data-testid*="name" i]'],
    drawerSelectors: ['[data-testid="cart-drawer"]', '[role="dialog"]'],
    productTitleSelectors: ['[itemprop="name"]', 'h1'],
    productPriceSelectors: ['[itemprop="price"]'],
    hints: "Open the Zomato cart/checkout summary showing Item Total and Grand Total, then refresh.",
  });
})(typeof globalThis !== "undefined" ? globalThis : self);
