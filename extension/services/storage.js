/**
 * RukPay merchant storage helpers (wraps chrome.storage.local safely).
 */
(function (root) {
  "use strict";

  const SUPPORTED_HOSTS = [
    ["swiggy.com", "Swiggy"],
    ["zomato.com", "Zomato"],
    ["amazon.in", "Amazon"],
    ["flipkart.com", "Flipkart"],
    ["blinkit.com", "Blinkit"],
    ["zeptonow.com", "Zepto"],
    ["zepto.com", "Zepto"],
    ["myntra.com", "Myntra"],
  ];

  const STORE_URLS = {
    Swiggy: "https://www.swiggy.com/",
    Zomato: "https://www.zomato.com/",
    Amazon: "https://www.amazon.in/",
    Flipkart: "https://www.flipkart.com/",
    Zepto: "https://www.zepto.com/",
    Myntra: "https://www.myntra.com/",
    Blinkit: "https://blinkit.com/",
  };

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

  const api = { SUPPORTED_HOSTS, STORE_URLS, detectMerchantFromUrl, safeHostname };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.RukPayStorage = api;
})(typeof globalThis !== "undefined" ? globalThis : self);
