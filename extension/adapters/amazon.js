(function (root) {
  "use strict";
  root.RukPayAdapters?.registerAdapter({
    name: "Amazon",
    hosts: ["amazon.in"],
    cartPathRe: /(?:gp\/cart|gp\/buy|checkout|\/cart(?:\/|$|\?)|\/spc\/|bag|payment)/i,
    productPathRe: /(?:\/dp\/|\/gp\/product\/)/i,
    rowSelectors: [".sc-list-item", "#sc-active-cart [data-asin]", ".ewc-item"],
    nameSelectors: ['.sc-product-title [aria-hidden="false"]', ".sc-product-title", ".a-truncate-cut", 'a[href*="/dp/"]'],
    drawerSelectors: ["#ewc-content", '[data-testid="cart-drawer"]'],
    productTitleSelectors: ["#productTitle", "#title"],
    productPriceSelectors: ["#corePriceDisplay_desktop_feature_div .a-price .a-offscreen", "#priceblock_ourprice", ".a-price .a-offscreen"],
    allowSubtotalAsCartTotal: true,
    hints: "Open the Amazon.in Cart or Checkout Order Summary so Items and Subtotal/Order Total are visible, then refresh.",
  });
})(typeof globalThis !== "undefined" ? globalThis : self);
