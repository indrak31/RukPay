const Ledger = globalThis.RukPayLedger;

const brandLogoEl = document.getElementById("brand-logo");
const stores = ["Swiggy", "Zomato", "Amazon", "Flipkart", "Zepto", "Myntra", "Blinkit"];

function storeIcon(name) {
  if (!stores.includes(name)) return "";
  return `<img class="store-icon" src="stores/${name.toLowerCase()}.png" alt="${name}" title="${name}">`;
}
const connBadge = document.getElementById("conn-badge");
const connLabel = document.getElementById("conn-label");
const backendDetailEl = document.getElementById("backend-detail");

const tabShieldBtn = document.getElementById("tab-shield");
const tabActivityBtn = document.getElementById("tab-activity");
const activityCountEl = document.getElementById("activity-count");
const settingsToggleBtn = document.getElementById("settings-toggle");
const settingsCloseBtn = document.getElementById("settings-close");

const viewShield = document.getElementById("view-shield");
const viewActivity = document.getElementById("view-activity");
const viewSettings = document.getElementById("view-settings");
const voiceDock = document.getElementById("voice-dock");

const junkSavedEl = document.getElementById("junk-saved");
const frozenSavedEl = document.getElementById("frozen-saved");
const interceptCountEl = document.getElementById("intercept-count");
const estimateMetaEl = document.getElementById("estimate-meta");
const activeCartEl = document.getElementById("active-cart");
const replayRowEl = document.getElementById("replay-row");
const translateBtn = document.getElementById("translate-btn");
const translateLabelEl = document.getElementById("translate-label");
const pauseCartBtn = document.getElementById("pause-cart-btn");
const translatedBoxEl = document.getElementById("translated-box");
const rebuttalEl = document.getElementById("rebuttal-result");

const radarEl = document.getElementById("radar-stats");
const frozenListEl = document.getElementById("frozen-list");
const resetBtn = document.getElementById("reset-btn");

const langSelect = document.getElementById("lang-select");
const langSelectSettings = document.getElementById("lang-select-settings");
const apiBaseInput = document.getElementById("api-base");
const apiTestBtn = document.getElementById("api-test-btn");
const themeLightBtn = document.getElementById("theme-light-btn");
const themeDarkBtn = document.getElementById("theme-dark-btn");
const snowCanvas = document.getElementById("snow-canvas");
const snowOnBtn = document.getElementById("snow-on-btn");
const snowOffBtn = document.getElementById("snow-off-btn");

const micBtn = document.getElementById("mic-btn");
const micVisual = document.getElementById("mic-visual");
const micLabel = document.getElementById("mic-label");
const micTimerEl = document.getElementById("mic-timer");
const dockHintEl = document.getElementById("dock-hint");
const typedDefenseInput = document.getElementById("typed-defense");
const typedSendBtn = document.getElementById("typed-send-btn");

// Limited-edition holiday snowfall (active Dec 15 – Jan 2)
const HOLIDAY_START = new Date("2026-12-15T00:00:00").getTime();
const HOLIDAY_END = new Date("2027-01-03T00:00:00").getTime();
const inHolidayWindow = (() => {
  const now = Date.now();
  return now >= HOLIDAY_START && now < HOLIDAY_END;
})();
const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
let snowPref = true;
let snowRaf = null;
let snowFlakes = [];

function isSnowActive() {
  return inHolidayWindow && snowPref;
}

function resizeSnowCanvas() {
  if (!snowCanvas) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  snowCanvas.width = Math.max(1, Math.floor(window.innerWidth * dpr));
  snowCanvas.height = Math.max(1, Math.floor(window.innerHeight * dpr));
  const ctx = snowCanvas.getContext("2d");
  if (ctx) ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

function initFlakes(count = 28) {
  const w = window.innerWidth || 380;
  const h = window.innerHeight || 680;
  snowFlakes = Array.from({ length: count }, () => ({
    x: Math.random() * w,
    y: Math.random() * h,
    r: 1.4 + Math.random() * 2.4,
    vy: 0.35 + Math.random() * 0.7,
    vx: -0.25 + Math.random() * 0.5,
    phase: Math.random() * Math.PI * 2,
    sway: 0.25 + Math.random() * 0.4,
    alpha: 0.4 + Math.random() * 0.4,
    soft: Math.random() < 0.35
  }));
}

function drawSnowFrame(ts = 0) {
  if (!snowCanvas || !isSnowActive()) {
    snowRaf = null;
    return;
  }
  const ctx = snowCanvas.getContext("2d");
  if (!ctx) return;
  const w = window.innerWidth || 380;
  const h = window.innerHeight || 680;
  const isDark = document.documentElement.getAttribute("data-theme") === "dark";
  ctx.clearRect(0, 0, w, h);
  const baseRgb = isDark ? "255, 255, 255" : "126, 162, 200";
  const t = ts * 0.001;
  for (const f of snowFlakes) {
    if (!reducedMotion) {
      f.y += f.vy;
      f.x += f.vx + Math.sin(t * 0.9 + f.phase) * f.sway;
      if (f.y > h + 8) { f.y = -8; f.x = Math.random() * w; }
      if (f.x < -10) f.x = w + 8;
      if (f.x > w + 10) f.x = -8;
    }
    ctx.beginPath();
    ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(${baseRgb}, ${isDark ? f.alpha * 0.72 : f.alpha * (f.soft ? 0.34 : 0.56)})`;
    ctx.fill();
  }
  if (!reducedMotion) snowRaf = requestAnimationFrame(drawSnowFrame);
}

function syncSnow() {
  const active = isSnowActive();
  document.documentElement.classList.toggle("is-holiday", active);
  snowOnBtn?.classList.toggle("is-active", snowPref);
  snowOffBtn?.classList.toggle("is-active", !snowPref);
  if (snowRaf) { cancelAnimationFrame(snowRaf); snowRaf = null; }
  if (!snowCanvas) return;
  if (active) {
    resizeSnowCanvas();
    if (snowFlakes.length === 0) initFlakes(28);
    drawSnowFrame(0);
  } else {
    const ctx = snowCanvas.getContext("2d");
    if (ctx) ctx.clearRect(0, 0, window.innerWidth || 380, window.innerHeight || 680);
  }
}

window.addEventListener("resize", () => { if (isSnowActive()) resizeSnowCanvas(); });

const MIC_SVG = `
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
    <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
    <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
    <line x1="12" x2="12" y1="19" y2="22" />
  </svg>
`;
const EQ_HTML = `<span class="eq-bars"><i></i><i></i><i></i></span>`;
const SPINNER_SVG = `
  <svg class="spin-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round">
    <path d="M21 12a9 9 0 1 1-6.219-8.56" />
  </svg>
`;
const ALLOW_SVG = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5" /></svg>`;
const PAUSE_SVG = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>`;
const RETRY_SVG = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 8v4m0 4h.01" /></svg>`;

let currentState = null;
let currentView = "shield";
let lastPrimaryTab = "shield";
let mediaRecorder = null;
let activeStream = null;
let recordedChunks = [];
let isRecording = false;
let timerInterval = null;
let autoStopTimer = null;
let recordStartTs = 0;
let resetArmed = false;
let resetTimeout = null;
let countdownTimer = null;

function formatPaise(paise) {
  const abs = Math.max(0, Math.round(Number(paise) || 0));
  const r = Math.floor(abs / 100);
  const p = abs % 100;
  return p === 0 ? `₹${r.toLocaleString("en-IN")}` : `₹${r.toLocaleString("en-IN")}.${String(p).padStart(2, "0")}`;
}

function escapeHtml(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

function getLogoPath(size, theme) {
  return `icons/icon${size}-${theme === "dark" ? "dark" : "light"}.png`;
}

function getMascotPath(theme) {
  return `icons/mascot-${theme === "dark" ? "dark" : "light"}.png`;
}

function applyTheme(theme) {
  const mode = theme === "dark" ? "dark" : "light";
  document.documentElement.setAttribute("data-theme", mode);
  if (brandLogoEl) brandLogoEl.src = getLogoPath(48, mode);
  const idleImg = document.getElementById("idle-mascot");
  if (idleImg) idleImg.src = getMascotPath(mode);
  themeLightBtn?.classList.toggle("is-active", mode === "light");
  themeDarkBtn?.classList.toggle("is-active", mode === "dark");
}

function switchView(view) {
  currentView = view;
  const isSettings = view === "settings";
  if (!isSettings) lastPrimaryTab = view;
  viewShield.classList.toggle("hidden", view !== "shield");
  viewActivity.classList.toggle("hidden", view !== "activity");
  viewSettings.classList.toggle("hidden", view !== "settings");
  voiceDock.classList.toggle("hidden", view !== "shield");
  tabShieldBtn.classList.toggle("is-active", view === "shield");
  tabShieldBtn.setAttribute("aria-selected", String(view === "shield"));
  tabActivityBtn.classList.toggle("is-active", view === "activity");
  tabActivityBtn.setAttribute("aria-selected", String(view === "activity"));
  settingsToggleBtn.setAttribute("aria-expanded", String(isSettings));
}

function buildIdleHtml(theme) {
  return `
    <div class="idle">
      <div class="idle-mascot-wrap">
        <img id="idle-mascot" class="idle-mascot" src="${getMascotPath(theme)}" alt="" aria-hidden="true" />
        <svg class="holiday-cap" viewBox="0 0 64 44" aria-hidden="true">
          <path d="M16 30 C19 9, 41 6, 52 24 Z" fill="#c23817" />
          <path d="M21 15 C14 14, 9 18, 8 24" fill="none" stroke="#c23817" stroke-width="9" stroke-linecap="round" />
          <circle cx="8" cy="25" r="5" fill="#f8fafc" stroke="#d4d9e1" stroke-width="1.4" />
          <ellipse cx="34" cy="29" rx="19" ry="5.2" transform="rotate(-9 34 29)" fill="#f8fafc" stroke="#d4d9e1" stroke-width="1.4" />
        </svg>
      </div>
      <h2 class="idle-title">Ready to check your cart?</h2>
      <p class="idle-desc">
        Open a supported checkout or try the demo at <code>localhost:8000</code> to review fees before you pay.
      </p>
      <p class="idle-stores">
        ${stores.map(storeIcon).join("")}
      </p>
    </div>
  `;
}

function formatRemaining(unlockAt) {
  const diffMs = Math.max(0, Number(unlockAt || 0) - Date.now());
  if (diffMs === 0) return "Expired";
  const mins = Math.ceil(diffMs / 60000);
  if (mins >= 60) {
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return `${h}h ${m}m left`;
  }
  const secs = Math.ceil(diffMs / 1000);
  return mins > 1 ? `${mins}m left` : `${secs}s left`;
}

function cleanupMicStream() {
  clearTimeout(autoStopTimer);
  autoStopTimer = null;
  clearInterval(timerInterval);
  timerInterval = null;
  if (activeStream) {
    activeStream.getTracks().forEach((t) => t.stop());
    activeStream = null;
  }
  isRecording = false;
  mediaRecorder = null;
}

window.addEventListener("pagehide", cleanupMicStream);
window.addEventListener("beforeunload", cleanupMicStream);

function playBase64Audio(base64, mimeType = "audio/wav") {
  if (!base64) return;
  const audio = new Audio(`data:${mimeType};base64,${base64}`);
  audio.play().catch(() => {});
}

function isCartFresh(intercept) {
  if (!intercept || !intercept.merchant) return false;
  const ageMs = Date.now() - Number(intercept.capturedAt || 0);
  // Treat carts older than 30 minutes as stale
  return ageMs <= 30 * 60 * 1000;
}

function setDefenseEnabled(enabled, hintText) {
  micBtn.disabled = !enabled;
  typedDefenseInput.disabled = !enabled;
  typedSendBtn.disabled = !enabled;
  dockHintEl.textContent = hintText;
  if (!enabled) {
    micLabel.textContent = "Scan a cart first";
  } else if (!isRecording) {
    micLabel.textContent = "Hold or tap to speak";
  }
}

async function checkBackendHealth(apiBase) {
  const cleaned = (apiBase || "http://localhost:8000").replace(/\/+$/, "");
  try {
    const resp = await fetch(`${cleaned}/health`);
    const data = await resp.json();
    if (resp.ok && data.ready) {
      connLabel.textContent = "Ready";
      connBadge.className = "status-inline status-ok";
      backendDetailEl.textContent = data.fallback_key_configured
        ? "Connected · Primary + backup key ready"
        : "Connected · Sarvam API key ready";
    } else if (resp.ok) {
      connLabel.textContent = "No key";
      connBadge.className = "status-inline status-warn";
      backendDetailEl.textContent = "Server up, but SARVAM_API_KEY is missing";
    } else {
      connLabel.textContent = "Error";
      connBadge.className = "status-inline status-warn";
      backendDetailEl.textContent = `Server returned HTTP ${resp.status}`;
    }
  } catch {
    connLabel.textContent = "Offline";
    connBadge.className = "status-inline status-warn";
    backendDetailEl.textContent = "Start backend with: python backend/main.py";
  }
}

function renderFrozenList(vault) {
  const activePauses = Array.isArray(vault?.activePauses) ? vault.activePauses : [];
  if (activePauses.length > 0) {
    frozenListEl.innerHTML = activePauses
      .map(
        (item) => `
        <div class="frozen-item">
          <div>
            <div class="frozen-merchant">${escapeHtml(item.merchant || "Checkout")} · <span style="font-weight:500;font-size:11px;color:var(--ink-3);">${escapeHtml(item.source === "simulator" ? "Demo" : "Live")}</span></div>
            <div class="frozen-time">${escapeHtml(formatRemaining(item.unlockAt))}</div>
          </div>
          <div style="display:flex;align-items:center;gap:8px;">
            <span class="frozen-amt">${formatPaise(item.amountPaise)}</span>
            <button type="button" class="danger-link resume-pause-btn" data-cart-id="${escapeHtml(item.cartId)}">Resume</button>
          </div>
        </div>`
      )
      .join("");
    frozenListEl.querySelectorAll(".resume-pause-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const cartId = btn.dataset.cartId;
        chrome.runtime.sendMessage({ type: "RECORD_SAVING", kind: "resume", cartId }, () => refresh());
      });
    });
  } else {
    frozenListEl.innerHTML = `<p class="muted-line">No active pauses right now.</p>`;
  }
}

function renderState(state, summary, totals) {
  currentState = state;
  const theme = state.theme === "dark" ? "dark" : "light";
  snowPref = state.holidaySnow !== false;
  applyTheme(theme);
  syncSnow();

  const lang = state.languageCode || "hi-IN";
  const apiBase = state.apiBase || "http://localhost:8000";
  langSelect.value = lang;
  langSelectSettings.value = lang;
  apiBaseInput.value = apiBase;

  const t = totals || Ledger.getActiveTotals(state.savingsVault, Date.now());
  junkSavedEl.textContent = formatPaise(t.verifiedSavedPaise);
  junkSavedEl.classList.toggle("has-savings", t.verifiedSavedPaise > 0);
  frozenSavedEl.textContent = formatPaise(t.activePausedPaise);
  interceptCountEl.textContent = String(t.interceptCount);

  if (t.estimatedUnverifiedPaise > 0) {
    estimateMetaEl.textContent = `Unverified estimate: ${formatPaise(t.estimatedUnverifiedPaise)} (not counted above)`;
    estimateMetaEl.classList.remove("hidden");
  } else {
    estimateMetaEl.classList.add("hidden");
  }

  const activityTotal = Number(summary?.checkouts_this_week || 0) || t.activePauseCount;
  activityCountEl.textContent = String(activityTotal);
  activityCountEl.classList.toggle("hidden", activityTotal === 0);

  // Active intercept view — NO fabricated Swiggy / ₹644 / ₹179 fallbacks!
  const last = state.lastIntercept;
  const fresh = isCartFresh(last);
  if (last && fresh) {
    const bd = last.breakdown || {};
    const a = last.analysis || {};
    const beforePaise = bd.total_before_paise ?? Ledger.rupeesToPaise(last.total || 0);
    const removablePaise = bd.removable_paise ?? 0;
    const remainingPaise = bd.remaining_charges_paise ?? 0;
    const afterPaise = bd.total_after_paise ?? beforePaise;
    const itemsPaise = bd.items_subtotal_paise ?? Ledger.rupeesToPaise(last.subtotal || 0);
    const risk = Number(a.risk_score ?? 0);
    const level = String(a.risk_level || "LOW").toUpperCase();
    const riskClass =
      level === "CRITICAL" || level === "HIGH" ? "risk-tag risk-high" : level === "MEDIUM" ? "risk-tag risk-med" : "risk-tag risk-low";

    const denom = Math.max(1, beforePaise);
    const basePct = Math.round((itemsPaise / denom) * 100);
    const extraPct = Math.max(beforePaise > itemsPaise ? 5 : 0, 100 - basePct);
    const isPaused = (state.savingsVault?.activePauses || []).some((p) => p.cartId === last.cartId && p.unlockAt > Date.now());

    activeCartEl.classList.add("is-active");
    activeCartEl.innerHTML = `
      <div class="receipt-head">
        <span class="receipt-merchant">${storeIcon(last.merchant)}${escapeHtml(last.merchant)} ${last.source === "simulator" ? `<span style="font-size:11px;font-weight:500;color:var(--ink-3);">· Demo</span>` : ""}</span>
        <span class="${riskClass}">${risk}/100 · ${escapeHtml(level)}</span>
      </div>
      <div class="receipt-total-row">
        <span class="receipt-total">${formatPaise(beforePaise)}</span>
        ${removablePaise > 0 ? `<span class="receipt-extra">−${formatPaise(removablePaise)} optional</span>` : ""}
      </div>
      <div class="ratio-bar" aria-hidden="true">
        <span class="ratio-base" style="width:${basePct}%"></span>
        ${beforePaise > itemsPaise ? `<span class="ratio-extra" style="width:${extraPct}%"></span>` : ""}
      </div>
      <div class="ratio-legend">
        <span>Items ${formatPaise(itemsPaise)}</span>
        <span>Other ${formatPaise(remainingPaise)}</span>
      </div>
      ${removablePaise > 0 ? `
        <div class="metric-rows" style="margin-top:8px;">
          <div class="metric-row"><span>Original total</span><strong>${formatPaise(beforePaise)}</strong></div>
          <div class="metric-row accent"><span>Pre-selected add-ons</span><strong>−${formatPaise(removablePaise)}</strong></div>
          <div class="metric-row"><span>Revised total</span><strong>${formatPaise(afterPaise)}</strong></div>
        </div>` : ""}
      <p class="receipt-quote">“${escapeHtml(a.voice_script || a.headline || "Checkout scanned.")}”</p>
    `;
    replayRowEl.classList.remove("hidden");
    pauseCartBtn.disabled = isPaused;
    pauseCartBtn.textContent = isPaused ? "Pause active (2h)" : "Start 2h pause";
    translatedBoxEl.classList.add("hidden");
    setDefenseEnabled(true, `Active cart: ${last.merchant} (${formatPaise(beforePaise)})`);
  } else {
    activeCartEl.classList.remove("is-active");
    activeCartEl.innerHTML = buildIdleHtml(theme);
    replayRowEl.classList.add("hidden");
    translatedBoxEl.classList.add("hidden");
    setDefenseEnabled(false, last ? "Last scan is stale — re-scan checkout" : "Scan a cart to enable");
  }

  // Activity — weekly summary
  if (summary && summary.checkouts_this_week > 0) {
    const entries = Object.entries(summary.merchant_counts || {}).sort((a, b) => b[1] - a[1]).slice(0, 4);
    const maxCount = Math.max(1, ...entries.map(([, c]) => c));
    const barsHtml = entries
      .map(
        ([m, c]) => `
        <div class="m-bar-row">
          <span>${storeIcon(m)}${escapeHtml(m)}</span>
          <div class="m-bar-track"><div class="m-bar-fill" style="width:${Math.round((c / maxCount) * 100)}%"></div></div>
          <span class="m-bar-count">${c}</span>
        </div>`
      )
      .join("");
    radarEl.className = "";
    radarEl.innerHTML = `
      <div class="metric-rows">
        <div class="metric-row"><span>Checkouts scanned</span><strong>${summary.checkouts_this_week}</strong></div>
        <div class="metric-row"><span>Late-night (10 PM–3 AM)</span><strong>${summary.late_night_checkouts}</strong></div>
        <div class="metric-row"><span>Verified saved</span><strong>${formatPaise(t.verifiedSavedPaise)}</strong></div>
      </div>
      ${barsHtml ? `<div class="merchant-bars">${barsHtml}</div>` : ""}
    `;
  } else {
    radarEl.className = "radar-empty";
    radarEl.textContent = "No checkouts scanned yet. History stays in local Chrome storage.";
  }

  renderFrozenList(state.savingsVault);
  checkBackendHealth(apiBase);

  clearInterval(countdownTimer);
  if ((state.savingsVault?.activePauses || []).length > 0) {
    countdownTimer = setInterval(() => {
      const pruned = Ledger.migrateLedger(currentState?.savingsVault, Date.now());
      renderFrozenList(pruned);
      const nextTotals = Ledger.getActiveTotals(pruned, Date.now());
      frozenSavedEl.textContent = formatPaise(nextTotals.activePausedPaise);
    }, 15000);
  }
}

function refresh() {
  if (typeof chrome === "undefined" || !chrome.runtime?.sendMessage) return;
  chrome.runtime.sendMessage({ type: "GET_STATE" }, (resp) => {
    if (chrome.runtime.lastError) return;
    if (resp?.ok) renderState(resp.state, resp.summary, resp.totals);
  });
}

function setLanguage(lang) {
  langSelect.value = lang;
  langSelectSettings.value = lang;
  if (typeof chrome !== "undefined" && chrome.runtime?.sendMessage) {
    chrome.runtime.sendMessage({ type: "SET_PREFS", languageCode: lang }, refresh);
  }
}

function setTheme(mode) {
  applyTheme(mode);
  if (typeof chrome !== "undefined" && chrome.runtime?.sendMessage) {
    chrome.runtime.sendMessage({ type: "SET_PREFS", theme: mode });
  }
}

function setMicIdle() {
  const canUse = isCartFresh(currentState?.lastIntercept);
  micBtn.disabled = !canUse;
  micBtn.classList.remove("recording");
  micVisual.innerHTML = MIC_SVG;
  micLabel.textContent = canUse ? "Hold or tap to speak" : "Scan a cart first";
  micTimerEl.classList.add("hidden");
  clearInterval(timerInterval);
  timerInterval = null;
}

function startMicTimer() {
  recordStartTs = Date.now();
  micTimerEl.textContent = "0:00";
  micTimerEl.classList.remove("hidden");
  timerInterval = setInterval(() => {
    const elapsed = Math.min(10, Math.floor((Date.now() - recordStartTs) / 1000));
    micTimerEl.textContent = `0:${String(elapsed).padStart(2, "0")}`;
  }, 250);
}

function renderDefenseOutcome(data, lastCart) {
  if (data.status === "NO_SPEECH" || data.decision === "RETRY") {
    rebuttalEl.className = "verdict";
    rebuttalEl.innerHTML = `
      <div class="verdict-title">${RETRY_SVG}<span>No clear speech — try again</span></div>
      <p class="verdict-body">${escapeHtml(data.message || "Speak closer to the mic or type your reason above.")}</p>
    `;
    rebuttalEl.classList.remove("hidden");
    return;
  }

  const v = data.verdict;
  if (!v || (v.decision !== "ALLOW" && v.decision !== "FREEZE")) {
    rebuttalEl.className = "verdict freeze";
    rebuttalEl.innerHTML = `
      <div class="verdict-title">${RETRY_SVG}<span>AI response unavailable</span></div>
      <p class="verdict-body">Could not get a valid decision right now. Please retry.</p>
    `;
    rebuttalEl.classList.remove("hidden");
    return;
  }

  const isAllow = v.decision === "ALLOW";
  rebuttalEl.className = `verdict ${isAllow ? "allow" : "freeze"}`;
  rebuttalEl.innerHTML = `
    <div class="verdict-title">
      ${isAllow ? ALLOW_SVG : PAUSE_SVG}
      <span>${isAllow ? "ALLOW" : "SUGGESTED PAUSE"} · ${escapeHtml(v.verdict_title || "")}</span>
    </div>
    <p class="verdict-heard">“${escapeHtml(data.transcript || "")}”</p>
    <p class="verdict-body">${escapeHtml(v.voice_reply || v.reason || "")}</p>
    ${!isAllow && lastCart ? `<button type="button" id="verdict-pause-btn" class="flat-btn" style="margin-top:8px;">Confirm 2h voluntary pause</button>` : ""}
  `;
  rebuttalEl.classList.remove("hidden");
  rebuttalEl.querySelector("#verdict-pause-btn")?.addEventListener("click", () => startPauseForActiveCart());
  if (data.audio?.audio_base64) playBase64Audio(data.audio.audio_base64, data.audio.mime_type);
}

async function submitAudioBlob(blob) {
  const last = currentState?.lastIntercept;
  if (!isCartFresh(last)) {
    setMicIdle();
    return;
  }
  micBtn.disabled = true;
  micBtn.classList.remove("recording");
  micVisual.innerHTML = SPINNER_SVG;
  micLabel.textContent = "Judging…";
  micTimerEl.classList.add("hidden");
  clearInterval(timerInterval);
  timerInterval = null;

  const apiBase = (currentState?.apiBase || "http://localhost:8000").replace(/\/+$/, "");
  const fd = new FormData();
  fd.append("audio", blob, "defense.webm");
  fd.append("merchant", String(last.merchant));
  fd.append("total", String(last.total ?? 0));
  fd.append("junk_total", String(last.junk_total ?? 0));
  fd.append("language_code", langSelect.value || "hi-IN");

  try {
    const resp = await fetch(`${apiBase}/api/rebuttal`, { method: "POST", body: fd });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) throw new Error(data.detail || `HTTP ${resp.status}`);
    renderDefenseOutcome(data, last);
  } catch (err) {
    rebuttalEl.className = "verdict freeze";
    rebuttalEl.innerHTML = `
      <div class="verdict-title">${RETRY_SVG}<span>Defense unavailable</span></div>
      <p class="verdict-body">${escapeHtml(err.message)}</p>
    `;
    rebuttalEl.classList.remove("hidden");
  } finally {
    setMicIdle();
  }
}

async function submitTypedDefense() {
  const last = currentState?.lastIntercept;
  const text = typedDefenseInput.value.trim();
  if (!isCartFresh(last) || text.length < 2) return;
  typedSendBtn.disabled = true;
  typedSendBtn.textContent = "…";

  const apiBase = (currentState?.apiBase || "http://localhost:8000").replace(/\/+$/, "");
  try {
    const resp = await fetch(`${apiBase}/api/rebuttal/text`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        explanation: text,
        merchant: last.merchant,
        items: last.breakdown?.items || [],
        fees: (last.breakdown?.rows || []).map((r) => ({
          label: r.label,
          amount_paise: r.amount_paise,
          category: r.category,
          selection_state: r.selection_state,
          selected: r.active,
          removable: r.removable
        })),
        subtotal: last.subtotal,
        total: last.total,
        language_code: langSelect.value || "hi-IN",
        include_audio: true
      })
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) throw new Error(data.detail || `HTTP ${resp.status}`);
    renderDefenseOutcome(data, last);
    typedDefenseInput.value = "";
  } catch (err) {
    rebuttalEl.className = "verdict freeze";
    rebuttalEl.innerHTML = `
      <div class="verdict-title">${RETRY_SVG}<span>Defense unavailable</span></div>
      <p class="verdict-body">${escapeHtml(err.message)}</p>
    `;
    rebuttalEl.classList.remove("hidden");
  } finally {
    typedSendBtn.disabled = !isCartFresh(currentState?.lastIntercept);
    typedSendBtn.textContent = "Check";
  }
}

async function toggleRecording() {
  if (!isCartFresh(currentState?.lastIntercept)) return;
  if (isRecording && mediaRecorder) {
    clearTimeout(autoStopTimer);
    mediaRecorder.stop();
    isRecording = false;
    return;
  }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    activeStream = stream;
    recordedChunks = [];
    mediaRecorder = new MediaRecorder(stream);
    mediaRecorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) recordedChunks.push(e.data);
    };
    mediaRecorder.onstop = () => {
      const blob = new Blob(recordedChunks, { type: "audio/webm" });
      cleanupMicStream();
      if (blob.size > 0) submitAudioBlob(blob);
      else setMicIdle();
    };
    mediaRecorder.onerror = () => {
      cleanupMicStream();
      setMicIdle();
    };
    mediaRecorder.start();
    isRecording = true;
    micBtn.classList.add("recording");
    micVisual.innerHTML = EQ_HTML;
    micLabel.textContent = "Listening — tap to stop";
    startMicTimer();
    autoStopTimer = setTimeout(() => {
      if (isRecording && mediaRecorder && mediaRecorder.state === "recording") {
        mediaRecorder.stop();
        isRecording = false;
      }
    }, 10000);
  } catch (err) {
    cleanupMicStream();
    const isPermIssue =
      err?.name === "NotAllowedError" ||
      err?.name === "PermissionDeniedError" ||
      /permission|dismissed|denied/i.test(String(err?.message || ""));
    rebuttalEl.className = "verdict freeze";
    if (isPermIssue) {
      rebuttalEl.innerHTML = `
        <div class="verdict-title">${RETRY_SVG}<span>Microphone permission needed</span></div>
        <p class="verdict-body">Chrome side panels can’t show the mic prompt directly. Allow it once in a tab, or use the typed box below.</p>
        <button id="enable-mic-btn" type="button" class="text-action" style="margin-top:8px;">Enable microphone →</button>
      `;
      rebuttalEl.querySelector("#enable-mic-btn")?.addEventListener("click", () => {
        const url = chrome.runtime.getURL("mic-permission.html");
        if (chrome.tabs?.create) {
          chrome.tabs.create({ url });
        } else {
          window.open(url, "_blank", "noopener");
        }
      });
    } else {
      rebuttalEl.innerHTML = `
        <div class="verdict-title">${RETRY_SVG}<span>Mic unavailable</span></div>
        <p class="verdict-body">Check your microphone or use the typed box below. (${escapeHtml(err?.message || err)})</p>
      `;
    }
    rebuttalEl.classList.remove("hidden");
    setMicIdle();
  }
}

function startPauseForActiveCart() {
  const last = currentState?.lastIntercept;
  if (!isCartFresh(last)) return;
  const bd = last.breakdown || {};
  const amountPaise = bd.total_before_paise ?? Ledger.rupeesToPaise(last.total || 0);
  chrome.runtime.sendMessage({
    type: "RECORD_SAVING",
    kind: "freeze",
    cartId: last.cartId,
    amountPaise,
    merchant: last.merchant,
    source: last.source || "live_merchant",
    note: `Voluntary 2h pause (${formatPaise(amountPaise)})`
  }, (resp) => {
    if (chrome.runtime.lastError || !resp?.ok) return;
    refresh();
  });
}

// Event bindings
tabShieldBtn.addEventListener("click", () => switchView("shield"));
tabActivityBtn.addEventListener("click", () => switchView("activity"));
settingsToggleBtn.addEventListener("click", () => switchView(currentView === "settings" ? lastPrimaryTab : "settings"));
settingsCloseBtn.addEventListener("click", () => switchView(lastPrimaryTab));
themeLightBtn.addEventListener("click", () => setTheme("light"));
themeDarkBtn.addEventListener("click", () => setTheme("dark"));

function setSnow(enabled) {
  snowPref = Boolean(enabled);
  syncSnow();
  if (typeof chrome !== "undefined" && chrome.runtime?.sendMessage) {
    chrome.runtime.sendMessage({ type: "SET_PREFS", holidaySnow: snowPref });
  }
}
snowOnBtn?.addEventListener("click", () => setSnow(true));
snowOffBtn?.addEventListener("click", () => setSnow(false));

langSelect.addEventListener("change", () => setLanguage(langSelect.value));
langSelectSettings.addEventListener("change", () => setLanguage(langSelectSettings.value));

apiBaseInput.addEventListener("change", () => {
  const cleaned = apiBaseInput.value.trim() || "http://localhost:8000";
  if (typeof chrome !== "undefined" && chrome.runtime?.sendMessage) {
    chrome.runtime.sendMessage({ type: "SET_PREFS", apiBase: cleaned }, refresh);
  } else {
    checkBackendHealth(cleaned);
  }
});

apiTestBtn.addEventListener("click", () => {
  backendDetailEl.textContent = "Testing…";
  checkBackendHealth(apiBaseInput.value.trim() || "http://localhost:8000");
});

pauseCartBtn?.addEventListener("click", startPauseForActiveCart);

translateBtn?.addEventListener("click", () => {
  const last = currentState?.lastIntercept;
  if (!isCartFresh(last)) return;
  const sourceText = last.summary_text || `${last.merchant} total is ${formatPaise(last.breakdown?.total_before_paise || Ledger.rupeesToPaise(last.total || 0))}.`;
  const targetLang = langSelect.value || "hi-IN";
  translateBtn.disabled = true;
  translateLabelEl.textContent = "Translating…";
  translatedBoxEl.classList.add("hidden");

  chrome.runtime.sendMessage(
    {
      type: "TRANSLATE_TEXT",
      text: sourceText,
      sourceLanguageCode: "en-IN",
      targetLanguageCode: targetLang
    },
    (resp) => {
      translateBtn.disabled = false;
      translateLabelEl.textContent = "Translate breakdown";
      if (chrome.runtime.lastError) {
        translatedBoxEl.innerHTML = `<div class="translated-meta">Extension reloaded</div><div>Reload the side panel and try again.</div>`;
      } else if (!resp?.ok || !resp.data?.translated_text) {
        translatedBoxEl.innerHTML = `<div class="translated-meta">Translation unavailable</div><div>${escapeHtml(resp?.error || "Could not reach backend.")}</div>`;
      } else {
        const fb = resp.data.fallback_used ? " · fallback model" : "";
        const warn = resp.data.amounts_verified === false
          ? `<div style="margin-top:4px;color:var(--warn);font-size:11px;">Double-check digits above: some numbers changed in translation.</div>`
          : "";
        translatedBoxEl.innerHTML = `<div class="translated-meta">${escapeHtml(resp.data.model || "sarvam-translate")}${fb} · ${escapeHtml(targetLang)}</div><div>${escapeHtml(resp.data.translated_text)}</div>${warn}`;
      }
      translatedBoxEl.classList.remove("hidden");
    }
  );
});

resetBtn.addEventListener("click", () => {
  if (!resetArmed) {
    resetArmed = true;
    resetBtn.textContent = "Tap again to confirm reset";
    resetTimeout = setTimeout(() => {
      resetArmed = false;
      resetBtn.textContent = "Reset all local data";
    }, 3000);
    return;
  }
  clearTimeout(resetTimeout);
  resetArmed = false;
  resetBtn.textContent = "Reset all local data";
  if (typeof chrome !== "undefined" && chrome.runtime?.sendMessage) {
    chrome.runtime.sendMessage({ type: "CLEAR_VAULT" }, refresh);
  }
});

micBtn.addEventListener("click", toggleRecording);
typedSendBtn.addEventListener("click", submitTypedDefense);
typedDefenseInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") submitTypedDefense();
});

if (typeof chrome !== "undefined" && chrome.storage?.onChanged) {
  chrome.storage.onChanged.addListener((changes) => {
    if (changes.micGrantedAt) {
      rebuttalEl.className = "verdict allow";
      rebuttalEl.innerHTML = `
        <div class="verdict-title">${ALLOW_SVG}<span>Microphone enabled</span></div>
        <p class="verdict-body">Tap “Hold or tap to speak” below to defend your cart by voice.</p>
      `;
      rebuttalEl.classList.remove("hidden");
    }
    refresh();
  });
}
activeCartEl.innerHTML = buildIdleHtml("light");
syncSnow();
refresh();

// Launch Splash Screen — plays rukpay-splash.mp4 then fades out smoothly
(function initSplash() {
  const splash = document.getElementById("splash-screen");
  const video = document.getElementById("splash-video");
  const skipBtn = document.getElementById("splash-skip");
  if (!splash) return;
  if (reducedMotion || !video) { splash.remove(); return; }
  let dismissed = false;
  let holdTimer = null;
  let safetyTimer = null;
  function dismiss(immediate = false) {
    if (dismissed) return;
    dismissed = true;
    clearTimeout(holdTimer);
    clearTimeout(safetyTimer);
    document.removeEventListener("keydown", onKey);
    if (immediate) { splash.remove(); return; }
    splash.classList.add("is-fading");
    setTimeout(() => splash.remove(), 600);
  }
  function onKey(e) {
    if (e.key === "Escape" || e.key === "Enter" || e.key === " ") dismiss();
  }
  video.addEventListener("ended", () => { holdTimer = setTimeout(() => dismiss(), 200); });
  video.addEventListener("error", () => dismiss(true));
  splash.addEventListener("click", () => dismiss());
  skipBtn?.addEventListener("click", (e) => { e.stopPropagation(); dismiss(); });
  document.addEventListener("keydown", onKey);
  safetyTimer = setTimeout(() => dismiss(), 4500);
  video.play().catch(() => dismiss(true));
})();
