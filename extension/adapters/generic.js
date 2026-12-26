(function (root) {
  "use strict";
  root.RukPayAdapters?.registerAdapter({
    name: "Generic",
    hosts: [],
    cartPathRe: /(?:checkout|cart|bag|payment|basket)/i,
    productPathRe: /(?:\/product|\/item|\/dp\/|\/p\/)/i,
    rowSelectors: [
      '[data-testid*="cart-item" i]',
      '[data-testid*="cartItem" i]',
      '[data-test-id="cart-item"]',
      '[class*="cart-item" i]',
      '[class*="cartItem" i]',
      ".sc-list-item",
      "[data-item-index]",
      '[itemtype$="/Product"]',
      "[data-cart-item]",
    ],
    nameSelectors: [
      '.sc-product-title [aria-hidden="false"]',
      ".sc-product-title",
      ".a-truncate-cut",
      '[itemprop="name"]',
      '[data-testid*="name" i]',
      '[class*="item-name" i]',
      '[class*="product-title" i]',
      'a[href*="/dp/"]',
      'a[href*="/p/"]',
      "h3",
      "h4",
    ],
    drawerSelectors: ['[data-testid="cart-drawer"]', '[role="dialog"]'],
    productTitleSelectors: ['h1[itemprop="name"]', "main h1", "h1"],
    productPriceSelectors: ['[itemprop="price"]', '[data-testid*="price" i]'],
    hints: "Open a cart with a single visible order total, then refresh.",
  });
})(typeof globalThis !== "undefined" ? globalThis : self);
