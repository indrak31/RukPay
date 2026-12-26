// Both entry points use the original portrait film. Keep its timing independent of decoding.
(async () => {
  const panel = location.protocol === "chrome-extension:";
  const app = document.querySelector(panel ? ".app" : "#site");
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  if (motion.matches || location.hash === "#demo") return;
  try {
    if (panel) {
      if ((await chrome.storage.session.get("introShown")).introShown) return;
      const [tab] = await chrome.tabs.query({ currentWindow: true, active: true });
      if (tab?.url && /checkout|cart|basket|bag|payment|#demo/i.test(tab.url)) return;
      await chrome.storage.session.set({ introShown: true });
    } else {
      if (sessionStorage.getItem("rukpay.intro")) return;
      sessionStorage.setItem("rukpay.intro", "1");
    }
  } catch { return; }
  if (!app || document.querySelector(".has-cart")) return;
  const layer = document.createElement("div");
  layer.id = "splash-screen";
  layer.innerHTML = '<video muted playsinline aria-hidden="true"></video><button type="button" aria-label="Skip intro">Skip</button>';
  const film = layer.querySelector("video");
  film.muted = true;
  film.src = panel ? "rukpay-splash.mp4" : "/assets/rukpay-splash.mp4";
  const events = new AbortController();
  const options = { signal: events.signal };
  let timer;
  function close(immediate = false) {
    events.abort();
    clearTimeout(timer);
    film.pause();
    app.inert = false;
    layer.inert = true;
    if (immediate) return layer.remove();
    layer.classList.add("fade");
    setTimeout(() => layer.remove(), 330);
  }
  document.body.prepend(layer);
  app.inert = true;
  layer.querySelector("button").focus({preventScroll:true});
  layer.addEventListener("click", () => close(true), options);
  window.addEventListener("keydown", e => {
    if (["Escape", "Enter", " "].includes(e.key)) {
      e.preventDefault();
      close(true);
    }
  }, options);
  window.addEventListener("hashchange", () => close(true), options);
  window.addEventListener("rukpay:bill", () => close(true), options);
  motion.addEventListener("change", () => close(true), options);
  film.addEventListener("loadedmetadata", () => {
    if (Number.isFinite(film.duration) && film.duration > 0) film.playbackRate = film.duration / 2.0;
  }, options);
  // Browsers without an MP4 decoder still show the supplied dark-background wordmark.
  film.addEventListener("playing", () => layer.classList.add("playing"), options);
  film.play().catch(() => film.hidden = true);
  timer = setTimeout(() => close(), 2000);
})();
