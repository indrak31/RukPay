(() => {
  if (!["localhost", "127.0.0.1"].includes(location.hostname) || !document.documentElement.hasAttribute("data-rukpay-simulator") || new URLSearchParams(location.search).get("overlay") !== "1") return;
  if (window.__rukpayLoaded) return;
  window.__rukpayLoaded = true;

  let currentOverlay = null;
  let lastSignature = "";
  let scanSeq = 0;
  let scanTimer = null;
  let currentLanguage = "hi-IN";
  let currentTheme = "light";
  let holidaySnowEnabled = true;
  let overlaySnowRaf = null;
  let overlayFlakes = [];
  let pendingCandidates = [];
  let activeCartSnapshot = null;
  let lastAuditData = null;
  let lastAuditSteps = [];
  let lastAuditDurationMs = 0;
  let traceExpanded = false;
  let isExpanded = false;

  // Audio playback state
  let lastAudioEl = null;
  let alertPlaying = false;

  // Live conversational voice & chat state
  let chatHistory = [];
  let chatOpen = false;
  let voiceModeActive = false;
  let voiceState = "idle"; // idle | listening | transcribing | thinking | speaking
  let voiceTurnSeq = 0;
  let noSpeechCount = 0;
  let mediaStream = null;
  let mediaRecorder = null;
  let recordedChunks = [];
  let audioCtx = null;
  let analyser = null;
  let vadRaf = null;
  let speechDetected = false;
  let speechStartedAt = 0;
  let silenceStartedAt = 0;
  let turnStartedAt = 0;
  let voiceDiscardTurn = false;
  let voiceStatusSub = "";
  let voiceNote = "";
  let voiceNoteIsMicBlock = false;
  let chatSending = false;
  let offscreenPort = null;

  const HOLIDAY_START = new Date("2026-12-15T00:00:00").getTime();
  const HOLIDAY_END = new Date("2027-01-03T00:00:00").getTime();
  const inHolidayWindow = Date.now() >= HOLIDAY_START && Date.now() < HOLIDAY_END;
  const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;

  const SPEECH_RMS_THRESHOLD = 0.026;
  const SILENCE_SEND_MS = 1400;
  const NO_SPEECH_TIMEOUT_MS = 6500;
  const MAX_TURN_MS = 12000;
  const MIN_RECORD_MS = 380;

  const ICONS = {
    scan: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 7V5a2 2 0 0 1 2-2h2M17 3h2a2 2 0 0 1 2 2v2M21 17v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2"/><path d="M7 12h10"/></svg>',
    panel: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M15 4v16"/></svg>',
    minimize: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M5 12h14"/></svg>',
    close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>',
    check: '<svg class="rp-check" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>',
    alert: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 8v4m0 4h.01"/></svg>',
    chev: '<svg class="rp-chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>',
    trash: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/></svg>',
    clock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
    mic: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><path d="M12 19v3"/></svg>',
    send: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m22 2-7 20-4-9-9-4Z"/><path d="M22 2 11 13"/></svg>',
    volume: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/></svg>',
    stop: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="6" y="6" width="12" height="12" rx="2"/></svg>',
    translate: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 8 6 6"/><path d="m4 14 6-6 2-3"/><path d="M2 5h12"/><path d="M7 2h1"/><path d="m22 22-5-10-5 10"/><path d="M14 18h6"/></svg>',
    spinner: '<svg class="rp-spin" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M21 12a9 9 0 1 1-6.219-8.56"/></svg>'
  };

  function parseRupeesToPaise(text) {
    if (!text) return 0;
    const m = String(text).replace(/,/g, "").match(/₹\s*(\d+(?:\.\d{1,2})?)|Rs\.?\s*(\d+(?:\.\d{1,2})?)/i);
    if (!m) return 0;
    const n = parseFloat(m[1] || m[2] || "0");
    return Number.isFinite(n) ? Math.round(n * 100) : 0;
  }

  function formatInrPaise(paise) {
    const sign = paise < 0 ? "-" : "";
    const abs = Math.abs(Math.round(Number(paise) || 0));
    const r = Math.floor(abs / 100);
    const p = abs % 100;
    return p === 0 ? `${sign}₹${r.toLocaleString("en-IN")}` : `${sign}₹${r.toLocaleString("en-IN")}.${String(p).padStart(2, "0")}`;
  }

  const TAG_LABELS = {
    unclassified_difference: "Unexplained difference",
    tax_discrepancy: "Tax discrepancy",
    default_selected_addon: "Pre-ticked add-on",
    pre_ticked_tip: "Pre-ticked tip",
    pre_ticked_donation: "Pre-ticked donation",
    late_night_impulse: "Late-night order",
    high_demand_surge: "Surge fee",
    surge_fee: "Surge fee",
    platform_fee: "Platform fee",
    packaging_charge: "Packaging fee",
    handling_charge: "Handling fee",
    small_cart_fee: "Small cart fee",
    inflated_mrp: "Inflated MRP",
    budget_exceeded: "Over budget"
  };

  function humanizeTag(raw) {
    const text = String(raw || "").trim();
    if (!text) return "";
    const key = text.toLowerCase();
    if (TAG_LABELS[key]) return TAG_LABELS[key];
    if (text.includes("_")) {
      const spaced = text.replace(/_/g, " ").replace(/\s+/g, " ").trim();
      return spaced.charAt(0).toUpperCase() + spaced.slice(1);
    }
    return text;
  }

  function escapeHtml(s) {
    return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }

  function getOverlayLogoUrl(theme) {
    const file = theme === "dark" ? "icons/rukpay-wordmark-dark.png" : "icons/rukpay-wordmark-light.png";
    return chrome.runtime.getURL(file);
  }

  function getOverlayMascotUrl(theme) {
    const file = theme === "dark" ? "icons/mascot-dark.png" : "icons/mascot-light.png";
    return chrome.runtime.getURL(file);
  }

  function getStableCartId(merchant, items, source) {
    const sig = (items || [])
      .map((it) => `${String(it.name || "").toLowerCase()}:${Math.round((it.price || 0) * 100)}:${it.qty || 1}`)
      .sort()
      .join("|");
    const raw = `${source}::${String(merchant || "").toLowerCase()}::${sig}`;
    let h = 0x811c9dc5;
    for (let i = 0; i < raw.length; i++) {
      h ^= raw.charCodeAt(i);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    return `cart-${String(merchant || "checkout").toLowerCase().replace(/[^a-z0-9]/g, "")}-${h.toString(16).padStart(8, "0")}`;
  }

  function extractFromSimulator() {
    const root = document.querySelector("[data-rukpay-merchant]");
    if (!root) return null;
    const merchant = root.getAttribute("data-rukpay-merchant");
    if (!merchant) return null;

    const items = [];
    root.querySelectorAll("[data-rukpay-item]").forEach((el, idx) => {
      const price = parseFloat(el.getAttribute("data-price") || "0") || 0;
      const mrp = parseFloat(el.getAttribute("data-mrp") || "0") || 0;
      const qty = parseInt(el.getAttribute("data-qty") || "1", 10) || 1;
      items.push({
        id: `sim-item-${idx + 1}`,
        name: el.getAttribute("data-rukpay-item") || "Item",
        price,
        price_paise: Math.round(price * 100),
        mrp: mrp > 0 ? mrp : null,
        qty,
        source: "simulator"
      });
    });

    const fees = [];
    root.querySelectorAll("[data-rukpay-fee]").forEach((el, idx) => {
      const label = el.getAttribute("data-rukpay-fee") || "Charge";
      const amount = parseFloat(el.getAttribute("data-amount") || "0") || 0;
      const checkbox = el.querySelector('input[type="checkbox"]');
      const active = checkbox ? checkbox.checked : true;
      const explicitCategory = el.getAttribute("data-category") || (checkbox ? "optional_addon" : "required_charge");
      const originAttr = el.getAttribute("data-selection-origin");
      const removableAttr = el.getAttribute("data-removable");
      const selectionState = checkbox
        ? (checkbox.checked ? (originAttr || "unknown") : "unselected")
        : "required";
      const removable = removableAttr === "true" || (checkbox !== null && removableAttr !== "false");

      fees.push({
        id: `sim-fee-${idx + 1}`,
        label,
        amount,
        amount_paise: Math.round(amount * 100),
        category: explicitCategory,
        selection_state: selectionState,
        selected: active,
        removable: removable && active,
        source: "simulator",
        _el: el
      });
    });

    const subtotalPaise = items.reduce((sum, it) => sum + it.price_paise * it.qty, 0);
    const totalEl = root.querySelector("[data-rukpay-total]");
    const domTotalPaise = totalEl ? parseRupeesToPaise(totalEl.textContent) : 0;
    const activeFeesPaise = fees.filter((f) => f.selected).reduce((sum, f) => sum + f.amount_paise, 0);
    const totalPaise = domTotalPaise > 0 ? domTotalPaise : subtotalPaise + activeFeesPaise;

    const simHourEl = document.querySelector("[data-rukpay-hour]");
    const hourLocal = simHourEl ? parseInt(simHourEl.getAttribute("data-rukpay-hour") || "23", 10) : new Date().getHours();

    return {
      source: "simulator",
      merchant,
      cartId: getStableCartId(merchant, items, "simulator"),
      items,
      subtotal: subtotalPaise / 100,
      subtotal_paise: subtotalPaise,
      total: totalPaise / 100,
      total_paise: totalPaise,
      fees: fees.map(({ _el, ...rest }) => rest),
      _feeEls: fees.map((f) => ({ label: f.label, amountPaise: f.amount_paise, selectionState: f.selection_state, removable: f.removable, el: f._el })),
      hour_local: hourLocal,
      language_code: currentLanguage
    };
  }

  function collectCartData() {
    if (location.hash === "#demo" && document.querySelector("[data-rukpay-merchant]")) return extractFromSimulator();
    return null;
  }

  function buildScanSignature(cart) {
    if (!cart) return "";
    return JSON.stringify({
      s: cart.source,
      p: location.pathname,
      m: cart.merchant,
      sub: cart.subtotal_paise,
      t: cart.total_paise,
      h: cart.hour_local,
      l: cart.language_code,
      items: (cart.items || []).map((it) => [it.name, it.price_paise, it.qty]),
      fees: (cart.fees || []).map((f) => [f.label, f.amount_paise, f.category, f.selection_state, f.selected])
    });
  }

  function readSettledDomTotalPaise(cartSource) {
    if (cartSource === "simulator") {
      const el = document.querySelector("[data-rukpay-total]");
      return el ? parseRupeesToPaise(el.textContent) : null;
    }
    return null;
  }

  function findConfirmedCandidates(cart) {
    if (cart?.source !== "simulator" || !Array.isArray(cart._feeEls)) return [];
    return cart._feeEls
      .filter((entry) => entry.removable && entry.selectionState === "default_selected")
      .map((entry) => {
        const cb = entry.el?.querySelector('input[type="checkbox"]:checked');
        if (!cb) return null;
        return { label: entry.label, amountPaise: entry.amountPaise, checkbox: cb };
      })
      .filter(Boolean);
  }

  function syncOverlaySnow() {
    if (!currentOverlay) return;
    const active = inHolidayWindow && holidaySnowEnabled;
    currentOverlay.classList.toggle("rp-holiday", active);
    const canvas = currentOverlay.querySelector(".rp-snow-canvas");
    if (overlaySnowRaf) {
      cancelAnimationFrame(overlaySnowRaf);
      overlaySnowRaf = null;
    }
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    if (!active) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      return;
    }
    const draw = (ts = 0) => {
      if (!currentOverlay || !inHolidayWindow || !holidaySnowEnabled) return;
      const w = currentOverlay.clientWidth || 372;
      const h = currentOverlay.clientHeight || 360;
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      if (overlayFlakes.length === 0) {
        overlayFlakes = Array.from({ length: 14 }, () => ({
          x: Math.random() * w,
          y: Math.random() * h,
          r: 1.2 + Math.random() * 2.0,
          vy: 0.3 + Math.random() * 0.5,
          phase: Math.random() * Math.PI * 2,
          alpha: 0.24 + Math.random() * 0.26
        }));
      }
      ctx.clearRect(0, 0, w, h);
      const rgb = currentTheme === "dark" ? "255, 255, 255" : "126, 162, 200";
      const t = ts * 0.001;
      for (const f of overlayFlakes) {
        if (!reducedMotion) {
          f.y += f.vy;
          f.x += Math.sin(t * 0.9 + f.phase) * 0.3;
          if (f.y > h + 6) {
            f.y = -6;
            f.x = Math.random() * w;
          }
        }
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${rgb}, ${f.alpha})`;
        ctx.fill();
      }
      if (!reducedMotion) overlaySnowRaf = requestAnimationFrame(draw);
    };
    draw(0);
  }

  function applyOverlayTheme(theme) {
    currentTheme = theme === "dark" ? "dark" : "light";
    if (!currentOverlay) return;
    currentOverlay.classList.toggle("rp-dark", currentTheme === "dark");
    const logoUrl = getOverlayLogoUrl(currentTheme);
    const mascotUrl = getOverlayMascotUrl(currentTheme);
    currentOverlay.querySelectorAll(".rp-logo").forEach((img) => { img.src = logoUrl; });
    currentOverlay.querySelectorAll(".rp-msg-avatar").forEach((img) => { img.src = mascotUrl; });
  }

  if (chrome.storage?.local) {
    chrome.storage.local.get(["theme", "holidaySnow", "languageCode"], (res) => {
      holidaySnowEnabled = res?.holidaySnow !== false;
      currentLanguage = res?.languageCode || "hi-IN";
      applyOverlayTheme(res?.theme === "dark" ? "dark" : "light");
      syncOverlaySnow();
    });
    chrome.storage.onChanged.addListener((changes) => {
      if (changes.theme) applyOverlayTheme(changes.theme.newValue === "dark" ? "dark" : "light");
      if (changes.holidaySnow) {
        holidaySnowEnabled = changes.holidaySnow.newValue !== false;
        syncOverlaySnow();
      }
      if (changes.languageCode && changes.languageCode.newValue) {
        currentLanguage = changes.languageCode.newValue;
        lastSignature = "";
        scheduleScan();
      }
    });
  }

  function stopAudioPlayback() {
    if (lastAudioEl) {
      try { lastAudioEl.pause(); } catch {}
      lastAudioEl = null;
    }
    alertPlaying = false;
    updateFooterAudioButton();
  }

  function updateFooterAudioButton() {
    const playBtn = currentOverlay?.querySelector("#rp-play-btn");
    if (!playBtn) return;
    playBtn.innerHTML = alertPlaying
      ? `${ICONS.stop}<span>Stop alert</span>`
      : `${ICONS.volume}<span>Play alert</span>`;
  }

  function playBase64Audio(base64, mimeType = "audio/wav", { isAlert = false, onEnded = null, onError = null } = {}) {
    stopAudioPlayback();
    try {
      const audio = new Audio(`data:${mimeType};base64,${base64}`);
      audio.volume = 1.0;
      lastAudioEl = audio;
      if (isAlert) {
        alertPlaying = true;
        updateFooterAudioButton();
      }
      const finish = () => {
        if (lastAudioEl === audio) lastAudioEl = null;
        if (isAlert) {
          alertPlaying = false;
          updateFooterAudioButton();
        }
      };
      audio.addEventListener("ended", () => {
        finish();
        if (onEnded) onEnded();
      });
      audio.addEventListener("error", () => {
        finish();
        if (onError) onError(new Error("Audio playback failed."));
      });
      audio.play().catch((err) => {
        finish();
        if (onError) onError(err);
      });
      return audio;
    } catch (err) {
      if (onError) onError(err);
      return null;
    }
  }

  function updateHeaderPill() {
    const pill = currentOverlay?.querySelector("#rp-source-pill");
    if (!pill) return;
    if (voiceModeActive && voiceState !== "idle") {
      const labels = {
        listening: "Listening",
        transcribing: "Transcribing",
        thinking: "Thinking",
        speaking: "Speaking"
      };
      pill.textContent = labels[voiceState] || "Live voice";
      pill.className = "rp-source-pill rp-source-active";
      return;
    }
    const isDemo = activeCartSnapshot?.source === "simulator";
    pill.textContent = isDemo ? "Demo" : "Live";
    pill.className = `rp-source-pill ${isDemo ? "rp-source-demo" : "rp-source-live"}`;
  }

  function updateLauncherMeta(cart) {
    const meta = currentOverlay?.querySelector("#rp-launcher-meta");
    if (!meta || !cart) return;
    meta.textContent = `${cart.merchant} · ${formatInrPaise(cart.total_paise)}`;
  }

  function setExpanded(nextExpanded) {
    isExpanded = Boolean(nextExpanded);
    if (!currentOverlay) return;
    currentOverlay.classList.toggle("rp-collapsed", !isExpanded);
    if (!isExpanded) {
      stopLiveVoice({ clearNote: true });
      stopAudioPlayback();
    }
    syncOverlaySnow();
  }

  function ensureOverlay() {
    if (currentOverlay && document.body.contains(currentOverlay)) return currentOverlay;
    const logoUrl = getOverlayLogoUrl(currentTheme);
    const el = document.createElement("aside");
    el.id = "rukpay-overlay";
    el.classList.add("rp-collapsed");
    if (currentTheme === "dark") el.classList.add("rp-dark");
    el.innerHTML = `
      <canvas class="rp-snow-canvas" aria-hidden="true"></canvas>

      <div class="rp-launcher" aria-label="RukPay AI agent launcher">
        <div class="rp-launcher-brand">
          <img class="rp-logo" src="${logoUrl}" alt="RukPay" />
          <span class="rp-launcher-sep" aria-hidden="true"></span>
          <span id="rp-launcher-meta" class="rp-launcher-meta">Checkout ready</span>
        </div>
        <button type="button" id="rp-check-cart-btn" class="rp-launcher-btn">
          ${ICONS.scan}
          <span>Check cart</span>
        </button>
      </div>

      <div class="rp-panel-shell">
        <div class="rp-head">
          <div class="rp-brand">
            <img class="rp-logo" src="${logoUrl}" alt="RukPay" />
          </div>
          <div class="rp-head-right">
            <span id="rp-source-pill" class="rp-source-pill rp-source-demo">Demo</span>
            <button type="button" class="rp-icon-btn" id="rp-sidepanel-btn" title="Open Side Panel" aria-label="Open Side Panel">${ICONS.panel}</button>
            <button type="button" class="rp-icon-btn" id="rp-min-btn" title="Minimize" aria-label="Minimize">${ICONS.minimize}</button>
            <button type="button" class="rp-icon-btn" id="rp-close-btn" title="Dismiss" aria-label="Dismiss">${ICONS.close}</button>
          </div>
        </div>

        <div id="rp-body" class="rp-body"></div>

        <form id="rp-composer" class="rp-composer rp-is-hidden" autocomplete="off">
          <input id="rp-composer-input" class="rp-composer-input" type="text" maxlength="400" placeholder="Ask about this bill…" aria-label="Ask RukPay about this bill" />
          <button type="button" id="rp-composer-mic" class="rp-composer-btn" title="Talk live" aria-label="Talk live">${ICONS.mic}</button>
          <button type="submit" id="rp-composer-send" class="rp-composer-btn rp-send" title="Send question" aria-label="Send question">${ICONS.send}</button>
        </form>

        <div id="rp-footer" class="rp-footer rp-is-hidden"></div>
      </div>
    `;
    document.body.appendChild(el);

    el.querySelector("#rp-check-cart-btn").addEventListener("click", (e) => {
      e.stopPropagation();
      setExpanded(true);
      runScan(true);
    });
    el.querySelector("#rp-sidepanel-btn").addEventListener("click", (e) => {
      e.stopPropagation();
      try {
        chrome.runtime.sendMessage({ type: "OPEN_SIDE_PANEL" }, () => { void chrome.runtime.lastError; });
      } catch {}
    });
    el.querySelector("#rp-min-btn").addEventListener("click", (e) => {
      e.stopPropagation();
      setExpanded(false);
    });
    el.querySelector("#rp-close-btn").addEventListener("click", (e) => {
      e.stopPropagation();
      el.classList.add("rp-hidden");
      try { stopLiveVoice({ clearNote: true }); } catch {}
      try { stopAudioPlayback(); } catch {}
    });

    el.querySelector("#rp-composer").addEventListener("submit", (e) => {
      e.preventDefault();
      const input = el.querySelector("#rp-composer-input");
      const q = (input?.value || "").trim();
      if (!q || chatSending) return;
      input.value = "";
      sendTypedQuestion(q);
    });

    el.querySelector("#rp-composer-mic").addEventListener("click", () => {
      if (voiceModeActive) stopLiveVoice({ clearNote: true });
      else startLiveVoice();
    });

    currentOverlay = el;
    syncOverlaySnow();
    return el;
  }

  function renderTraceStepsHtml(steps) {
    return steps.map((s) => {
      const cls = s.status === "done" ? "is-done" : s.status === "active" ? "is-active" : s.status === "warn" ? "is-warn" : "is-pending";
      const icon = s.status === "active"
        ? ICONS.spinner
        : s.status === "done"
          ? ICONS.check
          : s.status === "warn"
            ? ICONS.alert
            : '<span class="rp-step-dot" aria-hidden="true"></span>';
      return `
        <div class="rp-step ${cls}">
          <span class="rp-step-icon">${icon}</span>
          <div>
            <span class="rp-step-title">${escapeHtml(s.title)}</span>
            ${s.detail ? `<span class="rp-step-detail">${escapeHtml(s.detail)}</span>` : ""}
          </div>
        </div>
      `;
    }).join("");
  }

  function renderAnalyzingTrace(cart, steps) {
    const el = ensureOverlay();
    el.classList.remove("rp-hidden");
    el.querySelector("#rp-composer")?.classList.add("rp-is-hidden");
    el.querySelector("#rp-footer")?.classList.add("rp-is-hidden");
    updateHeaderPill();
    const mascotUrl = getOverlayMascotUrl(currentTheme);
    el.querySelector("#rp-body").innerHTML = `
      <div class="rp-trace-box">
        <div class="rp-scan-hero">
          <div class="rp-scan-orbit" aria-hidden="true">
            <svg class="rp-scan-ring" viewBox="0 0 44 44" fill="none">
              <circle class="rp-scan-ring-bg" cx="22" cy="22" r="19" stroke-width="2.5"></circle>
              <path d="M22 3a19 19 0 0 1 16.45 9.5" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"></path>
            </svg>
            <img class="rp-scan-mascot" src="${mascotUrl}" alt="" />
          </div>
          <div class="rp-scan-copy">
            <span class="rp-scan-title">Analyzing ${escapeHtml(cart.merchant)} checkout…</span>
            <span class="rp-scan-sub">Checking ${escapeHtml(formatInrPaise(cart.total_paise))} with Sarvam AI</span>
          </div>
        </div>
        <div class="rp-trace-progress" aria-hidden="true"></div>
        <div class="rp-trace-list">${renderTraceStepsHtml(steps)}</div>
      </div>
    `;
    const bodyEl = el.querySelector("#rp-body");
    if (bodyEl) bodyEl.scrollTop = 0;
  }

  function buildVoiceBarHtml() {
    if (!voiceModeActive) return "";
    const stateTitles = {
      listening: "Listening…",
      transcribing: "Transcribing…",
      thinking: "Thinking…",
      speaking: "Speaking…",
      idle: "Live voice ready"
    };
    const stateHints = {
      listening: voiceStatusSub || "Speak naturally · pauses auto-send",
      transcribing: "Saaras v4 (codemix)",
      thinking: "Sarvam 105B · bill grounded",
      speaking: "Tap bar to interrupt",
      idle: ""
    };
    return `
      <div id="rp-voice-bar" class="rp-voice-bar is-${escapeHtml(voiceState)}" role="status" aria-live="polite">
        <div class="rp-voice-left">
          <div class="rp-eq" aria-hidden="true"><span></span><span></span><span></span><span></span><span></span></div>
          <div class="rp-voice-copy">
            <span class="rp-voice-state">${escapeHtml(stateTitles[voiceState] || "Live voice")}</span>
            <span class="rp-voice-sub">${escapeHtml(stateHints[voiceState] || "")}</span>
          </div>
        </div>
        <div class="rp-voice-actions">
          ${voiceState === "listening" ? `<button type="button" id="rp-send-turn-btn" class="rp-mini-pill">Send</button>` : ""}
          <button type="button" id="rp-end-voice-btn" class="rp-btn rp-btn-end">End</button>
        </div>
      </div>
    `;
  }

  function renderChatSection(scrollToBottom = false) {
    const el = currentOverlay;
    if (!el) return;
    const sec = el.querySelector("#rp-chat-section");
    if (!sec) return;
    const shouldShow = chatOpen || voiceModeActive || chatHistory.length > 0 || Boolean(voiceNote);
    sec.classList.toggle("rp-is-hidden", !shouldShow);
    if (!shouldShow) return;

    const mascotUrl = getOverlayMascotUrl(currentTheme);
    const threadHtml = chatHistory.map((m, idx) => {
      if (m.role === "user") {
        return `<div class="rp-msg rp-msg-user"><div class="rp-msg-bubble">${escapeHtml(m.content)}</div></div>`;
      }
      const metaParts = [];
      if (m.timingsMs?.total) metaParts.push(`${(m.timingsMs.total / 1000).toFixed(1)}s`);
      if (m.model) metaParts.push(m.model);
      return `
        <div class="rp-msg rp-msg-ai">
          <img class="rp-msg-avatar" src="${mascotUrl}" alt="" />
          <div class="rp-msg-bubble">
            <div>${escapeHtml(m.content)}</div>
            <div class="rp-msg-meta">
              <button type="button" class="rp-msg-replay" data-msg-idx="${idx}">${ICONS.volume}<span>Replay</span></button>
              ${metaParts.length ? `<span>${escapeHtml(metaParts.join(" · "))}</span>` : ""}
            </div>
          </div>
        </div>
      `;
    }).join("");

    const noteHtml = voiceNote
      ? `<div class="rp-msg-note">
           <div>${escapeHtml(voiceNote)}</div>
           ${voiceNoteIsMicBlock ? `
             <div class="rp-note-actions">
               <button type="button" id="rp-open-mic-tab-btn" class="rp-mini-pill">Enable mic once</button>
               <button type="button" id="rp-retry-mic-btn" class="rp-mini-pill">Try again</button>
             </div>` : ""}
         </div>`
      : "";
    const emptyHint = (!voiceModeActive && chatHistory.length === 0 && !voiceNote)
      ? `<div class="rp-muted" style="margin-top:0;">Ask anything about fees, taxes, or whether an add-on is optional.</div>`
      : "";

    sec.innerHTML = `
      ${buildVoiceBarHtml()}
      <div id="rp-thread" class="rp-thread">${threadHtml}${noteHtml}${emptyHint}</div>
    `;

    const voiceBar = sec.querySelector("#rp-voice-bar");
    if (voiceBar && voiceState === "speaking") {
      voiceBar.addEventListener("click", (e) => {
        if (e.target.closest("#rp-end-voice-btn")) return;
        interruptAndListen();
      });
    }
    sec.querySelector("#rp-send-turn-btn")?.addEventListener("click", () => {
      try { offscreenPort?.postMessage({ cmd: "SEND_NOW" }); } catch {}
    });
    sec.querySelector("#rp-end-voice-btn")?.addEventListener("click", () => {
      stopLiveVoice({ clearNote: false });
    });
    sec.querySelector("#rp-retry-mic-btn")?.addEventListener("click", () => {
      startLiveVoice();
    });
    sec.querySelector("#rp-open-mic-tab-btn")?.addEventListener("click", () => {
      chrome.runtime.sendMessage({ type: "OPEN_MIC_PERMISSION" });
    });

    sec.querySelectorAll(".rp-msg-replay").forEach((btn) => {
      btn.addEventListener("click", () => {
        const msg = chatHistory[parseInt(btn.dataset.msgIdx, 10)];
        if (!msg) return;
        if (msg.audioBase64) {
          playBase64Audio(msg.audioBase64, msg.mimeType || "audio/wav");
          return;
        }
        btn.disabled = true;
        chrome.runtime.sendMessage({
          type: "TTS_SPEAK",
          text: msg.content,
          languageCode: currentLanguage
        }, (resp) => {
          btn.disabled = false;
          if (!chrome.runtime.lastError && resp?.ok && resp.data?.audio_base64) {
            msg.audioBase64 = resp.data.audio_base64;
            msg.mimeType = resp.data.mime_type || "audio/wav";
            playBase64Audio(msg.audioBase64, msg.mimeType);
          }
        });
      });
    });

    if (scrollToBottom) {
      const thread = sec.querySelector("#rp-thread");
      if (thread) thread.scrollTop = thread.scrollHeight;
      const body = el.querySelector("#rp-body");
      if (body) body.scrollTop = body.scrollHeight;
    }
  }

  function setEqualizerLevels(levels) {
    const bars = currentOverlay?.querySelectorAll(".rp-eq span");
    if (!bars || bars.length === 0) return;
    bars.forEach((bar, i) => {
      const h = Math.max(5, Math.min(21, Math.round(levels[i] ?? 5)));
      bar.style.height = `${h}px`;
    });
  }

  function releaseMediaResources() {
    if (offscreenPort) {
      try { offscreenPort.postMessage({ cmd: "STOP" }); } catch {}
      try { offscreenPort.disconnect(); } catch {}
      offscreenPort = null;
    }
    if (vadRaf) {
      cancelAnimationFrame(vadRaf);
      vadRaf = null;
    }
    if (mediaRecorder) {
      try {
        if (mediaRecorder.state !== "inactive") mediaRecorder.stop();
      } catch {}
      mediaRecorder = null;
    }
    if (mediaStream) {
      mediaStream.getTracks().forEach((t) => {
        try { t.stop(); } catch {}
      });
      mediaStream = null;
    }
    if (audioCtx) {
      try { audioCtx.close(); } catch {}
      audioCtx = null;
    }
    analyser = null;
  }

  function stopLiveVoice({ clearNote = false } = {}) {
    voiceTurnSeq++;
    voiceModeActive = false;
    voiceState = "idle";
    voiceDiscardTurn = true;
    voiceStatusSub = "";
    if (clearNote) {
      voiceNote = "";
      voiceNoteIsMicBlock = false;
    }
    releaseMediaResources();
    stopAudioPlayback();
    updateHeaderPill();
    updateTalkButtonLabel();
    renderChatSection(false);
  }

  function interruptAndListen() {
    if (!voiceModeActive || !offscreenPort) return;
    stopAudioPlayback();
    voiceTurnSeq++;
    voiceState = "listening";
    voiceStatusSub = "Speak naturally · pauses auto-send";
    updateHeaderPill();
    renderChatSection(true);
    try {
      offscreenPort.postMessage({
        cmd: "INTERRUPT",
        config: {
          ...buildCartContextFields(),
          languageCode: currentLanguage,
          autoLanguage: true,
          tone: "direct",
          history: chatHistory.slice(-8).map((m) => ({ role: m.role, content: m.content }))
        }
      });
    } catch {}
  }

  function updateTalkButtonLabel() {
    const btn = currentOverlay?.querySelector("#rp-talk-btn");
    const micBtn = currentOverlay?.querySelector("#rp-composer-mic");
    if (micBtn) micBtn.classList.toggle("rp-mic-on", voiceModeActive);
    if (!btn) return;
    btn.classList.toggle("rp-btn-live-on", voiceModeActive);
    btn.classList.toggle("rp-btn-primary", !voiceModeActive);
    if (voiceModeActive) {
      btn.innerHTML = `${ICONS.mic}<span>Voice on</span>`;
    } else {
      btn.innerHTML = `${ICONS.mic}<span>Talk live</span>`;
    }
  }

  function blobToBase64(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        const res = String(reader.result || "");
        const idx = res.indexOf(",");
        resolve(idx >= 0 ? res.slice(idx + 1) : res);
      };
      reader.onerror = () => reject(new Error("Could not encode audio."));
      reader.readAsDataURL(blob);
    });
  }

  function buildCartContextFields() {
    if (!activeCartSnapshot) return {};
    return {
      merchant: activeCartSnapshot.merchant,
      subtotal_paise: activeCartSnapshot.subtotal_paise,
      total_paise: activeCartSnapshot.total_paise,
      fees: (activeCartSnapshot.fees || []).map((f) => ({
        label: f.label,
        amount: f.amount,
        amount_paise: f.amount_paise,
        category: f.category,
        selection_state: f.selection_state,
        selected: f.selected,
        removable: f.removable
      })),
      items: (activeCartSnapshot.items || []).slice(0, 20).map((it) => ({
        name: it.name,
        price: it.price,
        price_paise: it.price_paise,
        qty: it.qty
      }))
    };
  }

  function startLiveVoice() {
    if (!activeCartSnapshot) return;
    stopAudioPlayback();
    chatOpen = true;
    voiceNote = "";
    voiceNoteIsMicBlock = false;
    noSpeechCount = 0;

    if (offscreenPort) {
      try { offscreenPort.disconnect(); } catch {}
      offscreenPort = null;
    }

    const mySession = ++voiceTurnSeq;
    let aiMsg = null;
    let answerText = "";
    voiceModeActive = true;
    voiceState = "listening";
    voiceStatusSub = "Starting one-time mic…";
    updateHeaderPill();
    updateTalkButtonLabel();
    renderChatSection(true);

    const cfg = () => ({
      ...buildCartContextFields(),
      languageCode: currentLanguage,
      autoLanguage: true,
      tone: "direct",
      history: chatHistory.slice(-8).map((m) => ({ role: m.role, content: m.content }))
    });

    const port = chrome.runtime.connect({ name: "rukpay-offscreen-voice" });
    offscreenPort = port;
    port.onDisconnect.addListener(() => {
      if (offscreenPort === port) {
        offscreenPort = null;
        if (voiceModeActive && mySession === voiceTurnSeq) {
          voiceNoteIsMicBlock = false;
          voiceNote = "Extension reloaded or disconnected — refresh this tab and tap Talk live.";
          stopLiveVoice({ clearNote: false });
        }
      }
    });
    port.onMessage.addListener((ev) => {
      if (!voiceModeActive || mySession !== voiceTurnSeq || offscreenPort !== port) return;
      if (ev.event === "levels" && Array.isArray(ev.levels)) {
        if (voiceState === "listening") setEqualizerLevels(ev.levels.slice(0, 5));
        return;
      }
      if (ev.event === "output_levels" && Array.isArray(ev.levels)) {
        if (voiceState === "speaking") setEqualizerLevels(ev.levels.slice(0, 5));
        return;
      }
      if (ev.event === "speaking_start") {
        voiceState = "speaking";
        voiceNote = "";
        updateHeaderPill();
        renderChatSection(true);
        return;
      }
      if (ev.event === "playback_error") {
        voiceNote = "Audio playback failed — tap Replay.";
        renderChatSection(true);
        return;
      }
      if (ev.event === "listening") {
        voiceState = "listening";
        voiceStatusSub = "Speak naturally · pauses auto-send";
        updateHeaderPill();
        renderChatSection(true);
      } else if (ev.event === "speech") {
        const sub = currentOverlay?.querySelector(".rp-voice-sub");
        if (sub) sub.textContent = "Hearing you… pause to send";
      } else if (ev.event === "transcribing") {
        voiceState = "transcribing";
        updateHeaderPill();
        renderChatSection(true);
      } else if (ev.event === "mic_needed") {
        voiceNoteIsMicBlock = true;
        voiceNote = ev.message || "Click Enable mic once (choose “Allow while visiting”) so Chrome never asks again.";
        stopLiveVoice({ clearNote: false });
      } else if (ev.event === "quiet_stop") {
        voiceNoteIsMicBlock = false;
        voiceNote = ev.message || "Paused live voice after quiet moment. Tap Talk live to resume.";
        stopLiveVoice({ clearNote: false });
      } else if (ev.event === "error") {
        voiceNoteIsMicBlock = false;
        voiceNote = ev.message || ev.detail || "Voice chat failed.";
        stopLiveVoice({ clearNote: false });
      } else if (ev.event === "stt") {
        chatHistory.push({ role: "user", content: ev.transcript });
        aiMsg = { role: "assistant", content: "Thinking…", model: "sarvam-105b" };
        chatHistory.push(aiMsg);
        voiceState = "thinking";
        updateHeaderPill();
        renderChatSection(true);
      } else if (ev.event === "answer") {
        answerText = ev.answer || "No reply returned.";
        if (aiMsg) { aiMsg.content = answerText; aiMsg.model = ev.model || "sarvam-105b"; }
        renderChatSection(true);
      } else if (ev.event === "audio") {
        if (aiMsg) {
          aiMsg.timingsMs = ev.timings_ms || null;
          aiMsg.audioBase64 = ev.audio?.audio_base64 || null;
          aiMsg.mimeType = ev.audio?.mime_type || "audio/wav";
        }
        if (ev.handled_in_offscreen) {
          voiceState = "speaking";
          voiceNote = "";
          updateHeaderPill();
          renderChatSection(true);
        } else if (aiMsg?.audioBase64) {
          voiceState = "speaking";
          updateHeaderPill();
          renderChatSection(true);
          playBase64Audio(aiMsg.audioBase64, aiMsg.mimeType, {
            onEnded: () => {
              if (voiceModeActive && mySession === voiceTurnSeq && offscreenPort === port) {
                try { port.postMessage({ cmd: "LISTEN_AGAIN", config: cfg() }); } catch {}
              }
            },
            onError: () => {
              if (voiceModeActive && mySession === voiceTurnSeq && offscreenPort === port) {
                voiceNote = "Playback blocked — tap Replay on the reply.";
                try { port.postMessage({ cmd: "LISTEN_AGAIN", config: cfg() }); } catch {}
              }
            }
          });
        } else {
          voiceNote = ev.audio_error ? "Voice reply unavailable — showing text reply." : "";
          renderChatSection(true);
          try { port.postMessage({ cmd: "LISTEN_AGAIN", config: cfg() }); } catch {}
        }
      }
    });
    port.postMessage({ cmd: "START", config: cfg() });
  }

  function pickRecorderMime() {
    if (typeof MediaRecorder?.isTypeSupported !== "function") return "";
    const candidates = ["audio/webm;codecs=opus", "audio/webm", "audio/ogg;codecs=opus", "audio/mp4"];
    return candidates.find((t) => MediaRecorder.isTypeSupported(t)) || "";
  }

  function beginListenTurn(sessionSeq) {
    if (!voiceModeActive || sessionSeq !== voiceTurnSeq || !mediaStream) return;
    voiceState = "listening";
    voiceStatusSub = "Speak naturally · pauses auto-send";
    voiceDiscardTurn = false;
    speechDetected = false;
    speechStartedAt = 0;
    silenceStartedAt = 0;
    turnStartedAt = performance.now();
    recordedChunks = [];
    updateHeaderPill();
    renderChatSection(true);

    const mimeType = pickRecorderMime();
    try {
      mediaRecorder = mimeType ? new MediaRecorder(mediaStream, { mimeType }) : new MediaRecorder(mediaStream);
    } catch {
      voiceNote = "Could not start voice recording in this browser.";
      stopLiveVoice({ clearNote: false });
      return;
    }

    mediaRecorder.addEventListener("dataavailable", (e) => {
      if (e.data && e.data.size > 0) recordedChunks.push(e.data);
    });

    mediaRecorder.addEventListener("stop", async () => {
      if (vadRaf) {
        cancelAnimationFrame(vadRaf);
        vadRaf = null;
      }
      const elapsed = performance.now() - turnStartedAt;
      const chunks = recordedChunks;
      recordedChunks = [];
      if (voiceDiscardTurn || !voiceModeActive || sessionSeq !== voiceTurnSeq) return;
      const recMime = (mediaRecorder?.mimeType || mimeType || "audio/webm").split(";")[0];
      const blob = new Blob(chunks, { type: recMime });
      if (elapsed < MIN_RECORD_MS || blob.size < 800 || (!speechDetected && elapsed >= NO_SPEECH_TIMEOUT_MS - 200)) {
        handleQuietTurn(sessionSeq);
        return;
      }
      await sendVoiceTurn(blob, recMime, sessionSeq);
    });

    mediaRecorder.start(200);
    monitorMicEnergy(sessionSeq);
  }

  function monitorMicEnergy(sessionSeq) {
    const buf = analyser ? new Uint8Array(analyser.fftSize) : null;
    const freqBuf = analyser ? new Uint8Array(analyser.frequencyBinCount) : null;

    const tick = () => {
      if (!voiceModeActive || sessionSeq !== voiceTurnSeq || voiceState !== "listening") return;
      const now = performance.now();
      const elapsed = now - turnStartedAt;

      if (analyser && buf && freqBuf) {
        analyser.getByteTimeDomainData(buf);
        let sumSq = 0;
        for (let i = 0; i < buf.length; i++) {
          const v = (buf[i] - 128) / 128;
          sumSq += v * v;
        }
        const rms = Math.sqrt(sumSq / buf.length);

        analyser.getByteFrequencyData(freqBuf);
        const levels = [2, 6, 12, 18, 26].map((bin) => 5 + Math.round(((freqBuf[bin] || 0) / 255) * 16));
        setEqualizerLevels(levels);

        if (rms >= SPEECH_RMS_THRESHOLD) {
          if (!speechDetected) {
            speechDetected = true;
            speechStartedAt = now;
            const sub = currentOverlay?.querySelector(".rp-voice-sub");
            if (sub) sub.textContent = "Hearing you… pause to send";
          }
          silenceStartedAt = 0;
        } else if (speechDetected) {
          if (!silenceStartedAt) silenceStartedAt = now;
          if (now - silenceStartedAt >= SILENCE_SEND_MS && now - speechStartedAt >= MIN_RECORD_MS) {
            voiceDiscardTurn = false;
            try { mediaRecorder?.stop(); } catch {}
            return;
          }
        }
      }

      if (!speechDetected && elapsed >= NO_SPEECH_TIMEOUT_MS) {
        voiceDiscardTurn = false;
        try { mediaRecorder?.stop(); } catch {}
        return;
      }
      if (elapsed >= MAX_TURN_MS) {
        voiceDiscardTurn = false;
        try { mediaRecorder?.stop(); } catch {}
        return;
      }
      vadRaf = requestAnimationFrame(tick);
    };
    vadRaf = requestAnimationFrame(tick);
  }

  function handleQuietTurn(sessionSeq) {
    if (!voiceModeActive || sessionSeq !== voiceTurnSeq) return;
    noSpeechCount++;
    if (noSpeechCount >= 2) {
      voiceNote = "Paused live voice after quiet moment. Tap Talk live to resume.";
      stopLiveVoice({ clearNote: false });
      return;
    }
    voiceNote = "";
    beginListenTurn(sessionSeq);
  }

  async function sendVoiceTurn(blob, mimeType, sessionSeq) {
    voiceState = "transcribing";
    voiceNote = "";
    updateHeaderPill();
    renderChatSection(true);

    let b64 = "";
    try {
      b64 = await blobToBase64(blob);
    } catch {
      voiceNote = "Could not process recorded audio.";
      stopLiveVoice({ clearNote: false });
      return;
    }
    if (!voiceModeActive || sessionSeq !== voiceTurnSeq) return;

    const historySnapshot = chatHistory.slice(-8).map((m) => ({ role: m.role, content: m.content }));
    chrome.runtime.sendMessage(
      {
        type: "VOICE_CHAT",
        audioBase64: b64,
        mimeType,
        languageCode: currentLanguage,
        includeAudio: true,
        history: historySnapshot,
        ...buildCartContextFields()
      },
      (resp) => {
        if (!voiceModeActive || sessionSeq !== voiceTurnSeq) return;
        if (chrome.runtime.lastError || !resp?.ok) {
          voiceNote = chrome.runtime.lastError
            ? "Extension reloaded. Refresh this tab to reconnect."
            : (resp?.error || "Voice chat could not reach backend.");
          stopLiveVoice({ clearNote: false });
          return;
        }
        const data = resp.data || {};
        if (data.status === "NO_SPEECH" || !data.transcript) {
          handleQuietTurn(sessionSeq);
          return;
        }
        noSpeechCount = 0;
        chatHistory.push({ role: "user", content: data.transcript });
        const aiMsg = {
          role: "assistant",
          content: data.answer || "No reply returned.",
          model: data.model || "sarvam-105b",
          timingsMs: data.timings_ms || null,
          audioBase64: data.audio?.audio_base64 || null,
          mimeType: data.audio?.mime_type || "audio/wav"
        };
        chatHistory.push(aiMsg);

        if (aiMsg.audioBase64) {
          voiceState = "speaking";
          updateHeaderPill();
          renderChatSection(true);
          playBase64Audio(aiMsg.audioBase64, aiMsg.mimeType, {
            onEnded: () => {
              if (voiceModeActive && sessionSeq === voiceTurnSeq) beginListenTurn(sessionSeq);
            },
            onError: () => {
              if (voiceModeActive && sessionSeq === voiceTurnSeq) {
                voiceNote = "Audio playback blocked — tap Replay on the reply or keep talking.";
                beginListenTurn(sessionSeq);
              }
            }
          });
        } else {
          voiceNote = data.audio_error ? "Voice reply unavailable — showing text reply." : "";
          beginListenTurn(sessionSeq);
        }
      }
    );
  }

  function sendTypedQuestion(question) {
    if (!activeCartSnapshot || chatSending) return;
    chatOpen = true;
    chatSending = true;
    voiceNote = "";
    const sendBtn = currentOverlay?.querySelector("#rp-composer-send");
    if (sendBtn) sendBtn.disabled = true;

    const historySnapshot = chatHistory.slice(-8).map((m) => ({ role: m.role, content: m.content }));
    chatHistory.push({ role: "user", content: question });
    const myCartId = activeCartSnapshot.cartId;
    renderChatSection(true);

    chrome.runtime.sendMessage(
      {
        type: "ASK_RUKPAY",
        question,
        languageCode: currentLanguage,
        includeAudio: false,
        history: historySnapshot,
        ...buildCartContextFields()
      },
      (resp) => {
        chatSending = false;
        if (sendBtn) sendBtn.disabled = false;
        if (!activeCartSnapshot || activeCartSnapshot.cartId !== myCartId) return;
        if (chrome.runtime.lastError || !resp?.ok) {
          voiceNote = chrome.runtime.lastError
            ? "Extension reloaded. Refresh this tab."
            : (resp?.error || "Could not reach backend.");
          renderChatSection(true);
          return;
        }
        const data = resp.data || {};
        chatHistory.push({
          role: "assistant",
          content: data.answer || "No reply returned.",
          model: data.model || "sarvam-105b",
          audioBase64: data.audio?.audio_base64 || null,
          mimeType: data.audio?.mime_type || "audio/wav"
        });
        renderChatSection(true);
      }
    );
  }

  function renderResult(data, cartSnapshot) {
    const el = ensureOverlay();
    el.classList.remove("rp-hidden");
    const body = el.querySelector("#rp-body");
    const composer = el.querySelector("#rp-composer");
    const footer = el.querySelector("#rp-footer");

    lastAuditData = data;
    activeCartSnapshot = cartSnapshot;
    updateLauncherMeta(cartSnapshot);
    updateHeaderPill();

    const bd = data.breakdown || {};
    const a = data.analysis || {};
    const risk = Number.isFinite(a.risk_score) ? a.risk_score : "—";
    const level = String(a.risk_level || "UNRATED").toUpperCase();
    const beforePaise = bd.total_before_paise ?? Math.round(Number(data.total || 0) * 100);
    const removablePaise = bd.removable_paise ?? 0;
    const remainingPaise = bd.remaining_charges_paise ?? 0;
    const discountsPaise = bd.discounts_paise ?? 0;
    const afterPaise = bd.total_after_paise ?? beforePaise;
    const itemsPaise = bd.items_subtotal_paise ?? Math.round(Number(data.subtotal || 0) * 100);

    const badgeClass = level === "UNRATED" ? "" :
      level === "CRITICAL" || level === "HIGH" ? "rp-risk-high" : level === "MEDIUM" ? "rp-risk-med" : "rp-risk-low";
    const levelLabel = level.charAt(0) + level.slice(1).toLowerCase();

    const rawTags = [...new Set((a.tactics_detected || data.dark_patterns || []).map(humanizeTag).filter(Boolean))];
    const tacticsHtml = rawTags.slice(0, 4).map((t) => `<span class="rp-tag">${escapeHtml(t)}</span>`).join("");

    pendingCandidates = findConfirmedCandidates(cartSnapshot);
    const grossPaise = Math.max(1, itemsPaise + Math.max(0, remainingPaise) + Math.max(0, removablePaise));
    const basePct = Math.max(0, Math.min(100, Math.round((itemsPaise / grossPaise) * 100)));
    const extraPaiseForBar = Math.max(0, remainingPaise) + Math.max(0, removablePaise);
    const extraPct = extraPaiseForBar > 0 ? Math.max(5, 100 - basePct) : 0;

    const metaParts = [`Items ${formatInrPaise(itemsPaise)}`];
    if (remainingPaise > 0) metaParts.push(`Charges ${formatInrPaise(remainingPaise)}`);
    if (discountsPaise > 0) metaParts.push(`Discount −${formatInrPaise(discountsPaise)}`);

    const hasRemovable = pendingCandidates.length > 0;
    const quoteText = String(a.voice_script || a.smart_move || "").trim();
    const durationLabel = lastAuditDurationMs > 0 ? `Audited in ${(lastAuditDurationMs / 1000).toFixed(1)}s` : "Audit complete";

    body.innerHTML = `
      <div class="rp-main">
        ${lastAuditSteps.length ? `
          <div class="rp-trace-summary">
            <button type="button" id="rp-trace-toggle" class="rp-trace-toggle" aria-expanded="${traceExpanded ? "true" : "false"}">
              ${ICONS.check}
              <span>${escapeHtml(durationLabel)} · View steps</span>
              ${ICONS.chev}
            </button>
            <div id="rp-trace-details" class="rp-trace-details ${traceExpanded ? "" : "rp-is-hidden"}">
              ${renderTraceStepsHtml(lastAuditSteps)}
            </div>
          </div>` : ""}

        <div class="rp-score-row">
          <div class="rp-total-col">
            <div class="rp-total-label">${escapeHtml(data.merchant)} bill</div>
            <div class="rp-total-val-row">
              <span class="rp-total-val">${formatInrPaise(beforePaise)}</span>
              ${removablePaise > 0 ? `<span class="rp-junk">−${formatInrPaise(removablePaise)} optional</span>` : ""}
            </div>
            <div class="rp-sub">${metaParts.map(escapeHtml).join(" · ")}</div>
          </div>
          <div class="rp-risk-badge ${badgeClass}">
            <span class="rp-risk-num">${risk}</span>
            <span class="rp-risk-lvl">${escapeHtml(levelLabel)}</span>
          </div>
        </div>

        <div class="rp-cost-bar" aria-hidden="true">
          <span class="rp-cost-base" style="width:${basePct}%"></span>
          ${extraPct > 0 ? `<span class="rp-cost-extra" style="width:${extraPct}%"></span>` : ""}
        </div>

        ${removablePaise > 0 ? `
          <div class="rp-fees" aria-label="Before and after summary">
            <div class="rp-fee-row"><span>Original total</span><span>${formatInrPaise(beforePaise)}</span></div>
            <div class="rp-fee-row"><span>Pre-selected add-ons</span><strong>−${formatInrPaise(removablePaise)}</strong></div>
            <div class="rp-fee-row"><span>Remaining charges</span><span>${formatInrPaise(remainingPaise)}</span></div>
            <div class="rp-fee-row rp-fee-total"><strong>Revised total</strong><strong>${formatInrPaise(afterPaise)}</strong></div>
          </div>` : ""}

        <div class="rp-headline">${escapeHtml(a.headline || "Checkout review ready")}</div>
        ${quoteText ? `<p class="rp-voice-quote">“${escapeHtml(quoteText)}”</p>` : ""}
        ${tacticsHtml ? `<div class="rp-tags">${tacticsHtml}</div>` : ""}

        <div id="rp-confirm-box" class="rp-translated" style="display:none;"></div>

        <div class="rp-actions ${hasRemovable ? "rp-actions-3" : "rp-actions-2"}">
          ${hasRemovable ? `
            <button type="button" id="rp-strip-btn" class="rp-btn rp-btn-ghost">
              ${ICONS.trash}
              <span>Review (${pendingCandidates.length})</span>
            </button>` : ""}
          <button type="button" id="rp-freeze-btn" class="rp-btn rp-btn-warn">
            ${ICONS.clock}
            <span>Pause 2h</span>
          </button>
          <button type="button" id="rp-talk-btn" class="rp-btn ${voiceModeActive ? "rp-btn-live-on" : "rp-btn-primary"}">
            ${ICONS.mic}
            <span>${voiceModeActive ? "Voice on" : "Talk live"}</span>
          </button>
        </div>

        <div id="rp-translated" class="rp-translated" style="display:none;"></div>
        <div id="rp-status" class="rp-status" role="status"></div>
        ${data.audio_error ? `<div class="rp-muted">Voice audio unavailable: ${escapeHtml(data.audio_error.slice(0, 70))}</div>` : ""}
      </div>

      <section id="rp-chat-section" class="rp-chat-section rp-is-hidden" aria-label="Live RukPay conversation"></section>
    `;

    composer?.classList.remove("rp-is-hidden");
    footer?.classList.remove("rp-is-hidden");
    footer.innerHTML = `
      ${data.audio?.audio_base64
        ? `<button type="button" id="rp-play-btn" class="rp-play">${ICONS.volume}<span>Play alert</span></button>`
        : `<span class="rp-footer-note">No audio attached</span>`}
      <button type="button" id="rp-translate-btn" class="rp-play rp-translate-btn">${ICONS.translate}<span>Translate</span></button>
    `;
    updateFooterAudioButton();
    updateTalkButtonLabel();
    renderChatSection(false);

    const traceToggle = body.querySelector("#rp-trace-toggle");
    const traceDetails = body.querySelector("#rp-trace-details");
    if (traceToggle && traceDetails) {
      traceToggle.addEventListener("click", () => {
        traceExpanded = !traceExpanded;
        traceToggle.setAttribute("aria-expanded", traceExpanded ? "true" : "false");
        traceDetails.classList.toggle("rp-is-hidden", !traceExpanded);
      });
    }

    const statusEl = body.querySelector("#rp-status");
    const confirmBox = body.querySelector("#rp-confirm-box");
    const stripBtn = body.querySelector("#rp-strip-btn");

    if (stripBtn && pendingCandidates.length > 0) {
      stripBtn.addEventListener("click", () => {
        const list = pendingCandidates
          .map((c) => `<li>${escapeHtml(c.label)} (${formatInrPaise(c.amountPaise)})</li>`)
          .join("");
        confirmBox.innerHTML = `
          <div class="rp-translated-meta">Confirm optional removals (no order submitted)</div>
          <ul style="margin:4px 0 8px 16px;">${list}</ul>
          <div style="display:flex;gap:6px;">
            <button type="button" id="rp-confirm-yes" class="rp-btn rp-btn-primary" style="flex:1;height:30px;">Uncheck selected</button>
            <button type="button" id="rp-confirm-no" class="rp-btn rp-btn-ghost" style="flex:1;height:30px;">Cancel</button>
          </div>
        `;
        confirmBox.style.display = "block";
        confirmBox.querySelector("#rp-confirm-no").addEventListener("click", () => { confirmBox.style.display = "none"; });
        confirmBox.querySelector("#rp-confirm-yes").addEventListener("click", () => {
          confirmBox.style.display = "none";
          const expectedPaise = pendingCandidates.reduce((s, c) => s + c.amountPaise, 0);
          const beforeDomPaise = readSettledDomTotalPaise(cartSnapshot.source);
          const labels = pendingCandidates.map((c) => c.label);
          const original = collectCartData();
          if (!original || buildScanSignature(original) !== buildScanSignature(cartSnapshot)) {
            statusEl.textContent = "The sample bill changed. Review it again.";
            scheduleScan();
            return;
          }
          let unchecked = 0;
          for (const candidate of pendingCandidates) {
            const matches = findConfirmedCandidates(collectCartData()).filter((c) =>
              c.label === candidate.label && c.amountPaise === candidate.amountPaise
            );
            if (matches.length === 1 && matches[0].checkbox.closest("#checkout-root")) {
              matches[0].checkbox.click();
              unchecked++;
            }
          }
          if (unchecked === 0) {
            statusEl.textContent = "No eligible pre-selected boxes remained checked.";
            return;
          }
          setTimeout(() => {
            if (collectCartData()?.cartId !== cartSnapshot.cartId) return;
            const afterDomPaise = readSettledDomTotalPaise(cartSnapshot.source);
            const verifiedDelta = beforeDomPaise != null && afterDomPaise != null ? beforeDomPaise - afterDomPaise : null;
            const actionId = `strip:${cartSnapshot.cartId}:${beforeDomPaise ?? 0}:${labels.sort().join("|")}`;

            if (unchecked === labels.length && verifiedDelta != null && verifiedDelta === expectedPaise) {
              statusEl.textContent = `Verified: removed ${unchecked} optional add-on(s), saved ${formatInrPaise(verifiedDelta)}.`;
              chrome.runtime.sendMessage({
                type: "RECORD_SAVING",
                kind: "verified_saving",
                actionId,
                cartId: cartSnapshot.cartId,
                amountPaise: verifiedDelta,
                merchant: data.merchant,
                source: cartSnapshot.source,
                note: labels.join(", ")
              });
            } else {
              statusEl.textContent = `Estimate only (${formatInrPaise(expectedPaise)}): merchant total could not be verified — ₹0 confirmed savings logged.`;
              chrome.runtime.sendMessage({
                type: "RECORD_SAVING",
                kind: "unverified_estimate",
                actionId: `est:${actionId}`,
                cartId: cartSnapshot.cartId,
                amountPaise: expectedPaise,
                merchant: data.merchant,
                source: cartSnapshot.source,
                note: `Unverified delta (expected ${formatInrPaise(expectedPaise)})`
              });
            }
            lastSignature = "";
            setTimeout(() => runScan(true), 350);
          }, 350);
        });
      });
    }

    const freezeBtn = body.querySelector("#rp-freeze-btn");
    freezeBtn.addEventListener("click", () => {
      confirmBox.innerHTML = `
        <div class="rp-translated-meta">Voluntary 2-hour pause (not counted as savings)</div>
        <div style="margin-bottom:8px;">Sets a local reminder for ${escapeHtml(data.merchant)} (${formatInrPaise(beforePaise)}). RukPay does not block the merchant.</div>
        <div style="display:flex;gap:6px;">
          <button type="button" id="rp-pause-yes" class="rp-btn rp-btn-warn" style="flex:1;height:30px;">Start 2h pause</button>
          <button type="button" id="rp-pause-no" class="rp-btn rp-btn-ghost" style="flex:1;height:30px;">Cancel</button>
        </div>
      `;
      confirmBox.style.display = "block";
      confirmBox.querySelector("#rp-pause-no").addEventListener("click", () => { confirmBox.style.display = "none"; });
      confirmBox.querySelector("#rp-pause-yes").addEventListener("click", () => {
        confirmBox.style.display = "none";
        chrome.runtime.sendMessage({
          type: "RECORD_SAVING",
          kind: "freeze",
          cartId: cartSnapshot.cartId,
          amountPaise: beforePaise,
          merchant: data.merchant,
          source: cartSnapshot.source,
          note: `Voluntary 2h pause (${formatInrPaise(beforePaise)})`
        }, (resp) => {
          if (chrome.runtime.lastError || !resp?.ok) {
            statusEl.textContent = "Could not save pause — try reloading this tab.";
            return;
          }
          const already = resp.meta?.reason === "already_paused";
          statusEl.textContent = already
            ? "This cart already has an active 2-hour pause."
            : "Voluntary 2-hour pause started (tracked separately from savings).";
          freezeBtn.disabled = true;
          freezeBtn.querySelector("span").textContent = "Paused 2h";
        });
      });
    });

    body.querySelector("#rp-talk-btn")?.addEventListener("click", () => {
      if (voiceModeActive) {
        currentOverlay?.querySelector("#rp-voice-bar")?.scrollIntoView({ block: "nearest", behavior: reducedMotion ? "auto" : "smooth" });
      } else {
        startLiveVoice();
      }
    });

    const translateBtn = footer.querySelector("#rp-translate-btn");
    const translatedBox = body.querySelector("#rp-translated");
    if (translateBtn && translatedBox) {
      translateBtn.addEventListener("click", () => {
        const src = data.summary_text || `${data.merchant} total is ${formatInrPaise(beforePaise)}.`;
        translateBtn.disabled = true;
        translateBtn.querySelector("span").textContent = "Translating…";
        chrome.runtime.sendMessage(
          {
            type: "TRANSLATE_TEXT",
            text: src,
            sourceLanguageCode: "en-IN",
            targetLanguageCode: data.language_code || currentLanguage
          },
          (resp) => {
            translateBtn.disabled = false;
            translateBtn.querySelector("span").textContent = "Translate";
            if (chrome.runtime.lastError) {
              translatedBox.innerHTML = `<div class="rp-translated-meta">Extension reloaded</div><div>Refresh this tab and try again.</div>`;
            } else if (!resp?.ok || !resp.data?.translated_text) {
              translatedBox.innerHTML = `<div class="rp-translated-meta">Translation unavailable</div><div>${escapeHtml(resp?.error || "Could not reach backend.")}</div>`;
            } else {
              const fb = resp.data.fallback_used ? " · fallback model" : "";
              translatedBox.innerHTML = `<div class="rp-translated-meta">${escapeHtml(resp.data.model || "sarvam-translate")}${fb} · ${escapeHtml(resp.data.target_language_code || "")}</div><div>${escapeHtml(resp.data.translated_text)}</div>`;
            }
            translatedBox.style.display = "block";
          }
        );
      });
    }

    const playBtn = footer.querySelector("#rp-play-btn");
    if (playBtn && data.audio?.audio_base64) {
      playBtn.addEventListener("click", () => {
        if (alertPlaying) {
          stopAudioPlayback();
          return;
        }
        playBase64Audio(data.audio.audio_base64, data.audio.mime_type, { isAlert: true });
      });
    }
  }

  function renderError(errMsg) {
    const el = ensureOverlay();
    el.classList.remove("rp-hidden");
    el.querySelector("#rp-composer")?.classList.add("rp-is-hidden");
    el.querySelector("#rp-footer")?.classList.add("rp-is-hidden");
    el.querySelector("#rp-body").innerHTML = `
      <div class="rp-main">
        <div class="rp-err-title">AI audit unavailable</div>
        <div class="rp-err-msg">${escapeHtml(errMsg)}</div>
        <div class="rp-muted" style="margin-top:8px;">Check your backend URL &amp; Sarvam key in Side Panel Settings. Local bill math still works on the demo page.</div>
        <button type="button" id="rp-retry-btn" class="rp-btn rp-btn-ghost" style="margin-top:12px;width:100%;">Retry Scan</button>
      </div>
    `;
    el.querySelector("#rp-retry-btn").addEventListener("click", () => {
      lastSignature = "";
      runScan(true);
    });
  }

  function runScan(requestAI = false) {
    const cart = collectCartData();
    if (!cart) {
      if (lastSignature) chrome.runtime.sendMessage({ type: "DEMO_CHANGED" }).catch(() => {});
      stopLiveVoice({ clearNote: true });
      stopAudioPlayback();
      scanSeq++;
      lastSignature = "";
      activeCartSnapshot = null;
      lastAuditData = null;
      chatHistory = [];
      chatOpen = false;
      currentOverlay?.classList.add("rp-hidden");
      return;
    }

    const sig = buildScanSignature(cart);
    const cartChanged = activeCartSnapshot && activeCartSnapshot.cartId !== cart.cartId;
    if (!requestAI && sig === lastSignature) return;

    if (cartChanged || (sig !== lastSignature && !requestAI)) {
      stopLiveVoice({ clearNote: true });
      stopAudioPlayback();
      chatHistory = [];
      chatOpen = false;
      lastAuditData = null;
      lastAuditSteps = [];
      traceExpanded = false;
    }

    activeCartSnapshot = cart;
    lastSignature = sig;
    const mySeq = ++scanSeq;

    const el = ensureOverlay();
    el.classList.remove("rp-hidden");
    updateLauncherMeta(cart);
    updateHeaderPill();

    if (!requestAI) {
      chrome.runtime.sendMessage({ type: "DEMO_CHANGED" }).catch(() => {});
      if (isExpanded) {
        el.querySelector("#rp-composer")?.classList.add("rp-is-hidden");
        el.querySelector("#rp-footer")?.classList.add("rp-is-hidden");
        el.querySelector("#rp-body").innerHTML = `
          <div class="rp-main">
            <div class="rp-headline" style="margin-top:0;">${escapeHtml(cart.merchant)} cart updated (${formatInrPaise(cart.total_paise)})</div>
            <p class="rp-err-msg" style="margin:6px 0 12px;">Click Check cart to audit fees and talk live with RukPay.</p>
            <button type="button" id="rp-rescan-btn" class="rp-btn rp-btn-primary" style="width:100%;">${ICONS.scan}<span>Check cart</span></button>
          </div>`;
        el.querySelector("#rp-rescan-btn").onclick = () => runScan(true);
      }
      return;
    }

    setExpanded(true);
    const feeCount = (cart.fees || []).filter((f) => f.selected).length;
    const chargeWord = feeCount === 1 ? "charge" : "charges";
    const startedAt = performance.now();
    const initialSteps = [
      { title: "Read visible bill", detail: `${cart.merchant} · ${feeCount} ${chargeWord} · ${formatInrPaise(cart.total_paise)}`, status: "done" },
      { title: "Audit fees & risk", detail: "Waiting for Sarvam 105B…", status: "active" },
      { title: "Prepare voice alert", detail: "Queued for Bulbul TTS", status: "pending" }
    ];
    renderAnalyzingTrace(cart, initialSteps);

    const payload = {
      source: cart.source,
      merchant: cart.merchant,
      cartId: cart.cartId,
      items: [],
      subtotal: cart.subtotal,
      subtotal_paise: cart.subtotal_paise,
      total: cart.total,
      total_paise: cart.total_paise,
      fees: cart.fees,
      hour_local: cart.hour_local,
      language_code: cart.language_code
    };

    chrome.runtime.sendMessage({ type: "INTERCEPT_CHECKOUT", payload }, (resp) => {
      const latestCart = collectCartData();
      if (mySeq !== scanSeq || !latestCart || buildScanSignature(latestCart) !== sig) return;
      if (chrome.runtime.lastError) {
        renderError("Extension reloaded. Refresh this tab to reconnect.");
        return;
      }
      if (!resp || !resp.ok) {
        renderError(resp?.error || "Failed to reach backend.");
        return;
      }
      const data = resp.data || {};
      lastAuditDurationMs = Math.max(0, Math.round(performance.now() - startedAt));
      const a = data.analysis || {};
      const audioOk = Boolean(data.audio?.audio_base64);
      lastAuditSteps = [
        { title: "Read visible bill", detail: `${cart.merchant} · ${feeCount} ${chargeWord} · ${formatInrPaise(cart.total_paise)}`, status: "done" },
        {
          title: "Audited fees & risk",
          detail: `${a.model || "sarvam-105b"} · Risk ${Number.isFinite(a.risk_score) ? a.risk_score : "—"}`,
          status: "done"
        },
        {
          title: audioOk ? "Voice alert ready" : "Voice alert skipped",
          detail: audioOk
            ? `${data.audio.model || "bulbul"} · ${data.audio.speaker || currentLanguage}`
            : (data.audio_error || "No audio returned"),
          status: audioOk ? "done" : "warn"
        }
      ];
      renderResult(data, cart);
    });
  }

  function scheduleScan() {
    clearTimeout(scanTimer);
    scanTimer = setTimeout(runScan, 550);
  }

  const observer = new MutationObserver((mutations) => {
    const relevant = mutations.some((m) => {
      const target = m.target instanceof Element ? m.target : m.target?.parentElement;
      return target && !target.closest("#rukpay-overlay");
    });
    if (relevant && location.hash === "#demo") scheduleScan();
  });
  observer.observe(document.body, { childList: true, subtree: true, attributes: false });

  document.addEventListener("change", (e) => {
    if (e.target && !e.target.closest("#rukpay-overlay") && e.target.matches('input[type="checkbox"]')) {
      scheduleScan();
    }
  });

  window.addEventListener("rukpay:rescan", () => {
    lastSignature = "";
    scheduleScan();
  });
  window.addEventListener("popstate", () => {
    lastSignature = "";
    scheduleScan();
  });
  window.addEventListener("hashchange", () => runScan());
  window.addEventListener("beforeunload", () => stopLiveVoice({ clearNote: true }));

  if (chrome.runtime?.onMessage) {
    chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
      if (msg?.type === "RUKPAY_TRIGGER_AGENT") {
        lastSignature = "";
        setExpanded(true);
        runScan(true);
        sendResponse({ ok: true });
      }
    });
  }

  scheduleScan();
})();
