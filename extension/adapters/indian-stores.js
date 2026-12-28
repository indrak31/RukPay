/**
 * Expanded Indian store adapters for RukPay (food, QSR, quick-commerce, grocery,
 * electronics, fashion, beauty, pharmacy, movies, and travel).
 * Reuses the read-only Generic DOM rules — zero scraping, zero auto-clicks.
 */
(function (root) {
  "use strict";

  const A = root.RukPayAdapters;
  if (!A || typeof A.registerAdapter !== "function") return;

  const base = A.getGenericAdapter() || {
    cartPathRe: /(?:checkout|cart|bag|payment|basket|order|summary|booking)/i,
    productPathRe: /(?:\/product|\/item|\/dp\/|\/p\/|\/buy\/|\/menu\/)/i,
    rowSelectors: [],
    nameSelectors: [],
    drawerSelectors: ['[data-testid="cart-drawer"]', '[role="dialog"]'],
    productTitleSelectors: ['h1[itemprop="name"]', "main h1", "h1"],
    productPriceSelectors: ['[itemprop="price"]', '[data-testid*="price" i]'],
  };

  const STORES = [
    // Food delivery & aggregators
    { name: "Magicpin", category: "food", hosts: ["magicpin.in"] },
    { name: "EatClub", category: "food", hosts: ["eatclub.in", "box8.in"] },

    // QSR / direct restaurant chains (often cheaper than delivery apps!)
    { name: "McDonald's", category: "food", hosts: ["mcdelivery.co.in"] },
    { name: "KFC", category: "food", hosts: ["online.kfc.co.in", "kfc.co.in"] },
    { name: "Burger King", category: "food", hosts: ["burgerking.in"] },
    { name: "Domino's", category: "food", hosts: ["dominos.co.in"] },
    { name: "Pizza Hut", category: "food", hosts: ["pizzahut.co.in"] },
    { name: "Subway", category: "food", hosts: ["subway.in"] },
    { name: "Biryani By Kilo", category: "food", hosts: ["biryanibykilo.com"] },

    // Quick-commerce & grocery
    { name: "BigBasket", category: "grocery", hosts: ["bigbasket.com"] },
    { name: "JioMart", category: "grocery", hosts: ["jiomart.com"] },
    { name: "DMart Ready", category: "grocery", hosts: ["dmart.in"] },
    { name: "Dunzo", category: "grocery", hosts: ["dunzo.com"] },

    // E-commerce & electronics
    { name: "Meesho", category: "ecommerce", hosts: ["meesho.com"] },
    { name: "Croma", category: "electronics", hosts: ["croma.com"] },
    { name: "Reliance Digital", category: "electronics", hosts: ["reliancedigital.in"] },
    { name: "Vijay Sales", category: "electronics", hosts: ["vijaysales.com"] },
    { name: "Tata CLiQ", category: "ecommerce", hosts: ["tatacliq.com"] },
    { name: "Tata Neu", category: "ecommerce", hosts: ["tataneu.com"] },
    { name: "Snapdeal", category: "ecommerce", hosts: ["snapdeal.com"] },
    { name: "FirstCry", category: "ecommerce", hosts: ["firstcry.com"] },

    // Fashion & beauty
    { name: "Ajio", category: "fashion", hosts: ["ajio.com"] },
    { name: "Nykaa", category: "beauty", hosts: ["nykaa.com", "nykaafashion.com"] },
    { name: "Lenskart", category: "fashion", hosts: ["lenskart.com"] },
    { name: "Purplle", category: "beauty", hosts: ["purplle.com"] },
    { name: "Bewakoof", category: "fashion", hosts: ["bewakoof.com"] },

    // Pharmacy & health
    { name: "Tata 1mg", category: "pharmacy", hosts: ["1mg.com"] },
    { name: "PharmEasy", category: "pharmacy", hosts: ["pharmeasy.in"] },
    { name: "Apollo 24/7", category: "pharmacy", hosts: ["apollo247.com"] },
    { name: "Netmeds", category: "pharmacy", hosts: ["netmeds.com"] },

    // Entertainment & travel
    { name: "BookMyShow", category: "travel", hosts: ["bookmyshow.com"] },
    { name: "District", category: "travel", hosts: ["district.in"] },
    { name: "MakeMyTrip", category: "travel", hosts: ["makemytrip.com"] },
    { name: "Goibibo", category: "travel", hosts: ["goibibo.com"] },
    { name: "Cleartrip", category: "travel", hosts: ["cleartrip.com"] },
    { name: "Ixigo", category: "travel", hosts: ["ixigo.com"] },
    { name: "RedBus", category: "travel", hosts: ["redbus.in"] },
  ];

  const CART_RE = /(?:checkout|cart|bag|payment|basket|order|summary|booking|review|trip|seat)/i;
  const PRODUCT_RE = /(?:\/product|\/item|\/dp\/|\/p\/|\/buy\/|\/menu\/|\/restaurant|\/movies\/|\/hotels\/)/i;

  for (const s of STORES) {
    A.registerAdapter({
      name: s.name,
      category: s.category,
      hosts: s.hosts,
      cartPathRe: CART_RE,
      productPathRe: PRODUCT_RE,
      rowSelectors: base.rowSelectors,
      nameSelectors: base.nameSelectors,
      drawerSelectors: base.drawerSelectors,
      productTitleSelectors: base.productTitleSelectors,
      productPriceSelectors: base.productPriceSelectors,
      hints: `Open your ${s.name} cart/checkout with a visible bill total, then click Check cart.`,
    });
  }
})(typeof globalThis !== "undefined" ? globalThis : self);
