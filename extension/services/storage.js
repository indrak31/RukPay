/**
 * RukPay merchant storage helpers (wraps chrome.storage.local safely).
 */
(function (root) {
  "use strict";

  const SUPPORTED_HOSTS = [
    // Core 7 (dedicated adapters)
    ["swiggy.com", "Swiggy"],
    ["zomato.com", "Zomato"],
    ["amazon.in", "Amazon"],
    ["flipkart.com", "Flipkart"],
    ["blinkit.com", "Blinkit"],
    ["zeptonow.com", "Zepto"],
    ["zepto.com", "Zepto"],
    ["myntra.com", "Myntra"],
    // Food & QSR chains
    ["magicpin.in", "Magicpin"],
    ["eatclub.in", "EatClub"],
    ["box8.in", "EatClub"],
    ["mcdelivery.co.in", "McDonald's"],
    ["online.kfc.co.in", "KFC"],
    ["kfc.co.in", "KFC"],
    ["burgerking.in", "Burger King"],
    ["dominos.co.in", "Domino's"],
    ["pizzahut.co.in", "Pizza Hut"],
    ["subway.in", "Subway"],
    ["biryanibykilo.com", "Biryani By Kilo"],
    // Quick-commerce & grocery
    ["bigbasket.com", "BigBasket"],
    ["jiomart.com", "JioMart"],
    ["dmart.in", "DMart Ready"],
    ["dunzo.com", "Dunzo"],
    // E-commerce & electronics
    ["meesho.com", "Meesho"],
    ["croma.com", "Croma"],
    ["reliancedigital.in", "Reliance Digital"],
    ["vijaysales.com", "Vijay Sales"],
    ["tatacliq.com", "Tata CLiQ"],
    ["tataneu.com", "Tata Neu"],
    ["snapdeal.com", "Snapdeal"],
    ["firstcry.com", "FirstCry"],
    // Fashion & beauty
    ["ajio.com", "Ajio"],
    ["nykaa.com", "Nykaa"],
    ["nykaafashion.com", "Nykaa"],
    ["lenskart.com", "Lenskart"],
    ["purplle.com", "Purplle"],
    ["bewakoof.com", "Bewakoof"],
    // Pharmacy & health
    ["1mg.com", "Tata 1mg"],
    ["pharmeasy.in", "PharmEasy"],
    ["apollo247.com", "Apollo 24/7"],
    ["netmeds.com", "Netmeds"],
    // Movies & travel
    ["bookmyshow.com", "BookMyShow"],
    ["district.in", "District"],
    ["makemytrip.com", "MakeMyTrip"],
    ["goibibo.com", "Goibibo"],
    ["cleartrip.com", "Cleartrip"],
    ["ixigo.com", "Ixigo"],
    ["redbus.in", "RedBus"],
  ];

  const STORE_URLS = {
    Swiggy: "https://www.swiggy.com/",
    Zomato: "https://www.zomato.com/",
    Amazon: "https://www.amazon.in/",
    Flipkart: "https://www.flipkart.com/",
    Zepto: "https://www.zepto.com/",
    Myntra: "https://www.myntra.com/",
    Blinkit: "https://blinkit.com/",
    Magicpin: "https://magicpin.in/",
    EatClub: "https://eatclub.in/",
    "McDonald's": "https://www.mcdelivery.co.in/",
    KFC: "https://online.kfc.co.in/",
    "Burger King": "https://www.burgerking.in/",
    "Domino's": "https://pizzaonline.dominos.co.in/",
    "Pizza Hut": "https://www.pizzahut.co.in/",
    Subway: "https://subway.in/",
    "Biryani By Kilo": "https://biryanibykilo.com/",
    BigBasket: "https://www.bigbasket.com/",
    JioMart: "https://www.jiomart.com/",
    "DMart Ready": "https://www.dmart.in/",
    Dunzo: "https://www.dunzo.com/",
    Meesho: "https://www.meesho.com/",
    Croma: "https://www.croma.com/",
    "Reliance Digital": "https://www.reliancedigital.in/",
    "Vijay Sales": "https://www.vijaysales.com/",
    "Tata CLiQ": "https://www.tatacliq.com/",
    "Tata Neu": "https://www.tataneu.com/",
    Snapdeal: "https://www.snapdeal.com/",
    FirstCry: "https://www.firstcry.com/",
    Ajio: "https://www.ajio.com/",
    Nykaa: "https://www.nykaa.com/",
    Lenskart: "https://www.lenskart.com/",
    Purplle: "https://www.purplle.com/",
    Bewakoof: "https://www.bewakoof.com/",
    "Tata 1mg": "https://www.1mg.com/",
    PharmEasy: "https://pharmeasy.in/",
    "Apollo 24/7": "https://www.apollo247.com/",
    Netmeds: "https://www.netmeds.com/",
    BookMyShow: "https://in.bookmyshow.com/",
    District: "https://www.district.in/",
    MakeMyTrip: "https://www.makemytrip.com/",
    Goibibo: "https://www.goibibo.com/",
    Cleartrip: "https://www.cleartrip.com/",
    Ixigo: "https://www.ixigo.com/",
    RedBus: "https://www.redbus.in/",
  };

  const STORE_CATEGORIES = {
    Swiggy: "food",
    Zomato: "food",
    Magicpin: "food",
    EatClub: "food",
    "McDonald's": "food",
    KFC: "food",
    "Burger King": "food",
    "Domino's": "food",
    "Pizza Hut": "food",
    Subway: "food",
    "Biryani By Kilo": "food",
    Blinkit: "grocery",
    Zepto: "grocery",
    BigBasket: "grocery",
    JioMart: "grocery",
    "DMart Ready": "grocery",
    Dunzo: "grocery",
    Amazon: "ecommerce",
    Flipkart: "ecommerce",
    Meesho: "ecommerce",
    "Tata CLiQ": "ecommerce",
    "Tata Neu": "ecommerce",
    Snapdeal: "ecommerce",
    FirstCry: "ecommerce",
    Croma: "electronics",
    "Reliance Digital": "electronics",
    "Vijay Sales": "electronics",
    Myntra: "fashion",
    Ajio: "fashion",
    Lenskart: "fashion",
    Bewakoof: "fashion",
    Nykaa: "beauty",
    Purplle: "beauty",
    "Tata 1mg": "pharmacy",
    PharmEasy: "pharmacy",
    "Apollo 24/7": "pharmacy",
    Netmeds: "pharmacy",
    BookMyShow: "travel",
    District: "travel",
    MakeMyTrip: "travel",
    Goibibo: "travel",
    Cleartrip: "travel",
    Ixigo: "travel",
    RedBus: "travel",
  };

  function getSearchUrl(merchant, query) {
    const q = encodeURIComponent(String(query || "").trim());
    if (!q) return STORE_URLS[merchant] || null;
    const templates = {
      Swiggy: `https://www.swiggy.com/search?query=${q}`,
      Zomato: `https://www.zomato.com/search?q=${q}`,
      Blinkit: `https://blinkit.com/s/?q=${q}`,
      Zepto: `https://www.zeptonow.com/search?query=${q}`,
      BigBasket: `https://www.bigbasket.com/ps/?q=${q}`,
      JioMart: `https://www.jiomart.com/search/${q}`,
      Amazon: `https://www.amazon.in/s?k=${q}`,
      Flipkart: `https://www.flipkart.com/search?q=${q}`,
      Meesho: `https://www.meesho.com/search?q=${q}`,
      Croma: `https://www.croma.com/searchB?q=${q}`,
      "Reliance Digital": `https://www.reliancedigital.in/search?q=${q}`,
      "Tata CLiQ": `https://www.tatacliq.com/search/?text=${q}`,
      Myntra: `https://www.myntra.com/${q}`,
      Ajio: `https://www.ajio.com/search/?text=${q}`,
      Nykaa: `https://www.nykaa.com/search/result/?q=${q}`,
      "Tata 1mg": `https://www.1mg.com/search/all?name=${q}`,
      PharmEasy: `https://pharmeasy.in/search/all?name=${q}`,
      Netmeds: `https://www.netmeds.com/catalogsearch/result?q=${q}`,
    };
    return templates[merchant] || STORE_URLS[merchant] || null;
  }

  const STOP_TOKENS = new Set([
    "the", "and", "for", "with", "from", "new", "buy", "online", "india",
    "pc", "pcs", "piece", "pieces", "pack", "qty", "gm", "g", "kg", "ml", "l",
    "small", "medium", "large", "reg", "regular", "classic", "single", "double",
    "only", "set", "box", "combo", "meal",
  ]);

  function normalizeItemTokens(name) {
    const cleaned = String(name || "")
      .toLowerCase()
      .replace(/[^a-z0-9\s]+/g, " ")
      .replace(/\b\d+(?:g|gm|kg|ml|l|pc|pcs)?\b/g, " ")
      .split(/\s+/)
      .filter((t) => t.length >= 2 && !STOP_TOKENS.has(t));
    return [...new Set(cleaned)];
  }

  /**
   * Computes deterministic token overlap between two item names (0..1).
   * Example: "McSpicy Paneer Burger (1 pc)" vs "McSpicy Paneer" -> >= 0.67 match.
   */
  function scoreItemMatch(a, b) {
    const ta = normalizeItemTokens(a);
    const tb = normalizeItemTokens(b);
    if (ta.length === 0 || tb.length === 0) return 0;
    const setB = new Set(tb);
    let overlap = 0;
    for (const t of ta) {
      if (setB.has(t)) overlap++;
    }
    if (overlap === 0) return 0;
    const minLen = Math.min(ta.length, tb.length);
    const unionLen = new Set([...ta, ...tb]).size;
    const containment = overlap / minLen;
    const jaccard = overlap / unionLen;
    return Number((containment * 0.65 + jaccard * 0.35).toFixed(3));
  }

  /**
   * Compares active cart against real scanned peer tabs in the same category.
   * Uses exact integer-paise totals and prioritizes item-name matches.
   * Zero fabricated prices — strictly real observed tabs.
   */
  function findBestPeerComparisons(activeCart, peerIntercepts, currentPaise, maxResults = 2) {
    if (!activeCart?.merchant) return [];
    const merchant = activeCart.merchant;
    const myCat = STORE_CATEGORIES[merchant];
    const myItems = (activeCart.items || []).map((it) => it?.name || "").filter(Boolean);
    const twoHoursAgo = Date.now() - 2 * 60 * 60 * 1000;

    const results = [];
    for (const peer of peerIntercepts || []) {
      if (!peer || !peer.merchant || peer.merchant === merchant) continue;
      if (!Number.isFinite(peer.total_paise) || peer.total_paise <= 0) continue;
      if (peer.capturedAt && peer.capturedAt < twoHoursAgo) continue;
      if (myCat && STORE_CATEGORIES[peer.merchant] && STORE_CATEGORIES[peer.merchant] !== myCat) continue;

      const peerItems = Array.isArray(peer.itemNames) && peer.itemNames.length
        ? peer.itemNames
        : peer.firstItem ? [peer.firstItem] : [];

      let bestScore = 0;
      let matchedLabel = "";
      for (const mi of myItems) {
        for (const pi of peerItems) {
          const s = scoreItemMatch(mi, pi);
          if (s > bestScore) {
            bestScore = s;
            matchedLabel = pi;
          }
        }
      }

      const diffPaise = currentPaise - peer.total_paise;
      results.push({
        tabId: peer.tabId,
        merchant: peer.merchant,
        total_paise: peer.total_paise,
        diffPaise,
        cheaper: diffPaise > 0,
        itemMatched: bestScore >= 0.55,
        matchScore: bestScore,
        matchedLabel: bestScore >= 0.55 ? matchedLabel : "",
      });
    }

    results.sort((a, b) => {
      if (a.itemMatched !== b.itemMatched) return a.itemMatched ? -1 : 1;
      if (a.cheaper !== b.cheaper) return a.cheaper ? -1 : 1;
      return b.diffPaise - a.diffPaise;
    });
    return results.slice(0, maxResults);
  }

  /**
   * Returns 1-click compare links to peer Indian stores in the same category.
   * Zero scraped/fake prices — strictly honest deep links to check live prices yourself.
   */
  function getComparePeers(merchant, query = "", maxPeers = 4) {
    const cat = STORE_CATEGORIES[merchant];
    if (!cat) return [];
    const peers = Object.entries(STORE_CATEGORIES)
      .filter(([name, c]) => c === cat && name !== merchant)
      .map(([name]) => ({ name, url: getSearchUrl(name, query) }))
      .filter((p) => Boolean(p.url));
    return peers.slice(0, maxPeers);
  }

  function detectMerchantFromUrl(urlStr) {
    try {
      const host = new URL(urlStr).hostname.toLowerCase();
      return (
        SUPPORTED_HOSTS.find(([h]) => host === h || host.endsWith("." + h))?.[1] ||
        null
      );
    } catch {
      return null;
    }
  }

  function safeHostname(urlStr) {
    try {
      const u = new URL(urlStr);
      if (u.protocol === "chrome:" || u.protocol === "chrome-extension:") return u.protocol + "//" + u.hostname;
      return u.hostname.replace(/^www\./, "");
    } catch {
      return "";
    }
  }

  const api = {
    SUPPORTED_HOSTS,
    STORE_URLS,
    STORE_CATEGORIES,
    detectMerchantFromUrl,
    getSearchUrl,
    getComparePeers,
    normalizeItemTokens,
    scoreItemMatch,
    findBestPeerComparisons,
    safeHostname,
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.RukPayStorage = api;
})(typeof globalThis !== "undefined" ? globalThis : self);
