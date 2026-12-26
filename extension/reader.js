// Thin MV3 content script orchestrating merchant adapters, MutationObserver,
// SPA navigation detection, active tab port lifecycle, and Show in store.
(() => {
  const Adapters = globalThis.RukPayAdapters;
  const Reader = globalThis.RukPayCartReader;
  if (!Adapters || !Reader) return;

  const adapter = Adapters.matchAdapter(location.hostname);
  if (!adapter) return;

  let session = null;
  let order = null;
  const feeTargets = new Map();

  function read() {
    const snap = Reader.readPageSnapshot(adapter, feeTargets);
    if (snap.state === "cart_detected" || snap.state === "checkout_detected") {
      if (!session || order !== snap.orderKey) session = crypto.randomUUID();
      order = snap.orderKey;
      const { orderKey, ...rest } = snap;
      return { ...rest, session };
    }
    if (snap.state === "incomplete_checkout") {
      if (snap.conflict) {
        return { ...snap };
      }
      if (!session || order !== snap.orderKey) session = crypto.randomUUID();
      order = snap.orderKey;
      const { orderKey, ...rest } = snap;
      return { ...rest, session };
    }
    session = null;
    order = null;
    return snap;
  }

  chrome.runtime.onConnect.addListener((port) => {
    if (port.name !== "rukpay-bill") return;
    let previous = "";
    let timer;
    let deadline;

    function check(force = false) {
      const result = read();
      const key = JSON.stringify(result);
      if (force || previous !== key) {
        try {
          port.postMessage({ result });
        } catch {
          return;
        }
      }
      previous = key;
    }

    const flush = () => {
      clearTimeout(timer);
      clearTimeout(deadline);
      deadline = null;
      check();
    };

    const queue = () => {
      clearTimeout(timer);
      timer = setTimeout(flush, 280);
      deadline ??= setTimeout(flush, 1200);
    };

    const observer = new MutationObserver(queue);
    observer.observe(document.documentElement, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
      attributeFilter: [
        "data-order-id",
        "data-testid",
        "role",
        "inert",
        "hidden",
        "aria-hidden",
        "aria-checked",
        "checked",
        "value",
        "open",
        "class",
        "style",
      ],
    });
    document.addEventListener("change", queue, true);
    window.addEventListener("popstate", queue);
    window.navigation?.addEventListener("navigatesuccess", queue);

    port.onMessage.addListener((msg) => {
      if (!msg?.show) return check(true);
      const snapshot = read();
      const target = feeTargets.get(msg.show);
      if (
        previous !== JSON.stringify(snapshot) ||
        !target ||
        !Adapters.isVisible(target.el) ||
        Adapters.visibleText(target.el) !== target.raw
      ) {
        check(true);
        return;
      }
      const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
      target.el.scrollIntoView({
        block: "center",
        behavior: reduce ? "instant" : "smooth",
      });
      target.el.animate(
        [{ outline: "3px solid #FF4D2D" }, { outline: "3px solid #FF4D2D" }],
        1700,
      );
    });

    port.onDisconnect.addListener(() => {
      clearTimeout(timer);
      clearTimeout(deadline);
      observer.disconnect();
      document.removeEventListener("change", queue, true);
      window.removeEventListener("popstate", queue);
      window.navigation?.removeEventListener("navigatesuccess", queue);
    });

    check(true);
  });

  if (chrome.runtime?.onMessage) {
    chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
      if (msg?.type !== "RUKPAY_HIGHLIGHT_FEE") return;
      const norm = (s) => String(s || "").toLowerCase().replace(/[|·•\-_]+/g, " ").replace(/\s+/g, " ").trim();
      const q = norm(msg.query);
      if (!q) { sendResponse({ ok: false }); return; }
      const qTokens = q.split(" ").filter((t) => t.length >= 3);
      read();
      let found = null;
      for (const [k, target] of feeTargets.entries()) {
        if (!target || !Adapters.isVisible(target.el)) continue;
        const hay = norm(k + " " + target.raw);
        if (hay.includes(q) || (qTokens.length > 0 && qTokens.some((t) => hay.includes(t)))) {
          found = target;
          break;
        }
      }
      if (!found) { sendResponse({ ok: false, reason: "not_found" }); return; }
      const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
      found.el.scrollIntoView({ block: "center", behavior: reduce ? "instant" : "smooth" });
      found.el.animate([{ outline: "3px solid #FF4D2D" }, { outline: "3px solid #FF4D2D" }], 1700);
      sendResponse({ ok: true });
    });
  }
})();
