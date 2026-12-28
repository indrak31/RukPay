// Floating RukPay AI Agent for live store checkouts (Shadow-DOM isolated).
// Reuses RukPayAdapters + RukPayCartReader. Zero automatic network calls,
// zero merchant DOM clicks, zero payment access. Triggers only on user click
// (or explicit Side Panel RUKPAY_TRIGGER_AGENT message).
(() => {
  const Adapters = globalThis.RukPayAdapters;
  const Reader = globalThis.RukPayCartReader;
  if (!Adapters || !Reader) return;
  if (window.__rukpayAgentMounted) return;

  const adapter = Adapters.matchAdapter(location.hostname);
  if (!adapter) return;
  if (!document.body) return;
  window.__rukpayAgentMounted = true;

  let hostEl = null;
  let shadow = null;
  let overlayEl = null;
  let lastSig = "";
  let scanSeq = 0;
  let detectTimer = null;
  let currentTheme = "light";
  let currentLanguage = "hi-IN";
  let holidaySnowEnabled = true;
  let snowRaf = null;
  let snowFlakes = [];
  let isExpanded = false;
  let dismissedForSig = "";
  let activeCart = null;
  let lastAuditSteps = [];
  let lastAuditDurationMs = 0;
  let traceExpanded = false;

  // Audio playback
  let lastAudioEl = null;
  let alertPlaying = false;

  // Live conversational voice & chat
  let chatHistory = [];
  let chatOpen = false;
  let voiceModeActive = false;
  let voiceState = "idle";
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
  let voiceTone = "direct";
  let voiceAutoLang = true;
  let lastDetectedLang = null;
  let lastTimings = null;
  let streamPort = null;
  let playCtx = null;
  let playAnalyser = null;
  let playAnimRaf = null;

  const LOCALE_SHORT = {
    "en-IN": "English", "hi-IN": "Hindi", "ta-IN": "Tamil", "mr-IN": "Marathi",
    "bn-IN": "Bengali", "te-IN": "Telugu", "gu-IN": "Gujarati", "kn-IN": "Kannada",
    "ml-IN": "Malayalam", "pa-IN": "Punjabi", "od-IN": "Odia"
  };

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
    clock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
    mic: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><path d="M12 19v3"/></svg>',
    send: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m22 2-7 20-4-9-9-4Z"/><path d="M22 2 11 13"/></svg>',
    volume: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/></svg>',
    stop: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="6" y="6" width="12" height="12" rx="2"/></svg>',
    translate: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 8 6 6"/><path d="m4 14 6-6 2-3"/><path d="M2 5h12"/><path d="M7 2h1"/><path d="m22 22-5-10-5 10"/><path d="M14 18h6"/></svg>',
    spinner: '<svg class="rp-spin" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M21 12a9 9 0 1 1-6.219-8.56"/></svg>'
  };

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
    budget_exceeded: "Over budget"
  };

  function escapeHtml(s) {
    return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }

  function formatInrPaise(paise) {
    const sign = paise < 0 ? "-" : "";
    const abs = Math.abs(Math.round(Number(paise) || 0));
    const r = Math.floor(abs / 100);
    const p = abs % 100;
    return p === 0 ? `${sign}₹${r.toLocaleString("en-IN")}` : `${sign}₹${r.toLocaleString("en-IN")}.${String(p).padStart(2, "0")}`;
  }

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

  function getLogoUrl(theme) {
    return chrome.runtime.getURL(theme === "dark" ? "icons/rukpay-wordmark-dark.png" : "icons/rukpay-wordmark-light.png");
  }

  function getMascotUrl(theme) {
    return chrome.runtime.getURL(theme === "dark" ? "icons/mascot-dark.png" : "icons/mascot-light.png");
  }

  function getStableCartId(merchant, totalPaise, orderKey) {
    const raw = `live::${String(merchant || "").toLowerCase()}::${orderKey || ""}::${totalPaise || 0}`;
    let h = 0x811c9dc5;
    for (let i = 0; i < raw.length; i++) {
      h ^= raw.charCodeAt(i);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    return `cart-${String(merchant || "store").toLowerCase().replace(/[^a-z0-9]/g, "")}-${h.toString(16).padStart(8, "0")}`;
  }

  function readLiveCart() {
    let snap;
    try {
      snap = Reader.readPageSnapshot(adapter);
    } catch {
      return null;
    }
    if (!snap || !["cart_detected", "checkout_detected"].includes(snap.state) || !Number.isFinite(snap.total) || snap.total <= 0) {
      return null;
    }
    const fees = (snap.fees || []).map(({ target, ...f }) => ({
      label: f.label,
      amount: (Number(f.amount_paise) || 0) / 100,
      amount_paise: Math.round(Number(f.amount_paise) || 0),
      category: f.category || "required_charge",
      selection_state: f.selection_state || "unknown",
      selected: f.selected !== false,
      removable: false,
      source: "merchant_dom"
    }));
    const subtotalPaise = Number.isFinite(snap.subtotal)
      ? Math.round(snap.subtotal)
      : Number.isFinite(snap.computed)
        ? Math.round(snap.computed)
        : Math.max(0, Math.round(snap.total) - fees.reduce((s, f) => s + f.amount_paise, 0));

    const localItemNames = (snap.items || [])
      .map((it) => String(it?.name || "").trim())
      .filter(Boolean)
      .slice(0, 8);

    return {
      source: "merchant_dom",
      merchant: snap.merchant || adapter.name,
      cartId: getStableCartId(snap.merchant || adapter.name, Math.round(snap.total), snap.orderKey),
      subtotal_paise: subtotalPaise,
      total_paise: Math.round(snap.total),
      fees,
      items: [], // Product names stay strictly local (never sent to backend/Sarvam)
      localItemNames, // Used only for local cross-tab compare & peer search links
      hour_local: new Date().getHours(),
      language_code: currentLanguage
    };
  }

  function buildSig(cart) {
    if (!cart) return "";
    return JSON.stringify({
      m: cart.merchant,
      sub: cart.subtotal_paise,
      t: cart.total_paise,
      f: cart.fees.map((f) => [f.label, f.amount_paise]),
      l: cart.language_code
    });
  }

  function ensureOverlay() {
    if (overlayEl && hostEl && document.body.contains(hostEl)) return overlayEl;
    hostEl = document.createElement("div");
    hostEl.id = "rukpay-agent-host";
    hostEl.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;z-index:2147483647;pointer-events:auto;";
    shadow = hostEl.attachShadow({ mode: "open" });

    const cssLink = document.createElement("link");
    cssLink.rel = "stylesheet";
    cssLink.href = chrome.runtime.getURL("overlay.css");
    shadow.appendChild(cssLink);

    const el = document.createElement("aside");
    el.id = "rukpay-overlay";
    el.classList.add("rp-collapsed");
    if (currentTheme === "dark") el.classList.add("rp-dark");
    const logoUrl = getLogoUrl(currentTheme);
    el.innerHTML = `
      <canvas class="rp-snow-canvas" aria-hidden="true"></canvas>

      <div class="rp-launcher" aria-label="RukPay AI agent launcher">
        <div class="rp-launcher-brand">
          <img class="rp-logo" src="${logoUrl}" alt="RukPay" />
          <span class="rp-launcher-sep" aria-hidden="true"></span>
          <span id="rp-launcher-meta" class="rp-launcher-meta">Cart ready</span>
        </div>
        <button type="button" id="rp-check-cart-btn" class="rp-launcher-btn">
          ${ICONS.scan}
          <span>Check cart</span>
        </button>
      </div>

      <div class="rp-panel-shell">
        <div class="rp-head">
          <div class="rp-brand"><img class="rp-logo" src="${logoUrl}" alt="RukPay" /></div>
          <div class="rp-head-right">
            <span id="rp-source-pill" class="rp-source-pill rp-source-live">Live</span>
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
    shadow.appendChild(el);
    document.body.appendChild(hostEl);
    overlayEl = el;

    el.querySelector("#rp-check-cart-btn").addEventListener("click", (e) => {
      e.stopPropagation();
      dismissedForSig = "";
      setExpanded(true);
      const cart = readLiveCart();
      if (cart) {
        runAudit(true);
      } else {
        const prod = readLiveProduct();
        if (prod) runProductDealSearch(prod);
        else runAudit(true);
      }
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
      dismissedForSig = lastSig;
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

    syncSnow();
    return el;
  }

  function syncSnow() {
    if (!overlayEl) return;
    const active = inHolidayWindow && holidaySnowEnabled;
    overlayEl.classList.toggle("rp-holiday", active);
    const canvas = overlayEl.querySelector(".rp-snow-canvas");
    if (snowRaf) {
      cancelAnimationFrame(snowRaf);
      snowRaf = null;
    }
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    if (!active) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      return;
    }
    const draw = (ts = 0) => {
      if (!overlayEl || !inHolidayWindow || !holidaySnowEnabled) return;
      const w = overlayEl.clientWidth || 372;
      const h = overlayEl.clientHeight || 360;
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      if (snowFlakes.length === 0) {
        snowFlakes = Array.from({ length: 14 }, () => ({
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
      for (const f of snowFlakes) {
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
      if (!reducedMotion) snowRaf = requestAnimationFrame(draw);
    };
    draw(0);
  }

  function applyTheme(theme) {
    currentTheme = theme === "dark" ? "dark" : "light";
    if (!overlayEl) return;
    overlayEl.classList.toggle("rp-dark", currentTheme === "dark");
    const logoUrl = getLogoUrl(currentTheme);
    const mascotUrl = getMascotUrl(currentTheme);
    overlayEl.querySelectorAll(".rp-logo").forEach((img) => { img.src = logoUrl; });
    overlayEl.querySelectorAll(".rp-msg-avatar,.rp-scan-mascot").forEach((img) => { img.src = mascotUrl; });
  }

  if (chrome.storage?.local) {
    chrome.storage.local.get(["theme", "holidaySnow", "languageCode"], (res) => {
      holidaySnowEnabled = res?.holidaySnow !== false;
      currentLanguage = res?.languageCode || "hi-IN";
      applyTheme(res?.theme === "dark" ? "dark" : "light");
      syncSnow();
    });
    chrome.storage.onChanged.addListener((changes) => {
      if (changes.theme) applyTheme(changes.theme.newValue === "dark" ? "dark" : "light");
      if (changes.holidaySnow) {
        holidaySnowEnabled = changes.holidaySnow.newValue !== false;
        syncSnow();
      }
      if (changes.languageCode?.newValue) {
        currentLanguage = changes.languageCode.newValue;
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
    const playBtn = overlayEl?.querySelector("#rp-play-btn");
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
      audio.addEventListener("ended", () => { finish(); if (onEnded) onEnded(); });
      audio.addEventListener("error", () => { finish(); if (onError) onError(new Error("Audio error")); });
      audio.play().catch((err) => { finish(); if (onError) onError(err); });
      return audio;
    } catch (err) {
      if (onError) onError(err);
      return null;
    }
  }

  function updateHeaderPill() {
    const pill = overlayEl?.querySelector("#rp-source-pill");
    if (!pill) return;
    if (voiceModeActive && voiceState !== "idle") {
      const labels = { listening: "Listening", transcribing: "Transcribing", thinking: "Thinking", speaking: "Speaking" };
      pill.textContent = labels[voiceState] || "Live voice";
      pill.className = "rp-source-pill rp-source-active";
      return;
    }
    pill.textContent = "Live";
    pill.className = "rp-source-pill rp-source-live";
  }

  function updateTalkButtonLabel() {
    const btn = overlayEl?.querySelector("#rp-talk-btn");
    const micBtn = overlayEl?.querySelector("#rp-composer-mic");
    if (micBtn) micBtn.classList.toggle("rp-mic-on", voiceModeActive);
    if (!btn) return;
    btn.classList.toggle("rp-btn-live-on", voiceModeActive);
    btn.classList.toggle("rp-btn-primary", !voiceModeActive);
    btn.innerHTML = `${ICONS.mic}<span>${voiceModeActive ? "Voice on" : "Talk live"}</span>`;
  }

  function setExpanded(nextExpanded) {
    isExpanded = Boolean(nextExpanded);
    if (!overlayEl) return;
    overlayEl.classList.toggle("rp-collapsed", !isExpanded);
    if (!isExpanded) {
      try { stopLiveVoice({ clearNote: true }); } catch {}
      try { stopAudioPlayback(); } catch {}
    }
    try { syncSnow(); } catch {}
  }

  function renderTraceStepsHtml(steps) {
    return steps.map((s, idx) => {
      const cls = s.status === "done" ? "is-done" : s.status === "active" ? "is-active" : s.status === "warn" ? "is-warn" : "is-pending";
      const icon = s.status === "active"
        ? ICONS.spinner
        : s.status === "done"
          ? ICONS.check
          : s.status === "warn"
            ? ICONS.alert
            : '<span class="rp-step-dot" aria-hidden="true"></span>';
      const rightMeta = s.detail ? `<span class="rp-step-meta">${escapeHtml(s.detail)}</span>` : "";
      return `<div class="rp-step ${cls}" style="--i:${idx}"><span class="rp-step-icon">${icon}</span><span class="rp-step-title">${escapeHtml(s.title)}</span>${rightMeta}</div>`;
    }).join("");
  }

  function renderAnalyzing(cart, steps) {
    const el = ensureOverlay();
    el.classList.remove("rp-hidden");
    el.querySelector("#rp-composer")?.classList.add("rp-is-hidden");
    el.querySelector("#rp-footer")?.classList.add("rp-is-hidden");
    updateHeaderPill();
    const mascotUrl = getMascotUrl(currentTheme);
    const body = el.querySelector("#rp-body");
    body.innerHTML = `
      <div class="rp-trace-box rp-anim-in">
        <div class="rp-scan-hero">
          <div class="rp-scan-orbit" aria-hidden="true">
            <svg class="rp-scan-ring" viewBox="0 0 44 44" fill="none">
              <circle class="rp-scan-ring-bg" cx="22" cy="22" r="19" stroke-width="2"></circle>
              <path d="M22 3a19 19 0 0 1 16.45 9.5" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"></path>
            </svg>
            <img class="rp-scan-mascot" src="${mascotUrl}" alt="" />
          </div>
          <div class="rp-scan-copy">
            <span class="rp-scan-kicker">${escapeHtml(cart.merchant)}</span>
            <span class="rp-scan-title">Checking ${escapeHtml(formatInrPaise(cart.total_paise))}</span>
          </div>
        </div>
        <div class="rp-trace-progress" aria-hidden="true"></div>
        <div class="rp-trace-list">${renderTraceStepsHtml(steps)}</div>
      </div>
    `;
    body.scrollTop = 0;
  }

  function buildVoiceBarHtml() {
    if (!voiceModeActive) return "";
    const titles = { listening: "Listening…", transcribing: "Transcribing…", thinking: "Thinking…", speaking: "Speaking…", idle: "Live voice" };
    const hints = { listening: voiceStatusSub || "Speak naturally · pauses auto-send", transcribing: "Saaras v4 (codemix)", thinking: "Sarvam 105B · bill grounded", speaking: "Tap bar to interrupt", idle: "" };
    const bars = Array.from({ length: 16 }, () => "<span></span>").join("");
    return `
      <div id="rp-voice-bar" class="rp-voice-bar is-${escapeHtml(voiceState)}" role="status" aria-live="polite">
        <div class="rp-voice-top">
          <div class="rp-voice-copy">
            <span class="rp-voice-state">${escapeHtml(titles[voiceState] || "Live voice")}</span>
            <span class="rp-voice-sub">${escapeHtml(hints[voiceState] || "")}</span>
          </div>
          <div class="rp-voice-actions">
            ${voiceState === "listening" ? `<button type="button" id="rp-send-turn-btn" class="rp-mini-pill">Send</button>` : ""}
            ${voiceState === "speaking" ? `<button type="button" id="rp-interrupt-btn" class="rp-mini-pill">Interrupt</button>` : ""}
            <button type="button" id="rp-end-voice-btn" class="rp-btn rp-btn-end">End</button>
          </div>
        </div>
        <div class="rp-spectrum" aria-hidden="true">${bars}</div>
      </div>
    `;
  }

  function buildLatStripHtml() {
    const chips = [];
    if (voiceAutoLang && lastDetectedLang && LOCALE_SHORT[lastDetectedLang]) {
      chips.push(`<span class="rp-lat-chip is-lang">Detected ${escapeHtml(LOCALE_SHORT[lastDetectedLang])}</span>`);
    }
    if (lastTimings?.stt) chips.push(`<span class="rp-lat-chip">Saaras ${(lastTimings.stt / 1000).toFixed(1)}s</span>`);
    if (lastTimings?.llm) chips.push(`<span class="rp-lat-chip">105B ${(lastTimings.llm / 1000).toFixed(1)}s</span>`);
    if (lastTimings?.tts) chips.push(`<span class="rp-lat-chip">Bulbul ${(lastTimings.tts / 1000).toFixed(1)}s</span>`);
    if (lastTimings?.total) chips.push(`<span class="rp-lat-chip">Total ${(lastTimings.total / 1000).toFixed(1)}s</span>`);
    return chips.length ? `<div class="rp-lat-strip">${chips.join("")}</div>` : "";
  }

  function buildActionChipHtml(action, idx) {
    if (!action?.type) return "";
    if (action.type === "CHECK_BUDGET") {
      return `<div><span class="rp-action-chip ${action.fits ? "is-ok" : "is-warn"}">${escapeHtml(action.label || "Budget checked")}</span></div>`;
    }
    return `<div><button type="button" class="rp-action-chip" data-rp-action="${idx}">${escapeHtml(action.label || "Apply")}</button></div>`;
  }

  function renderChatSection(scrollToBottom = false) {
    const sec = overlayEl?.querySelector("#rp-chat-section");
    if (!sec) return;
    const show = chatOpen || voiceModeActive || chatHistory.length > 0 || Boolean(voiceNote);
    sec.classList.toggle("rp-is-hidden", !show);
    if (!show) return;

    const mascotUrl = getMascotUrl(currentTheme);
    const langOpts = `<option value="auto"${voiceAutoLang ? " selected" : ""}>Auto-detect</option>` +
      Object.entries(LOCALE_SHORT).map(([code, name]) =>
        `<option value="${code}"${!voiceAutoLang && currentLanguage === code ? " selected" : ""}>${name}</option>`
      ).join("");

    const toolsHtml = `
      <div class="rp-voice-tools">
        <div class="rp-tone-seg" role="group" aria-label="Voice tone">
          ${["calm", "direct", "confess"].map((t) =>
            `<button type="button" class="rp-tone-btn ${voiceTone === t ? "is-active" : ""}" data-rp-tone="${t}">${t[0].toUpperCase() + t.slice(1)}</button>`
          ).join("")}
        </div>
        <select id="rp-lang-mini" class="rp-lang-mini" aria-label="Voice language">${langOpts}</select>
      </div>
      <div class="rp-starters">
        <button type="button" class="rp-chip" data-rp-prompt="Explain my fees and taxes clearly.">Explain fees</button>
        <button type="button" class="rp-chip" data-rp-prompt="What charges here are optional?">What to skip?</button>
        <button type="button" class="rp-chip" data-rp-prompt="Should I pause for 2 hours or pay now?">Should I pause?</button>
      </div>
    `;

    const threadHtml = chatHistory.map((m, idx) => {
      if (m.role === "user") {
        return `<div class="rp-msg rp-msg-user"><div class="rp-msg-bubble">${escapeHtml(m.content)}</div></div>`;
      }
      const meta = [];
      if (m.timingsMs?.total) meta.push(`${(m.timingsMs.total / 1000).toFixed(1)}s`);
      if (m.model) meta.push(m.model);
      const actionOrStatus = m.streaming
        ? `<span>${escapeHtml(m.streamLabel || "Generating…")}</span>`
        : `<button type="button" class="rp-msg-replay" data-msg-idx="${idx}">${ICONS.volume}<span>Replay</span></button>`;
      return `<div class="rp-msg rp-msg-ai"><img class="rp-msg-avatar" src="${mascotUrl}" alt="" /><div class="rp-msg-bubble"><div>${escapeHtml(m.content)}</div>${buildActionChipHtml(m.action, idx)}<div class="rp-msg-meta">${actionOrStatus}${meta.length ? `<span>${escapeHtml(meta.join(" · "))}</span>` : ""}</div></div></div>`;
    }).join("");

    const noteHtml = voiceNote
      ? `<div class="rp-msg-note"><div>${escapeHtml(voiceNote)}</div>${voiceNoteIsMicBlock ? `<div class="rp-note-actions"><button type="button" id="rp-open-mic-tab-btn" class="rp-mini-pill">Enable mic once</button><button type="button" id="rp-retry-mic-btn" class="rp-mini-pill">Try again</button></div>` : ""}</div>`
      : "";
    const emptyHint = !voiceModeActive && chatHistory.length === 0 && !voiceNote
      ? `<div class="rp-muted" style="margin-top:0;">Tap a quick prompt, type below, or speak hands-free.</div>`
      : "";

    sec.innerHTML = `${toolsHtml}${buildVoiceBarHtml()}${buildLatStripHtml()}<div id="rp-thread" class="rp-thread">${threadHtml}${noteHtml}${emptyHint}</div>`;

    sec.querySelectorAll("[data-rp-tone]").forEach((b) => {
      b.addEventListener("click", () => {
        voiceTone = b.dataset.rpTone || "direct";
        renderChatSection(false);
      });
    });
    sec.querySelector("#rp-lang-mini")?.addEventListener("change", (e) => {
      const val = e.target.value;
      voiceAutoLang = val === "auto";
      if (!voiceAutoLang) currentLanguage = val;
    });
    sec.querySelectorAll("[data-rp-prompt]").forEach((c) => {
      c.addEventListener("click", () => sendTypedQuestion(c.dataset.rpPrompt, { speak: true }));
    });
    const voiceBar = sec.querySelector("#rp-voice-bar");
    if (voiceBar && voiceState === "speaking") {
      voiceBar.addEventListener("click", (e) => {
        if (e.target.closest("#rp-end-voice-btn")) return;
        interruptAndListen();
      });
    }
    sec.querySelector("#rp-interrupt-btn")?.addEventListener("click", () => interruptAndListen());
    sec.querySelector("#rp-send-turn-btn")?.addEventListener("click", () => {
      try { streamPort?.postMessage({ cmd: "SEND_NOW" }); } catch {}
    });
    sec.querySelector("#rp-end-voice-btn")?.addEventListener("click", () => stopLiveVoice({ clearNote: false }));
    sec.querySelector("#rp-retry-mic-btn")?.addEventListener("click", () => startLiveVoice());
    sec.querySelector("#rp-open-mic-tab-btn")?.addEventListener("click", () => chrome.runtime.sendMessage({ type: "OPEN_MIC_PERMISSION" }));
    sec.querySelectorAll("[data-rp-action]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const msg = chatHistory[parseInt(btn.dataset.rpAction, 10)];
        const action = msg?.action;
        if (!action || !activeCart) return;
        if (action.type === "PAUSE_CART") {
          btn.disabled = true;
          chrome.runtime.sendMessage({
            type: "RECORD_SAVING", kind: "freeze", cartId: activeCart.cartId,
            amountPaise: activeCart.total_paise, merchant: activeCart.merchant,
            durationMs: action.duration_ms || 7200000, source: "live_merchant", note: "Paused via voice agent"
          }, (resp) => {
            if (resp?.ok) {
              btn.classList.add("is-ok");
              btn.textContent = resp.meta?.reason === "already_paused" ? "Already paused" : "Pause started";
            } else { btn.disabled = false; }
          });
        } else if (action.type === "SHOW_FEE_ROW") {
          const q = String(action.query || "").toLowerCase();
          const row = [...document.querySelectorAll("div,li,tr,p,span,label")].find((el) =>
            el.children.length <= 4 && Adapters.isVisible(el) && Adapters.visibleText(el).toLowerCase().includes(q)
          );
          if (row) {
            row.scrollIntoView({ block: "center", behavior: reducedMotion ? "instant" : "smooth" });
            row.animate([{ outline: "3px solid #FF4D2D" }, { outline: "3px solid #FF4D2D" }], 1700);
            btn.classList.add("is-ok");
            btn.textContent = "Highlighted";
          } else {
            btn.classList.add("is-warn");
            btn.textContent = "Row not found";
          }
        } else if (action.type === "TRANSLATE_BREAKDOWN" && action.target_language_code) {
          voiceAutoLang = false;
          currentLanguage = action.target_language_code;
          btn.classList.add("is-ok");
          btn.textContent = `Switched to ${LOCALE_SHORT[currentLanguage] || currentLanguage}`;
        }
      });
    });
    sec.querySelectorAll(".rp-msg-replay").forEach((btn) => {
      btn.addEventListener("click", () => {
        const msg = chatHistory[parseInt(btn.dataset.msgIdx, 10)];
        if (!msg) return;
        if (msg.audioBase64) return playBase64Audio(msg.audioBase64, msg.mimeType || "audio/wav");
        btn.disabled = true;
        chrome.runtime.sendMessage({ type: "TTS_SPEAK", text: msg.content, languageCode: currentLanguage }, (resp) => {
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
      const body = overlayEl.querySelector("#rp-body");
      if (body) body.scrollTop = body.scrollHeight;
    }
  }

  function setSpectrumLevels(levels) {
    const bars = overlayEl?.querySelectorAll(".rp-spectrum span");
    if (!bars || !bars.length) return;
    bars.forEach((bar, i) => {
      bar.style.height = `${Math.max(5, Math.min(28, Math.round(levels[i] ?? 6)))}px`;
    });
  }

  function stopPlayAnim() {
    if (playAnimRaf) { cancelAnimationFrame(playAnimRaf); playAnimRaf = null; }
  }

  function startOutputSpectrum(audioEl) {
    stopPlayAnim();
    if (reducedMotion) return;
    let freqBuf = null;
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (Ctx && !audioEl._rpConnected) {
        if (!playCtx) playCtx = new Ctx();
        if (playCtx.state === "suspended") playCtx.resume().catch(() => {});
        const src = playCtx.createMediaElementSource(audioEl);
        playAnalyser = playCtx.createAnalyser();
        playAnalyser.fftSize = 64;
        src.connect(playAnalyser);
        playAnalyser.connect(playCtx.destination);
        audioEl._rpConnected = true;
        freqBuf = new Uint8Array(playAnalyser.frequencyBinCount);
      }
    } catch { freqBuf = null; }
    const tick = (ts) => {
      if (!lastAudioEl || lastAudioEl.paused || lastAudioEl.ended) return;
      if (playAnalyser && freqBuf) {
        playAnalyser.getByteFrequencyData(freqBuf);
        setSpectrumLevels(Array.from({ length: 16 }, (_, i) => {
          const dist = Math.round(Math.abs(i - 7.5));
          return 5 + ((freqBuf[Math.min(freqBuf.length - 1, dist)] || 0) / 255) * 22;
        }));
      } else {
        const t = ts * 0.008;
        setSpectrumLevels(Array.from({ length: 16 }, (_, i) => 6 + 16 * Math.abs(Math.sin(t + i * 0.5))));
      }
      playAnimRaf = requestAnimationFrame(tick);
    };
    playAnimRaf = requestAnimationFrame(tick);
  }

  function releaseMedia() {
    stopPlayAnim();
    if (streamPort) {
      try { streamPort.postMessage({ cmd: "STOP" }); } catch {}
      try { streamPort.disconnect(); } catch {}
      streamPort = null;
    }
    if (vadRaf) { cancelAnimationFrame(vadRaf); vadRaf = null; }
    if (mediaRecorder) { try { if (mediaRecorder.state !== "inactive") mediaRecorder.stop(); } catch {} mediaRecorder = null; }
    if (mediaStream) { mediaStream.getTracks().forEach((t) => { try { t.stop(); } catch {} }); mediaStream = null; }
    if (audioCtx) { try { audioCtx.close(); } catch {} audioCtx = null; }
    analyser = null;
  }

  function stopLiveVoice({ clearNote = false } = {}) {
    voiceTurnSeq++;
    voiceModeActive = false;
    voiceState = "idle";
    voiceDiscardTurn = true;
    voiceStatusSub = "";
    if (clearNote) { voiceNote = ""; voiceNoteIsMicBlock = false; }
    releaseMedia();
    stopAudioPlayback();
    updateHeaderPill();
    updateTalkButtonLabel();
    renderChatSection(false);
  }

  function buildOffscreenConfig() {
    return {
      languageCode: currentLanguage,
      autoLanguage: voiceAutoLang,
      tone: voiceTone,
      history: chatHistory.slice(-8).map((m) => ({ role: m.role, content: m.content })),
      merchant: activeCart?.merchant || "",
      subtotal_paise: activeCart?.subtotal_paise ?? null,
      total_paise: activeCart?.total_paise ?? null,
      fees: activeCart?.fees || [],
      items: []
    };
  }

  function interruptAndListen() {
    if (!voiceModeActive || !streamPort) return;
    stopAudioPlayback();
    stopPlayAnim();
    voiceTurnSeq++;
    voiceState = "listening";
    voiceStatusSub = "Speak naturally · pauses auto-send";
    updateHeaderPill();
    renderChatSection(true);
    try { streamPort.postMessage({ cmd: "INTERRUPT", config: buildOffscreenConfig() }); } catch {}
  }

  function startLiveVoice() {
    if (!activeCart) return;
    stopAudioPlayback();
    chatOpen = true;
    voiceNote = "";
    voiceNoteIsMicBlock = false;
    noSpeechCount = 0;

    if (streamPort) {
      try { streamPort.disconnect(); } catch {}
      streamPort = null;
    }

    const mySession = ++voiceTurnSeq;
    let aiMsg = null;
    let answerText = "";
    let sttMs = 0;
    let llmMs = 0;

    voiceModeActive = true;
    voiceState = "listening";
    voiceStatusSub = "Starting one-time mic…";
    updateHeaderPill();
    updateTalkButtonLabel();
    renderChatSection(true);

    const port = chrome.runtime.connect({ name: "rukpay-offscreen-voice" });
    streamPort = port;
    port.onDisconnect.addListener(() => {
      if (streamPort === port) {
        streamPort = null;
        if (voiceModeActive && mySession === voiceTurnSeq) {
          voiceNoteIsMicBlock = false;
          voiceNote = "Extension reloaded or disconnected — refresh this tab and tap Talk live.";
          stopLiveVoice({ clearNote: false });
        }
      }
    });

    port.onMessage.addListener((ev) => {
      if (!voiceModeActive || mySession !== voiceTurnSeq || streamPort !== port) return;
      if (ev.event === "levels" && Array.isArray(ev.levels)) {
        if (voiceState === "listening") setSpectrumLevels(ev.levels);
        return;
      }
      if (ev.event === "output_levels" && Array.isArray(ev.levels)) {
        if (voiceState === "speaking") setSpectrumLevels(ev.levels);
        return;
      }
      if (ev.event === "speaking_start") {
        voiceState = "speaking";
        voiceNote = "";
        updateHeaderPill();
        renderChatSection(true);
        return;
      }
      if (ev.event === "speaking_end") {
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
        const sub = overlayEl?.querySelector(".rp-voice-sub");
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
        noSpeechCount = 0;
        sttMs = ev.stt_ms || 0;
        lastDetectedLang = ev.detected_language || null;
        lastTimings = { stt: sttMs };
        chatHistory.push({ role: "user", content: ev.transcript });
        aiMsg = { role: "assistant", content: "Thinking…", streaming: true, streamLabel: "Sarvam 105B…" };
        chatHistory.push(aiMsg);
        voiceState = "thinking";
        updateHeaderPill();
        renderChatSection(true);
      } else if (ev.event === "answer") {
        answerText = ev.answer || "No reply returned.";
        llmMs = ev.llm_ms || 0;
        lastTimings = { stt: sttMs, llm: llmMs };
        if (aiMsg) {
          aiMsg.content = answerText;
          aiMsg.model = ev.model || "sarvam-105b";
          aiMsg.action = ev.action || null;
          aiMsg.streamLabel = "Generating voice…";
        }
        renderChatSection(true);
      } else if (ev.event === "audio") {
        lastTimings = ev.timings_ms || { stt: sttMs, llm: llmMs };
        if (aiMsg) {
          aiMsg.streaming = false;
          aiMsg.timingsMs = lastTimings;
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
          const el = playBase64Audio(aiMsg.audioBase64, aiMsg.mimeType, {
            onEnded: () => {
              stopPlayAnim();
              if (voiceModeActive && mySession === voiceTurnSeq && streamPort === port) {
                try { port.postMessage({ cmd: "LISTEN_AGAIN", config: buildOffscreenConfig() }); } catch {}
              }
            },
            onError: () => {
              stopPlayAnim();
              if (voiceModeActive && mySession === voiceTurnSeq && streamPort === port) {
                voiceNote = "Playback blocked — tap Replay.";
                try { port.postMessage({ cmd: "LISTEN_AGAIN", config: buildOffscreenConfig() }); } catch {}
              }
            }
          });
          if (el) startOutputSpectrum(el);
        } else {
          voiceNote = ev.audio_error ? "Voice reply unavailable — showing text reply." : "";
          renderChatSection(true);
          try { port.postMessage({ cmd: "LISTEN_AGAIN", config: buildOffscreenConfig() }); } catch {}
        }
      }
    });

    port.postMessage({ cmd: "START", config: buildOffscreenConfig() });
  }

  function pickMime() {
    if (typeof MediaRecorder?.isTypeSupported !== "function") return "";
    return ["audio/webm;codecs=opus", "audio/webm", "audio/ogg;codecs=opus", "audio/mp4"].find((t) => MediaRecorder.isTypeSupported(t)) || "";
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

    const mimeType = pickMime();
    try {
      mediaRecorder = mimeType ? new MediaRecorder(mediaStream, { mimeType }) : new MediaRecorder(mediaStream);
    } catch {
      voiceNote = "Could not start voice recording in this browser.";
      stopLiveVoice({ clearNote: false });
      return;
    }
    mediaRecorder.addEventListener("dataavailable", (e) => { if (e.data?.size) recordedChunks.push(e.data); });
    mediaRecorder.addEventListener("stop", async () => {
      if (vadRaf) { cancelAnimationFrame(vadRaf); vadRaf = null; }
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
        for (let i = 0; i < buf.length; i++) { const v = (buf[i] - 128) / 128; sumSq += v * v; }
        const rms = Math.sqrt(sumSq / buf.length);
        analyser.getByteFrequencyData(freqBuf);
        setSpectrumLevels(Array.from({ length: 16 }, (_, i) => {
          const dist = Math.round(Math.abs(i - 7.5));
          return 5 + Math.round(((freqBuf[Math.min(freqBuf.length - 1, dist * 2 + 2)] || 0) / 255) * 22);
        }));
        if (rms >= SPEECH_RMS_THRESHOLD) {
          if (!speechDetected) {
            speechDetected = true;
            speechStartedAt = now;
            const sub = overlayEl?.querySelector(".rp-voice-sub");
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
      if ((!speechDetected && elapsed >= NO_SPEECH_TIMEOUT_MS) || elapsed >= MAX_TURN_MS) {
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
    try { b64 = await blobToBase64(blob); } catch { voiceNote = "Could not process recorded audio."; stopLiveVoice({ clearNote: false }); return; }
    if (!voiceModeActive || sessionSeq !== voiceTurnSeq) return;

    if (streamPort) { try { streamPort.disconnect(); } catch {} streamPort = null; }
    let aiMsg = null;
    let answerText = "";
    let sttMs = 0;
    let llmMs = 0;

    const port = chrome.runtime.connect({ name: "rukpay-voice-stream" });
    streamPort = port;
    port.onDisconnect.addListener(() => {
      if (streamPort === port) {
        streamPort = null;
        if (voiceModeActive && sessionSeq === voiceTurnSeq) {
          voiceNoteIsMicBlock = false;
          voiceNote = "Extension reloaded or disconnected — refresh this tab and tap Talk live.";
          stopLiveVoice({ clearNote: false });
        }
      }
    });
    port.onMessage.addListener((ev) => {
      if (!voiceModeActive || sessionSeq !== voiceTurnSeq || streamPort !== port) return;
      if (ev.event === "no_speech") {
        try { port.disconnect(); } catch {}
        streamPort = null;
        return handleQuietTurn(sessionSeq);
      }
      if (ev.event === "error") {
        try { port.disconnect(); } catch {}
        streamPort = null;
        voiceNote = ev.detail || "Voice chat failed.";
        stopLiveVoice({ clearNote: false });
        return;
      }
      if (ev.event === "stt") {
        noSpeechCount = 0;
        sttMs = ev.stt_ms || 0;
        lastDetectedLang = ev.detected_language || null;
        lastTimings = { stt: sttMs };
        chatHistory.push({ role: "user", content: ev.transcript });
        aiMsg = { role: "assistant", content: "Thinking…", streaming: true, streamLabel: "Sarvam 105B…" };
        chatHistory.push(aiMsg);
        voiceState = "thinking";
        updateHeaderPill();
        renderChatSection(true);
      } else if (ev.event === "answer") {
        answerText = ev.answer || "No reply returned.";
        llmMs = ev.llm_ms || 0;
        lastTimings = { stt: sttMs, llm: llmMs };
        if (aiMsg) {
          aiMsg.content = answerText;
          aiMsg.model = ev.model || "sarvam-105b";
          aiMsg.action = ev.action || null;
          aiMsg.streamLabel = "Generating voice…";
        }
        renderChatSection(true);
      } else if (ev.event === "audio") {
        try { port.disconnect(); } catch {}
        streamPort = null;
        lastTimings = ev.timings_ms || { stt: sttMs, llm: llmMs };
        if (aiMsg) {
          aiMsg.streaming = false;
          aiMsg.timingsMs = lastTimings;
          aiMsg.audioBase64 = ev.audio?.audio_base64 || null;
          aiMsg.mimeType = ev.audio?.mime_type || "audio/wav";
        }
        if (aiMsg?.audioBase64) {
          voiceState = "speaking";
          updateHeaderPill();
          renderChatSection(true);
          const el = playBase64Audio(aiMsg.audioBase64, aiMsg.mimeType, {
            onEnded: () => { stopPlayAnim(); if (voiceModeActive && sessionSeq === voiceTurnSeq) beginListenTurn(sessionSeq); },
            onError: () => { stopPlayAnim(); if (voiceModeActive && sessionSeq === voiceTurnSeq) { voiceNote = "Playback blocked — tap Replay."; beginListenTurn(sessionSeq); } }
          });
          if (el) startOutputSpectrum(el);
        } else {
          voiceNote = ev.audio_error ? "Voice reply unavailable — showing text reply." : "";
          beginListenTurn(sessionSeq);
        }
      }
    });

    port.postMessage({
      type: "VOICE_TURN",
      audioBase64: b64,
      mimeType,
      languageCode: currentLanguage,
      autoLanguage: voiceAutoLang,
      tone: voiceTone,
      includeAudio: true,
      history: chatHistory.slice(-8).map((m) => ({ role: m.role, content: m.content })),
      merchant: activeCart?.merchant,
      subtotal_paise: activeCart?.subtotal_paise,
      total_paise: activeCart?.total_paise,
      fees: activeCart?.fees || [],
      items: []
    });
  }

  function sendTypedQuestion(question, { speak = false } = {}) {
    if (!activeCart || chatSending) return;
    chatOpen = true;
    chatSending = true;
    voiceNote = "";
    const sendBtn = overlayEl?.querySelector("#rp-composer-send");
    if (sendBtn) sendBtn.disabled = true;
    const myCartId = activeCart.cartId;
    const historySnap = chatHistory.slice(-8).map((m) => ({ role: m.role, content: m.content }));
    chatHistory.push({ role: "user", content: question });
    renderChatSection(true);
    chrome.runtime.sendMessage({
      type: "ASK_RUKPAY",
      question,
      languageCode: voiceAutoLang ? (lastDetectedLang || currentLanguage) : currentLanguage,
      tone: voiceTone,
      includeAudio: speak,
      history: historySnap,
      merchant: activeCart.merchant,
      subtotal_paise: activeCart.subtotal_paise,
      total_paise: activeCart.total_paise,
      fees: activeCart.fees,
      items: []
    }, (resp) => {
      chatSending = false;
      if (sendBtn) sendBtn.disabled = false;
      if (!activeCart || activeCart.cartId !== myCartId) return;
      if (chrome.runtime.lastError || !resp?.ok) {
        voiceNote = chrome.runtime.lastError ? "Extension reloaded. Refresh this tab." : (resp?.error || "Could not reach backend.");
        renderChatSection(true);
        return;
      }
      const d = resp.data || {};
      const aiMsg = {
        role: "assistant",
        content: d.answer || "No reply returned.",
        model: d.model || "sarvam-105b",
        action: d.action || null,
        audioBase64: d.audio?.audio_base64 || null,
        mimeType: d.audio?.mime_type || "audio/wav"
      };
      chatHistory.push(aiMsg);
      renderChatSection(true);
      if (speak && aiMsg.audioBase64) {
        const el = playBase64Audio(aiMsg.audioBase64, aiMsg.mimeType);
        if (el) startOutputSpectrum(el);
      }
    });
  }

  function safeHttpsUrl(url) {
    try {
      const u = new URL(String(url || ""));
      return u.protocol === "https:" ? u.href : "";
    } catch {
      return "";
    }
  }

  function readLiveProduct() {
    let snap;
    try {
      snap = Reader.readPageSnapshot(adapter);
    } catch {
      snap = null;
    }
    if (snap?.state === "product_browsing" && snap.product?.name && Number.isFinite(snap.product?.price_paise) && snap.product.price_paise > 0) {
      return {
        merchant: snap.merchant || adapter.name,
        name: String(snap.product.name).trim().slice(0, 140),
        price_paise: Math.round(snap.product.price_paise),
      };
    }
    // Direct fallback on product paths when a side drawer exists (e.g. Amazon #ewc-content)
    if (!adapter.cartPathRe?.test(location.pathname) && adapter.productPathRe?.test(location.pathname)) {
      try {
        const p = Adapters.readProductFallback(adapter);
        if (p?.name && Number.isFinite(p.price_paise) && p.price_paise > 0) {
          return {
            merchant: adapter.name,
            name: String(p.name).trim().slice(0, 140),
            price_paise: Math.round(p.price_paise),
          };
        }
      } catch {}
    }
    return null;
  }

  const STORE_BADGE_MAP = {
    bigbasket: ["BB", "#4d7c0f"],
    amazon: ["AZ", "#b45309"],
    flipkart: ["FK", "#1d4ed8"],
    zepto: ["ZP", "#6d28d9"],
    blinkit: ["BK", "#a16207"],
    swiggy: ["SW", "#c2410c"],
    zomato: ["ZM", "#be123c"],
    myntra: ["MY", "#be185d"],
    reliance: ["RD", "#b91c1c"],
    croma: ["CR", "#0f766e"],
    tata: ["TC", "#9d174d"],
    meesho: ["MS", "#7e22ce"],
    jiomart: ["JM", "#1e40af"],
    ajio: ["AJ", "#334155"],
    nykaa: ["NY", "#be185d"],
    "1mg": ["1M", "#b91c1c"],
    pharmeasy: ["PE", "#0f766e"],
    netmeds: ["NM", "#0e7490"],
    vijay: ["VS", "#991b1b"],
  };

  function storeBadgeMeta(storeName) {
    const raw = String(storeName || "Store").trim();
    const low = raw.toLowerCase();
    for (const [key, meta] of Object.entries(STORE_BADGE_MAP)) {
      if (low.includes(key)) return { code: meta[0], bg: meta[1] };
    }
    const words = raw.replace(/[^a-z0-9\s]/gi, "").trim().split(/\s+/).filter(Boolean);
    const code = words.length >= 2
      ? (words[0][0] + words[1][0]).toUpperCase()
      : raw.slice(0, 2).toUpperCase();
    return { code: code || "ST", bg: "#374151" };
  }

  function cleanDealNote(raw) {
    const text = String(raw || "").replace(/\s+/g, " ").trim();
    if (!text) return "";
    const bad = /\b(?:url|slug|product\s+id|tracker|trackers|fluctuat|recorded|recent\s+weeks|unrelated|resol\w*|citation|source|other\s+stores?)\b|^other$/i;
    const parts = text
      .split(/[.;|\n]+/)
      .map((p) => p.replace(/^[\s,;:\-–]+|[\s,;:\-–]+$/g, ""))
      .filter((p) => p && !bad.test(p));
    if (!parts.length) return "";
    const joined = parts.join(" · ");
    if (joined.length <= 46) return joined;
    const cut = joined.slice(0, 46);
    const sp = cut.lastIndexOf(" ");
    return (sp > 16 ? cut.slice(0, sp) : cut).replace(/[\s,;:\-–·]+$/, "");
  }

  const STORE_LOGO_FILES = [
    ["nykaa fashion", "stores/nykaafashion.jpg"],
    ["nykaafashion", "stores/nykaafashion.jpg"],
    ["nykaa", "stores/nykaa.png"],
    ["bigbasket", "stores/bigbasket.png"],
    ["amazon", "stores/amazon.png"],
    ["flipkart", "stores/flipkart.png"],
    ["zepto", "stores/zepto.png"],
    ["blinkit", "stores/blinkit.png"],
    ["swiggy", "stores/swiggy.png"],
    ["zomato", "stores/zomato.png"],
    ["myntra", "stores/myntra.png"],
    ["reliance", "stores/reliancedigital.png"],
    ["croma", "stores/croma.png"],
    ["tata cliq", "stores/tatacliq.jpg"],
    ["tatacliq", "stores/tatacliq.jpg"],
    ["tata neu", "stores/tataneu.png"],
    ["tataneu", "stores/tataneu.png"],
    ["meesho", "stores/meesho.png"],
    ["jiomart", "stores/jiomart.png"],
    ["ajio", "stores/ajio.png"],
    ["1mg", "stores/1mg.jpg"],
    ["pharmeasy", "stores/pharmeasy.jpg"],
    ["netmeds", "stores/netmeds.png"],
    ["apollo", "stores/apollo247.png"],
    ["vijay", "stores/vijaysales.jpg"],
    ["snapdeal", "stores/snapdeal.png"],
    ["firstcry", "stores/firstcry.png"],
    ["lenskart", "stores/lenskart.png"],
    ["purplle", "stores/purplle.jpg"],
    ["bewakoof", "stores/bewakoof.png"],
    ["dmart", "stores/dmart.jpg"],
  ];

  function getStoreLogoUrl(storeName) {
    const low = String(storeName || "").toLowerCase();
    for (const [key, rel] of STORE_LOGO_FILES) {
      if (low.includes(key)) {
        try {
          if (typeof chrome !== "undefined" && chrome.runtime?.getURL) {
            return chrome.runtime.getURL(rel);
          }
        } catch {}
      }
    }
    return "";
  }

  function renderStoreAvatarHtml(storeName, { mini = false } = {}) {
    const badge = storeBadgeMeta(storeName);
    const logoUrl = getStoreLogoUrl(storeName);
    const cls = mini ? " is-mini" : "";
    if (logoUrl) {
      return `<span class="rp-store-logo-wrap${cls}" data-fallback-code="${escapeHtml(badge.code)}" data-fallback-bg="${badge.bg}"><img class="rp-store-logo" src="${escapeHtml(logoUrl)}" alt="" decoding="async" /></span>`;
    }
    return `<span class="rp-store-badge${cls}" style="background:${badge.bg}" aria-hidden="true">${escapeHtml(badge.code)}</span>`;
  }

  function wireStoreLogoFallbacks(container) {
    if (!container) return;
    container.querySelectorAll("img.rp-store-logo").forEach((img) => {
      img.addEventListener("error", () => {
        const wrap = img.closest(".rp-store-logo-wrap");
        if (!wrap) return;
        const code = wrap.dataset.fallbackCode || "ST";
        const bg = wrap.dataset.fallbackBg || "#374151";
        wrap.className = wrap.classList.contains("is-mini") ? "rp-store-badge is-mini" : "rp-store-badge";
        wrap.style.background = bg;
        wrap.textContent = code;
      }, { once: true });
    });
  }

  function renderDealsMarkup(deals, currentPaise) {
    if (!Array.isArray(deals) || deals.length === 0) {
      return `<div class="rp-deal-empty">No verified matching listings found on other Indian stores right now.</div>`;
    }
    const bestIdx = deals.findIndex((d) => d.cheaper && Number.isFinite(d.diff_paise) && d.diff_paise > 0);
    return deals
      .map((d, idx) => {
        const href = safeHttpsUrl(d.url);
        if (!href) return "";
        const isBest = idx === bestIdx;
        const storeName = d.store || "Store";
        const priceTxt = Number.isFinite(d.price_paise) ? formatInrPaise(d.price_paise) : "Check price";
        let deltaHtml = "";
        let isMeaningful = false;
        if (d.cheaper && Number.isFinite(d.diff_paise) && d.diff_paise > 0) {
          const pct = Number.isFinite(currentPaise) && currentPaise > 0
            ? Math.round((d.diff_paise / currentPaise) * 100)
            : 0;
          isMeaningful = d.diff_paise >= 1000 || pct >= 1;
          deltaHtml = isMeaningful
            ? `<span class="rp-deal-save">Save ${formatInrPaise(d.diff_paise)}${pct >= 1 ? ` · ${pct}%` : ""}</span>`
            : `<span class="rp-deal-save">${formatInrPaise(d.diff_paise)} less</span>`;
        } else if (Number.isFinite(d.price_paise) && Number.isFinite(currentPaise)) {
          if (d.price_paise === currentPaise) {
            deltaHtml = `<span class="rp-deal-same">Same price</span>`;
          } else if (d.price_paise > currentPaise) {
            deltaHtml = `<span class="rp-deal-more">+${formatInrPaise(d.price_paise - currentPaise)}</span>`;
          }
        }
        const cleanedNote = cleanDealNote(d.note);
        const noteHtml = cleanedNote ? `<div class="rp-deal-note">${escapeHtml(cleanedNote)}</div>` : "";
        const bestTag = isBest ? `<span class="rp-deal-best-tag">${isMeaningful ? "Best deal" : "Lowest price"}</span>` : "";
        const verifiedHtml = d.url_verified !== false
          ? `<span class="rp-deal-verified"><span class="rp-deal-vdot" aria-hidden="true"></span>Verified link</span>`
          : `<span></span>`;
        return `<a class="rp-deal-card ${d.cheaper ? "is-cheaper" : ""} ${isBest ? "is-best" : ""}" href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer">
          <div class="rp-deal-top">
            <div class="rp-deal-brand">
              ${renderStoreAvatarHtml(storeName)}
              <div class="rp-deal-brand-text">
                <span class="rp-deal-store">${escapeHtml(storeName)}</span>
                ${bestTag}
              </div>
            </div>
            <div class="rp-deal-price-col">
              <strong class="rp-deal-price">${priceTxt}</strong>
              ${deltaHtml}
            </div>
          </div>
          <div class="rp-deal-title">${escapeHtml(d.title || "")}</div>
          ${noteHtml}
          <div class="rp-deal-foot">
            ${verifiedHtml}
            <span class="rp-deal-cta">Open on ${escapeHtml(storeName)} <span aria-hidden="true">↗</span></span>
          </div>
        </a>`;
      })
      .join("");
  }

  function cleanDealQuery(name) {
    const base = String(name || "")
      .replace(/\.{2,}.*$/g, "")
      .replace(/….*$/g, "")
      .replace(/\([^)]{1,32}\)/g, " ")
      .replace(/\b(?:free delivery|best seller|assured|new launch|latest|limited time)\b/gi, " ")
      .replace(/[|,]+/g, " ")
      .replace(/\s+/g, " ")
      .replace(/[\s,;:\-–]+$/g, "")
      .trim();
    if (base.length <= 72) return base;
    const cut = base.slice(0, 72);
    const sp = cut.lastIndexOf(" ");
    return (sp > 24 ? cut.slice(0, sp) : cut).replace(/[\s,;:\-–]+$/g, "").trim();
  }

  function renderDealSkeletons(count = 2) {
    return Array.from({ length: count }, () => `
      <div class="rp-deal-skel" aria-hidden="true">
        <div class="rp-skel-row">
          <span class="rp-skel rp-skel-avatar"></span>
          <span class="rp-skel rp-skel-store"></span>
          <span class="rp-skel rp-skel-price"></span>
        </div>
        <span class="rp-skel rp-skel-line"></span>
        <div class="rp-skel-foot">
          <span class="rp-skel rp-skel-tag"></span>
          <span class="rp-skel rp-skel-btn"></span>
        </div>
      </div>
    `).join("");
  }

  const dealCache = new Map();
  const autoDealChecked = new Set();

  function runProductDealSearch(prod, { autoPopup = false } = {}) {
    if (!prod?.name) return;
    const cleanQ = cleanDealQuery(prod.name) || prod.name;
    const mySig = `prod:${prod.merchant}:${cleanQ}:${prod.price_paise}`;
    const cached = dealCache.get(mySig);

    const renderDealsIntoBody = (data) => {
      const el = ensureOverlay();
      el.classList.remove("rp-hidden");
      el.querySelector("#rp-composer")?.classList.add("rp-is-hidden");
      el.querySelector("#rp-footer")?.classList.add("rp-is-hidden");
      const sourcePill = el.querySelector("#rp-source-pill");
      if (sourcePill) { sourcePill.textContent = "Deal Radar"; sourcePill.className = "rp-source-pill rp-source-live"; }
      const body = el.querySelector("#rp-body");
      const deals = data.deals || [];
      const saving = Number(data.cheapest_saving_paise) || 0;
      const top = deals.find((d) => d.cheaper && Number.isFinite(d.diff_paise) && d.diff_paise > 0) || null;
      const pct = saving > 0 && prod.price_paise > 0 ? Math.round((saving / prod.price_paise) * 100) : 0;
      const meaningful = saving >= 1000 || pct >= 1;
      const headText = saving > 0
        ? (meaningful ? "Better deal found" : "Lowest price found")
        : deals.length > 0
          ? `${deals.length} verified match${deals.length === 1 ? "" : "es"}`
          : "Lowest verified price here";
      const stripHtml = top
        ? `<div class="rp-deal-summary">
            <div class="rp-deal-sum-side">
              <span class="rp-deal-sum-brand">${renderStoreAvatarHtml(prod.merchant, { mini: true })}<span class="rp-deal-sum-lbl">${escapeHtml(prod.merchant)}</span></span>
              <span class="rp-deal-sum-old">${formatInrPaise(prod.price_paise)}</span>
            </div>
            <span class="rp-deal-sum-arrow" aria-hidden="true">→</span>
            <div class="rp-deal-sum-side">
              <span class="rp-deal-sum-brand">${renderStoreAvatarHtml(top.store, { mini: true })}<span class="rp-deal-sum-lbl is-ok">${escapeHtml(top.store)}</span></span>
              <strong class="rp-deal-sum-new">${formatInrPaise(top.price_paise)}</strong>
            </div>
            <span class="rp-deal-sum-pill">−${formatInrPaise(saving)}${pct >= 1 ? ` · ${pct}%` : ""}</span>
          </div>`
        : `<div class="rp-deal-sub">Here: ${escapeHtml(prod.merchant)} · ${formatInrPaise(prod.price_paise)}</div>`;
      body.innerHTML = `<div class="rp-main rp-deal-shell rp-anim-in">
        <div class="rp-deal-head">
          <div class="rp-headline" style="font-size:15px;letter-spacing:-0.02em;margin:0;">${escapeHtml(headText)}</div>
          <span class="rp-deal-count">${deals.length} store${deals.length === 1 ? "" : "s"}</span>
        </div>
        ${stripHtml}
        <div class="rp-deals-list">${renderDealsMarkup(deals, prod.price_paise)}</div>
        <div class="rp-deal-disclaimer"><span class="rp-deal-vdot" aria-hidden="true"></span><span>Verified links via Sarvam Cowork · Live prices may vary</span></div>
      </div>`;
      wireStoreLogoFallbacks(body);
    };

    if (cached) {
      lastSig = mySig;
      if (autoPopup) {
        const meta = overlayEl?.querySelector("#rp-launcher-meta");
        const btnSpan = overlayEl?.querySelector("#rp-check-cart-btn span");
        if (cached.cheapest_saving_paise > 0) {
          const top = cached.deals[0];
          if (meta) meta.textContent = `${top.store} ${formatInrPaise(top.price_paise)} (−${formatInrPaise(cached.cheapest_saving_paise)})`;
          if (btnSpan) btnSpan.textContent = "View deal";
          setExpanded(true);
          renderDealsIntoBody(cached);
        } else {
          if (meta) meta.textContent = `${prod.merchant} · Best price`;
          if (btnSpan) btnSpan.textContent = "See matches";
        }
      } else {
        setExpanded(true);
        renderDealsIntoBody(cached);
      }
      return;
    }

    lastSig = mySig;
    const el = ensureOverlay();
    el.classList.remove("rp-hidden");
    const meta = el.querySelector("#rp-launcher-meta");
    const btnSpan = el.querySelector("#rp-check-cart-btn span");
    if (autoPopup) {
      if (meta) meta.textContent = `Checking other stores…`;
      if (btnSpan) btnSpan.textContent = "Searching…";
    } else {
      el.querySelector("#rp-composer")?.classList.add("rp-is-hidden");
      el.querySelector("#rp-footer")?.classList.add("rp-is-hidden");
      const sourcePill = el.querySelector("#rp-source-pill");
      if (sourcePill) { sourcePill.textContent = "Deal Radar"; sourcePill.className = "rp-source-pill rp-source-live"; }
      el.querySelector("#rp-body").innerHTML = `<div class="rp-main rp-deal-shell rp-anim-in">
        <div class="rp-deal-load-head">
          <div class="rp-deal-load-title">${escapeHtml(cleanQ)}</div>
          <div class="rp-deal-load-meta">
            <span>${escapeHtml(prod.merchant)} · ${formatInrPaise(prod.price_paise)}</span>
            <span class="rp-radar-pill"><span class="rp-radar-dot" aria-hidden="true"></span>Scanning</span>
          </div>
        </div>
        <div class="rp-deals-list">${renderDealSkeletons(2)}</div>
      </div>`;
    }

    chrome.runtime.sendMessage(
      {
        type: "FIND_CHEAPER_DEALS",
        query: cleanQ,
        current_merchant: prod.merchant,
        current_price_paise: prod.price_paise,
      },
      (resp) => {
        if (lastSig !== mySig) return;
        if (chrome.runtime.lastError || !resp?.ok) {
          const errMsg = chrome.runtime.lastError?.message || resp?.error || "Could not reach backend.";
          console.warn("[RukPay Deal Radar]", errMsg);
          if (autoPopup) {
            if (meta) meta.textContent = "Deal check failed";
            if (btnSpan) btnSpan.textContent = "Retry";
            return;
          }
          const body = el.querySelector("#rp-body");
          body.innerHTML = `<div class="rp-main">
            <div class="rp-err-title">Price lookup unavailable</div>
            <div class="rp-err-msg">${escapeHtml(resp?.error || "Could not reach backend.")}</div>
            <button type="button" id="rp-deal-retry" class="rp-btn rp-btn-ghost" style="margin-top:10px;width:100%;">Retry search</button>
          </div>`;
          body.querySelector("#rp-deal-retry")?.addEventListener("click", () => runProductDealSearch(prod, { autoPopup: false }));
          return;
        }
        const data = resp.data || {};
        dealCache.set(mySig, data);
        const saving = Number(data.cheapest_saving_paise) || 0;
        const deals = data.deals || [];
        if (autoPopup && saving <= 0 && !isExpanded) {
          if (meta) meta.textContent = deals.length ? `${deals.length} checked · Best here` : `${prod.merchant} · ${formatInrPaise(prod.price_paise)}`;
          if (btnSpan) btnSpan.textContent = deals.length ? "See matches" : "Find cheaper";
          return;
        }
        if (saving > 0) {
          const top = deals[0];
          if (meta) meta.textContent = `${top.store} ${formatInrPaise(top.price_paise)} (−${formatInrPaise(saving)})`;
          if (btnSpan) btnSpan.textContent = "View deal";
        }
        setExpanded(true);
        renderDealsIntoBody(data);
      },
    );
  }

  function populateOverlayCompare(box, data, cart, currentPaise) {
    if (!box || !data?.merchant || !chrome.runtime?.sendMessage) return;
    const localNames = Array.isArray(cart?.localItemNames) ? cart.localItemNames : [];
    const items = localNames.length
      ? localNames.map((name) => ({ name }))
      : (cart?.items || data?.items || []);
    const firstItem = items[0]?.name || "";
    chrome.runtime.sendMessage(
      {
        type: "GET_COMPARE_FOR_TAB",
        merchant: data.merchant,
        firstItem,
        items: items.map((it) => ({ name: it?.name || "" })).filter((it) => it.name).slice(0, 8),
        currentPaise,
      },
      (resp) => {
        if (chrome.runtime.lastError || !resp?.ok) return;
        const match = (resp.matches || [])[0] || null;
        const links = resp.deepLinks || [];
        if (!match && links.length === 0 && !firstItem) return;

        let html = "";
        if (match && match.cheaper) {
          const scope = match.itemMatched ? "Same item · " : "";
          html += `<div class="rp-compare-win"><span class="rp-compare-text">${scope}${escapeHtml(match.merchant)} is <strong>${formatInrPaise(match.diffPaise)}</strong> cheaper (${formatInrPaise(match.total_paise)})</span><button type="button" class="rp-compare-switch" data-switch-tab="${match.tabId}">Switch</button></div>`;
        } else if (match) {
          const scope = match.itemMatched ? "Same item · " : "";
          const extra = Math.abs(match.diffPaise);
          html += `<div class="rp-compare-note"><span class="rp-compare-text">${scope}${escapeHtml(match.merchant)} ${formatInrPaise(match.total_paise)}${extra ? ` (+${formatInrPaise(extra)})` : ""}</span><button type="button" class="rp-compare-switch" data-switch-tab="${match.tabId}">View</button></div>`;
        }
        if (firstItem && firstItem.length >= 3) {
          html += `<button type="button" id="rp-find-deals-btn" class="rp-find-deals-btn">Find cheaper listing for this item →</button><div id="rp-inline-deals" class="rp-deals-list" style="display:none;"></div>`;
        }
        if (links.length > 0) {
          html += `<div class="rp-compare-links"><span class="rp-compare-lbl">Check:</span>${links
            .map((l) => `<a class="rp-compare-link" href="${escapeHtml(l.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(l.name)} ↗</a>`)
            .join("")}</div>`;
        }
        box.innerHTML = html;
        box.style.display = "flex";
        box.querySelectorAll("[data-switch-tab]").forEach((btn) => {
          btn.addEventListener("click", () => {
            const tabId = Number(btn.dataset.switchTab);
            if (Number.isFinite(tabId)) chrome.runtime.sendMessage({ type: "SWITCH_TO_TAB", tabId });
          });
        });
        const findBtn = box.querySelector("#rp-find-deals-btn");
        const dealsOut = box.querySelector("#rp-inline-deals");
        const runInlineCartSearch = () => {
          const cleanQ = cleanDealQuery(firstItem) || firstItem;
          const ck = `cart:${data.merchant}:${cleanQ}:${currentPaise}`;
          if (dealCache.has(ck)) {
            const cached = dealCache.get(ck);
            dealsOut.style.display = "flex";
            dealsOut.innerHTML = renderDealsMarkup(cached.deals || [], currentPaise);
            wireStoreLogoFallbacks(dealsOut);
            if (findBtn) findBtn.textContent = cached.cheapest_saving_paise > 0 ? `Cheaper found — save ${formatInrPaise(cached.cheapest_saving_paise)}` : "Refresh deals";
            return;
          }
          if (findBtn) { findBtn.disabled = true; findBtn.textContent = "Searching other stores…"; }
          dealsOut.style.display = "flex";
          dealsOut.innerHTML = renderDealSkeletons(1);
          chrome.runtime.sendMessage(
            {
              type: "FIND_CHEAPER_DEALS",
              query: cleanQ,
              current_merchant: data.merchant,
              current_price_paise: currentPaise,
            },
            (dr) => {
              if (findBtn) findBtn.disabled = false;
              if (chrome.runtime.lastError || !dr?.ok) {
                if (findBtn) findBtn.textContent = "Retry cheaper search";
                dealsOut.innerHTML = `<div class="rp-deal-empty">${escapeHtml(dr?.error || "Could not search deals right now.")}</div>`;
                return;
              }
              const dd = dr.data || {};
              dealCache.set(ck, dd);
              if (findBtn) {
                findBtn.textContent = dd.cheapest_saving_paise > 0
                  ? `Cheaper found — save ${formatInrPaise(dd.cheapest_saving_paise)}`
                  : "Refresh deals";
              }
              dealsOut.innerHTML = renderDealsMarkup(dd.deals || [], currentPaise);
              wireStoreLogoFallbacks(dealsOut);
              if (dd.deals?.length) {
                // Hide noisy generic search chips once real direct product cards are visible
                box.querySelector(".rp-compare-links")?.remove();
              }
            },
          );
        };
        findBtn?.addEventListener("click", runInlineCartSearch);
        if (firstItem && firstItem.length >= 3) {
          const autoKey = `cart:${data.merchant}:${cleanDealQuery(firstItem)}:${currentPaise}`;
          if (!autoDealChecked.has(autoKey)) {
            autoDealChecked.add(autoKey);
            runInlineCartSearch();
          }
        }
      },
    );
  }

  function renderResult(data, cart) {
    const el = ensureOverlay();
    el.classList.remove("rp-hidden");
    const body = el.querySelector("#rp-body");
    const composer = el.querySelector("#rp-composer");
    const footer = el.querySelector("#rp-footer");
    activeCart = cart;
    updateHeaderPill();

    const bd = data.breakdown || {};
    const a = data.analysis || {};
    const risk = Number.isFinite(a.risk_score) ? a.risk_score : "—";
    const level = String(a.risk_level || "UNRATED").toUpperCase();
    const beforePaise = bd.total_before_paise ?? cart.total_paise;
    const remainingPaise = bd.remaining_charges_paise ?? 0;
    const discountsPaise = bd.discounts_paise ?? 0;
    const itemsPaise = bd.items_subtotal_paise ?? cart.subtotal_paise;
    const badgeClass = level === "UNRATED" ? "" : level === "CRITICAL" || level === "HIGH" ? "rp-risk-high" : level === "MEDIUM" ? "rp-risk-med" : "rp-risk-low";
    const levelLabel = level.charAt(0) + level.slice(1).toLowerCase();
    const rawTags = [...new Set((a.tactics_detected || data.dark_patterns || []).map(humanizeTag).filter(Boolean))];
    const tacticsHtml = rawTags.slice(0, 4).map((t) => `<span class="rp-tag">${escapeHtml(t)}</span>`).join("");

    const grossPaise = Math.max(1, itemsPaise + Math.max(0, remainingPaise));
    const basePct = Math.max(0, Math.min(100, Math.round((itemsPaise / grossPaise) * 100)));
    const extraPct = remainingPaise > 0 ? Math.max(5, 100 - basePct) : 0;
    const chipParts = [`<span class="rp-meta-chip">Items ${formatInrPaise(itemsPaise)}</span>`];
    if (remainingPaise > 0) chipParts.push(`<span class="rp-meta-chip">Fees ${formatInrPaise(remainingPaise)}</span>`);
    if (discountsPaise > 0) chipParts.push(`<span class="rp-meta-chip is-ok">−${formatInrPaise(discountsPaise)}</span>`);
    const quoteText = String(a.voice_script || a.smart_move || "").trim();
    const durationLabel = lastAuditDurationMs > 0 ? `${(lastAuditDurationMs / 1000).toFixed(1)}s` : "Done";

    body.innerHTML = `
      <div class="rp-main rp-anim-in">
        ${lastAuditSteps.length ? `
          <div class="rp-trace-summary">
            <button type="button" id="rp-trace-toggle" class="rp-trace-toggle" aria-expanded="${traceExpanded ? "true" : "false"}">
              ${ICONS.check}<span>${escapeHtml(durationLabel)} · Steps</span>${ICONS.chev}
            </button>
            <div id="rp-trace-details" class="rp-trace-details ${traceExpanded ? "" : "rp-is-hidden"}">${renderTraceStepsHtml(lastAuditSteps)}</div>
          </div>` : ""}
        <div class="rp-score-row">
          <div class="rp-total-col">
            <div class="rp-total-label">${escapeHtml(data.merchant)}</div>
            <div class="rp-total-val-row"><span class="rp-total-val">${formatInrPaise(beforePaise)}</span></div>
            <div class="rp-meta-chips">${chipParts.join("")}</div>
          </div>
          <div class="rp-risk-badge ${badgeClass}"><span class="rp-risk-num">${risk}</span><span class="rp-risk-lvl">${escapeHtml(levelLabel)}</span></div>
        </div>
        <div class="rp-cost-bar" aria-hidden="true"><span class="rp-cost-base" style="width:${basePct}%"></span>${extraPct > 0 ? `<span class="rp-cost-extra" style="width:${extraPct}%"></span>` : ""}</div>
        <div class="rp-headline">${escapeHtml(a.headline || "Review ready")}</div>
        ${quoteText ? `<p class="rp-voice-quote">${escapeHtml(quoteText)}</p>` : ""}
        ${tacticsHtml ? `<div class="rp-tags">${tacticsHtml}</div>` : ""}
        <div id="rp-compare" class="rp-compare" style="display:none;"></div>
        <div id="rp-confirm-box" class="rp-translated" style="display:none;"></div>
        <div class="rp-actions rp-actions-2">
          <button type="button" id="rp-freeze-btn" class="rp-btn rp-btn-warn">${ICONS.clock}<span>Pause 2h</span></button>
          <button type="button" id="rp-talk-btn" class="rp-btn ${voiceModeActive ? "rp-btn-live-on" : "rp-btn-primary"}">${ICONS.mic}<span>${voiceModeActive ? "Voice on" : "Talk live"}</span></button>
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
      ${data.audio?.audio_base64 ? `<button type="button" id="rp-play-btn" class="rp-play">${ICONS.volume}<span>Play alert</span></button>` : `<span class="rp-footer-note">No audio attached</span>`}
      <button type="button" id="rp-translate-btn" class="rp-play rp-translate-btn">${ICONS.translate}<span>Translate</span></button>
    `;
    updateFooterAudioButton();
    updateTalkButtonLabel();
    renderChatSection(false);
    populateOverlayCompare(body.querySelector("#rp-compare"), data, cart, beforePaise);

    body.querySelector("#rp-trace-toggle")?.addEventListener("click", () => {
      traceExpanded = !traceExpanded;
      body.querySelector("#rp-trace-toggle").setAttribute("aria-expanded", traceExpanded ? "true" : "false");
      body.querySelector("#rp-trace-details").classList.toggle("rp-is-hidden", !traceExpanded);
    });

    const statusEl = body.querySelector("#rp-status");
    const confirmBox = body.querySelector("#rp-confirm-box");
    const freezeBtn = body.querySelector("#rp-freeze-btn");
    freezeBtn.addEventListener("click", () => {
      confirmBox.innerHTML = `<div class="rp-translated-meta">Voluntary 2-hour pause (not counted as savings)</div><div style="margin-bottom:8px;">Sets a local reminder for ${escapeHtml(data.merchant)} (${formatInrPaise(beforePaise)}). RukPay does not block the merchant.</div><div style="display:flex;gap:6px;"><button type="button" id="rp-pause-yes" class="rp-btn rp-btn-warn" style="flex:1;height:30px;">Start 2h pause</button><button type="button" id="rp-pause-no" class="rp-btn rp-btn-ghost" style="flex:1;height:30px;">Cancel</button></div>`;
      confirmBox.style.display = "block";
      confirmBox.querySelector("#rp-pause-no").addEventListener("click", () => { confirmBox.style.display = "none"; });
      confirmBox.querySelector("#rp-pause-yes").addEventListener("click", () => {
        confirmBox.style.display = "none";
        chrome.runtime.sendMessage({ type: "RECORD_SAVING", kind: "freeze", cartId: cart.cartId, amountPaise: beforePaise, merchant: data.merchant, source: "live_merchant", note: `Voluntary 2h pause (${formatInrPaise(beforePaise)})` }, (resp) => {
          if (chrome.runtime.lastError || !resp?.ok) { statusEl.textContent = "Could not save pause — try reloading this tab."; return; }
          statusEl.textContent = resp.meta?.reason === "already_paused" ? "This cart already has an active 2-hour pause." : "Voluntary 2-hour pause started.";
          freezeBtn.disabled = true;
          freezeBtn.querySelector("span").textContent = "Paused 2h";
        });
      });
    });

    body.querySelector("#rp-talk-btn")?.addEventListener("click", () => {
      if (voiceModeActive) overlayEl?.querySelector("#rp-voice-bar")?.scrollIntoView({ block: "nearest", behavior: reducedMotion ? "auto" : "smooth" });
      else startLiveVoice();
    });

    const trBtn = footer.querySelector("#rp-translate-btn");
    const trBox = body.querySelector("#rp-translated");
    trBtn?.addEventListener("click", () => {
      const src = data.summary_text || `${data.merchant} total is ${formatInrPaise(beforePaise)}.`;
      trBtn.disabled = true;
      trBtn.querySelector("span").textContent = "Translating…";
      chrome.runtime.sendMessage({ type: "TRANSLATE_TEXT", text: src, sourceLanguageCode: "en-IN", targetLanguageCode: data.language_code || currentLanguage }, (resp) => {
        trBtn.disabled = false;
        trBtn.querySelector("span").textContent = "Translate";
        if (chrome.runtime.lastError || !resp?.ok || !resp.data?.translated_text) {
          trBox.innerHTML = `<div class="rp-translated-meta">Translation unavailable</div><div>${escapeHtml(resp?.error || "Could not reach backend.")}</div>`;
        } else {
          const fb = resp.data.fallback_used ? " · fallback model" : "";
          trBox.innerHTML = `<div class="rp-translated-meta">${escapeHtml(resp.data.model || "sarvam-translate")}${fb} · ${escapeHtml(resp.data.target_language_code || "")}</div><div>${escapeHtml(resp.data.translated_text)}</div>`;
        }
        trBox.style.display = "block";
      });
    });

    const playBtn = footer.querySelector("#rp-play-btn");
    if (playBtn && data.audio?.audio_base64) {
      playBtn.addEventListener("click", () => {
        if (alertPlaying) return stopAudioPlayback();
        playBase64Audio(data.audio.audio_base64, data.audio.mime_type, { isAlert: true });
      });
    }
  }

  function renderError(msg) {
    const el = ensureOverlay();
    el.classList.remove("rp-hidden");
    el.querySelector("#rp-composer")?.classList.add("rp-is-hidden");
    el.querySelector("#rp-footer")?.classList.add("rp-is-hidden");
    el.querySelector("#rp-body").innerHTML = `<div class="rp-main"><div class="rp-err-title">AI audit unavailable</div><div class="rp-err-msg">${escapeHtml(msg)}</div><div class="rp-muted" style="margin-top:8px;">Check your backend URL &amp; Sarvam key in Side Panel Settings.</div><button type="button" id="rp-retry-btn" class="rp-btn rp-btn-ghost" style="margin-top:12px;width:100%;">Retry Scan</button></div>`;
    el.querySelector("#rp-retry-btn").addEventListener("click", () => runAudit(true));
  }

  function runAudit(force = false) {
    const cart = readLiveCart();
    if (!cart) {
      stopLiveVoice({ clearNote: true });
      stopAudioPlayback();
      activeCart = null;
      const prod = readLiveProduct();
      if (prod && !isExpanded) {
        const cleanQ = cleanDealQuery(prod.name) || prod.name;
        const pSig = `prod:${prod.merchant}:${cleanQ}:${prod.price_paise}`;
        if (dismissedForSig === pSig) {
          overlayEl?.classList.add("rp-hidden");
          return;
        }
        const el = ensureOverlay();
        el.classList.remove("rp-hidden");
        const meta = el.querySelector("#rp-launcher-meta");
        if (meta) meta.textContent = `${prod.merchant} · ${formatInrPaise(prod.price_paise)}`;
        const btnSpan = el.querySelector("#rp-check-cart-btn span");
        if (btnSpan) btnSpan.textContent = "Find cheaper";
        if (!autoDealChecked.has(pSig)) {
          autoDealChecked.add(pSig);
          runProductDealSearch(prod, { autoPopup: true });
        }
        return;
      }
      if (!prod) {
        lastSig = "";
        overlayEl?.classList.add("rp-hidden");
      }
      return;
    }
    if (overlayEl) {
      const btnSpan = overlayEl.querySelector("#rp-check-cart-btn span");
      if (btnSpan) btnSpan.textContent = "Check cart";
    }

    const sig = buildSig(cart);
    if (!force && sig === lastSig) return;
    const cartChanged = activeCart && activeCart.cartId !== cart.cartId;
    if (cartChanged) {
      stopLiveVoice({ clearNote: true });
      stopAudioPlayback();
      chatHistory = [];
      chatOpen = false;
      lastAuditSteps = [];
      traceExpanded = false;
    }
    activeCart = cart;
    lastSig = sig;
    if (!force && dismissedForSig === sig) return;

    const el = ensureOverlay();
    el.classList.remove("rp-hidden");
    const meta = el.querySelector("#rp-launcher-meta");
    if (meta) meta.textContent = `${cart.merchant} · ${formatInrPaise(cart.total_paise)}`;

    if (!force) {
      if (isExpanded) {
        el.querySelector("#rp-composer")?.classList.add("rp-is-hidden");
        el.querySelector("#rp-footer")?.classList.add("rp-is-hidden");
        el.querySelector("#rp-body").innerHTML = `<div class="rp-main"><div class="rp-headline" style="margin-top:0;">${escapeHtml(cart.merchant)} cart updated (${formatInrPaise(cart.total_paise)})</div><p class="rp-err-msg" style="margin:6px 0 12px;">Click Check cart to audit fees and talk live with RukPay.</p><button type="button" id="rp-rescan-btn" class="rp-btn rp-btn-primary" style="width:100%;">${ICONS.scan}<span>Check cart</span></button></div>`;
        el.querySelector("#rp-rescan-btn").onclick = () => runAudit(true);
      }
      return;
    }

    setExpanded(true);
    const mySeq = ++scanSeq;
    const feeCount = cart.fees.length;
    const chargeWord = feeCount === 1 ? "charge" : "charges";
    const startedAt = performance.now();
    renderAnalyzing(cart, [
      { title: "Bill read", detail: formatInrPaise(cart.total_paise), status: "done" },
      { title: "Auditing fees", detail: "", status: "active" },
      { title: "Voice alert", detail: "", status: "pending" }
    ]);

    chrome.runtime.sendMessage({
      type: "INTERCEPT_CHECKOUT",
      payload: {
        source: "merchant_dom",
        merchant: cart.merchant,
        cartId: cart.cartId,
        items: [],
        subtotal_paise: cart.subtotal_paise,
        total_paise: cart.total_paise,
        fees: cart.fees,
        hour_local: cart.hour_local,
        language_code: cart.language_code
      }
    }, (resp) => {
      if (mySeq !== scanSeq) return;
      if (chrome.runtime.lastError) return renderError("Extension reloaded. Refresh this tab to reconnect.");
      if (!resp?.ok) return renderError(resp?.error || "Failed to reach backend.");
      const data = resp.data || {};
      lastAuditDurationMs = Math.max(0, Math.round(performance.now() - startedAt));
      const a = data.analysis || {};
      const audioOk = Boolean(data.audio?.audio_base64);
      lastAuditSteps = [
        { title: "Bill read", detail: formatInrPaise(cart.total_paise), status: "done" },
        { title: "Fees audited", detail: Number.isFinite(a.risk_score) ? `Risk ${a.risk_score}` : "Done", status: "done" },
        { title: audioOk ? "Voice ready" : "Voice skipped", detail: audioOk ? (data.audio.speaker || currentLanguage) : "", status: audioOk ? "done" : "warn" }
      ];
      renderResult(data, cart);
    });
  }

  function queueDetect() {
    clearTimeout(detectTimer);
    detectTimer = setTimeout(() => runAudit(false), 650);
  }

  const observer = new MutationObserver((mutations) => {
    const relevant = mutations.some((m) => {
      const t = m.target instanceof Element ? m.target : m.target?.parentElement;
      return t && !t.closest?.("#rukpay-agent-host");
    });
    if (relevant) queueDetect();
  });
  observer.observe(document.documentElement, { childList: true, subtree: true });
  document.addEventListener("change", (e) => {
    if (e.target && !e.target.closest?.("#rukpay-agent-host")) queueDetect();
  }, true);
  window.addEventListener("popstate", queueDetect);
  window.navigation?.addEventListener("navigatesuccess", queueDetect);
  window.addEventListener("beforeunload", () => stopLiveVoice({ clearNote: true }));

  if (chrome.runtime?.onMessage) {
    chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
      if (msg?.type === "RUKPAY_TRIGGER_AGENT") {
        dismissedForSig = "";
        lastSig = "";
        const cart = readLiveCart();
        if (cart) {
          setExpanded(true);
          runAudit(true);
          sendResponse({ ok: true, launched: true });
        } else {
          const prod = readLiveProduct();
          if (prod) {
            setExpanded(true);
            runProductDealSearch(prod);
            sendResponse({ ok: true, launched: true, mode: "deal_radar" });
          } else {
            sendResponse({ ok: false, reason: "no_cart" });
          }
        }
      }
    });
  }

  queueDetect();
})();
