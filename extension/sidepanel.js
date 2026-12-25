const brandLogoEl = document.getElementById("brand-logo");
const idleMascotEl = document.getElementById("idle-mascot");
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
const activeCartEl = document.getElementById("active-cart");
const replayRowEl = document.getElementById("replay-row");
const replayBtn = document.getElementById("replay-alert-btn");
const translateBtn = document.getElementById("translate-btn");
const translateLabelEl = document.getElementById("translate-label");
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

function initFlakes(count = 32) {
  const w = window.innerWidth || 380;
  const h = window.innerHeight || 680;
  snowFlakes = Array.from({ length: count }, () => ({
    x: Math.random() * w,
    y: Math.random() * h,
    r: 1.4 + Math.random() * 2.6,
    vy: 0.35 + Math.random() * 0.75,
    vx: -0.25 + Math.random() * 0.5,
    phase: Math.random() * Math.PI * 2,
    sway: 0.25 + Math.random() * 0.45,
    alpha: 0.45 + Math.random() * 0.45,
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
      if (f.y > h + 8) {
        f.y = -8;
        f.x = Math.random() * w;
      }
      if (f.x < -10) f.x = w + 8;
      if (f.x > w + 10) f.x = -8;
    }

    ctx.beginPath();
    ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(${baseRgb}, ${isDark ? f.alpha * 0.72 : f.alpha * (f.soft ? 0.34 : 0.56)})`;
    ctx.fill();
  }

  if (!reducedMotion) {
    snowRaf = requestAnimationFrame(drawSnowFrame);
  }
}

function syncSnow() {
  const active = isSnowActive();
  document.documentElement.classList.toggle("is-holiday", active);
  snowOnBtn?.classList.toggle("is-active", snowPref);
  snowOffBtn?.classList.toggle("is-active", !snowPref);

  if (snowRaf) {
    cancelAnimationFrame(snowRaf);
    snowRaf = null;
  }
  if (!snowCanvas) return;
  if (active) {
    resizeSnowCanvas();
    if (snowFlakes.length === 0) initFlakes(32);
    drawSnowFrame(0);
  } else {
    const ctx = snowCanvas.getContext("2d");
    if (ctx) ctx.clearRect(0, 0, window.innerWidth || 380, window.innerHeight || 680);
  }
}

window.addEventListener("resize", () => {
  if (isSnowActive()) resizeSnowCanvas();
});

const micBtn = document.getElementById("mic-btn");
const micVisual = document.getElementById("mic-visual");
const micLabel = document.getElementById("mic-label");
const micTimerEl = document.getElementById("mic-timer");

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
const ALLOW_SVG = `
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M20 6 9 17l-5-5" />
  </svg>
`;
const FREEZE_SVG = `
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <circle cx="12" cy="12" r="9" />
    <path d="m9 9 6 6M15 9l-6 6" />
  </svg>
`;

let currentState = null;
let currentView = "shield";
let lastPrimaryTab = "shield";
let mediaRecorder = null;
let recordedChunks = [];
let isRecording = false;
let timerInterval = null;
let recordStartTs = 0;
let resetArmed = false;
let resetTimeout = null;

function formatInr(val) {
  return `₹${Math.max(0, Math.round(Number(val) || 0)).toLocaleString("en-IN")}`;
}

function escapeHtml(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[c]));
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
  const idleImg = document.getElementById("idle-mascot") || idleMascotEl;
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
      <h2 class="idle-title">Ready on checkout</h2>
      <p class="idle-desc">
        Open a cart and I’ll catch hidden fees, pre-ticked add-ons, and late-night traps before you pay.
      </p>
      <p class="idle-stores">
        Swiggy · Zomato · Amazon · Flipkart · Blinkit · Zepto · Myntra
      </p>
    </div>
  `;
}

function formatRemaining(unlockAt) {
  const diffMs = Math.max(0, Number(unlockAt || 0) - Date.now());
  if (diffMs === 0) return "Ready to review";
  const mins = Math.ceil(diffMs / 60000);
  if (mins >= 60) {
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return `${h}h ${m}m left`;
  }
  return `${mins}m left`;
}

function playBase64Audio(base64, mimeType = "audio/wav") {
  if (!base64) return;
  const audio = new Audio(`data:${mimeType};base64,${base64}`);
  audio.play().catch(() => {});
}

async function checkBackendHealth(apiBase) {
  const cleaned = (apiBase || "http://localhost:8000").replace(/\/+$/, "");
  try {
    const resp = await fetch(`${cleaned}/health`);
    const data = await resp.json();
    if (resp.ok && data.sarvam_key_configured) {
      connLabel.textContent = "Live";
      connBadge.className = "status-inline status-ok";
      backendDetailEl.textContent = data.fallback_key_configured
        ? "Connected · Primary + backup key ready"
        : "Connected · Sarvam API key ready";
    } else if (resp.ok) {
      connLabel.textContent = "No key";
      connBadge.className = "status-inline status-warn";
      backendDetailEl.textContent = "Server reachable, but SARVAM_API_KEY is missing";
    } else {
      connLabel.textContent = "Error";
      connBadge.className = "status-inline status-warn";
      backendDetailEl.textContent = `Server returned HTTP ${resp.status}`;
    }
  } catch {
    connLabel.textContent = "Offline";
    connBadge.className = "status-inline status-warn";
    backendDetailEl.textContent = "Start backend with: python main.py";
  }
}

function renderState(state, summary) {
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

  const v = state.savingsVault || {};
  const junkSaved = Math.round(v.junkSavedInr || 0);
  const frozenInr = Math.round(v.impulseFrozenInr || 0);
  const intercepts = Number(v.interceptCount || 0);

  junkSavedEl.textContent = formatInr(junkSaved);
  junkSavedEl.classList.toggle("has-savings", junkSaved > 0);
  frozenSavedEl.textContent = formatInr(frozenInr);
  interceptCountEl.textContent = String(intercepts);

  const frozenCarts = Array.isArray(v.frozenCarts) ? v.frozenCarts : [];
  const activityTotal = Number(summary?.checkouts_this_week || 0) || frozenCarts.length;
  activityCountEl.textContent = String(activityTotal);
  activityCountEl.classList.toggle("hidden", activityTotal === 0);

  // Active intercept view
  const last = state.lastIntercept;
  if (last) {
    activeCartEl.classList.add("is-active");
    const a = last.analysis || {};
    const risk = Number(a.risk_score ?? 0);
    const level = String(a.risk_level || "LOW").toUpperCase();
    const riskClass =
      level === "CRITICAL" || level === "HIGH"
        ? "risk-tag risk-high"
        : level === "MEDIUM"
        ? "risk-tag risk-med"
        : "risk-tag risk-low";

    const total = Math.max(0, Math.round(Number(last.total || 0)));
    const junk = Math.max(0, Math.round(Number(last.junk_total || 0)));
    const base = Math.max(0, Math.round(Number(last.subtotal || total - junk)));
    const denom = Math.max(1, total, base + junk);
    const basePct = Math.round((base / denom) * 100);
    const extraPct = Math.max(junk > 0 ? 5 : 0, 100 - basePct);

    activeCartEl.innerHTML = `
      <div class="receipt-head">
        <span class="receipt-merchant">${escapeHtml(last.merchant || "Checkout")}</span>
        <span class="${riskClass}">${risk}/100 · ${escapeHtml(level)}</span>
      </div>
      <div class="receipt-total-row">
        <span class="receipt-total">${formatInr(total)}</span>
        ${junk > 0 ? `<span class="receipt-extra">+${formatInr(junk)} extra</span>` : ""}
      </div>
      <div class="ratio-bar" aria-hidden="true">
        <span class="ratio-base" style="width:${basePct}%"></span>
        ${junk > 0 ? `<span class="ratio-extra" style="width:${extraPct}%"></span>` : ""}
      </div>
      <div class="ratio-legend">
        <span>Items ${formatInr(base)}</span>
        <span>Fees &amp; add-ons ${formatInr(junk)}</span>
      </div>
      <p class="receipt-quote">“${escapeHtml(a.voice_script || a.headline || "Checkout scanned.")}”</p>
    `;
    replayRowEl.classList.remove("hidden");
    replayBtn.classList.toggle("hidden", !last.audio?.audio_base64);
    translatedBoxEl.classList.add("hidden");
  } else {
    activeCartEl.classList.remove("is-active");
    activeCartEl.innerHTML = buildIdleHtml(theme);
    replayRowEl.classList.add("hidden");
    translatedBoxEl.classList.add("hidden");
  }

  // Activity — Danger Radar
  if (summary && summary.checkouts_this_week > 0) {
    const entries = Object.entries(summary.merchant_counts || {})
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4);
    const maxCount = Math.max(1, ...entries.map(([, c]) => c));

    const barsHtml = entries
      .map(
        ([m, c]) => `
        <div class="m-bar-row">
          <span>${escapeHtml(m)}</span>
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
        <div class="metric-row accent"><span>Extra fees exposed</span><strong>${formatInr(summary.total_junk_exposed_inr)}</strong></div>
      </div>
      ${barsHtml ? `<div class="merchant-bars">${barsHtml}</div>` : ""}
    `;
  } else {
    radarEl.className = "radar-empty";
    radarEl.textContent = "No checkouts logged yet. Data stays local on this device — zero uploads.";
  }

  // Activity — Frozen carts
  if (frozenCarts.length > 0) {
    frozenListEl.innerHTML = frozenCarts
      .slice(0, 8)
      .map(
        (item) => `
        <div class="frozen-item">
          <div>
            <div class="frozen-merchant">${escapeHtml(item.merchant || "Checkout")}</div>
            <div class="frozen-time">${escapeHtml(formatRemaining(item.unlockAt))}</div>
          </div>
          <span class="frozen-amt">${formatInr(item.amount)}</span>
        </div>`
      )
      .join("");
  } else {
    frozenListEl.innerHTML = `<p class="muted-line">No frozen carts right now.</p>`;
  }

  checkBackendHealth(apiBase);
}

function refresh() {
  if (typeof chrome === "undefined" || !chrome.runtime?.sendMessage) return;
  chrome.runtime.sendMessage({ type: "GET_STATE" }, (resp) => {
    if (chrome.runtime.lastError) return;
    if (resp?.ok) renderState(resp.state, resp.summary);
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
  micBtn.disabled = false;
  micBtn.classList.remove("recording");
  micVisual.innerHTML = MIC_SVG;
  micLabel.textContent = "Hold or tap to speak";
  micTimerEl.classList.add("hidden");
  if (timerInterval) {
    clearInterval(timerInterval);
    timerInterval = null;
  }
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

async function submitAudioBlob(blob) {
  micBtn.disabled = true;
  micBtn.classList.remove("recording");
  micVisual.innerHTML = SPINNER_SVG;
  micLabel.textContent = "Judging…";
  micTimerEl.classList.add("hidden");
  if (timerInterval) {
    clearInterval(timerInterval);
    timerInterval = null;
  }

  const apiBase = (currentState?.apiBase || "http://localhost:8000").replace(/\/+$/, "");
  const last = currentState?.lastIntercept;
  const fd = new FormData();
  fd.append("audio", blob, "defense.webm");
  fd.append("merchant", last?.merchant || "Swiggy");
  fd.append("total", String(last?.total || 644));
  fd.append("junk_total", String(last?.junk_total || 179));
  fd.append("language_code", langSelect.value || "hi-IN");

  try {
    const resp = await fetch(`${apiBase}/api/rebuttal`, { method: "POST", body: fd });
    const data = await resp.json();
    if (!resp.ok) throw new Error(data.detail || `HTTP ${resp.status}`);

    const v = data.verdict || {};
    const isAllow = String(v.decision).toUpperCase() === "ALLOW";
    rebuttalEl.className = `verdict ${isAllow ? "allow" : "freeze"}`;
    rebuttalEl.innerHTML = `
      <div class="verdict-title">
        ${isAllow ? ALLOW_SVG : FREEZE_SVG}
        <span>${isAllow ? "Allowed" : "Frozen"} · ${escapeHtml(v.verdict_title || "")}</span>
      </div>
      <p class="verdict-heard">“${escapeHtml(data.transcript || "No speech detected")}”</p>
      <p class="verdict-body">${escapeHtml(v.voice_reply || v.reason || "")}</p>
    `;
    rebuttalEl.classList.remove("hidden");

    if (data.audio?.audio_base64) {
      playBase64Audio(data.audio.audio_base64, data.audio.mime_type);
    }
  } catch (err) {
    rebuttalEl.className = "verdict freeze";
    rebuttalEl.innerHTML = `
      <div class="verdict-title">${FREEZE_SVG}<span>Couldn’t judge defense</span></div>
      <p class="verdict-body">${escapeHtml(err.message)}</p>
    `;
    rebuttalEl.classList.remove("hidden");
  } finally {
    setMicIdle();
  }
}

async function toggleRecording() {
  if (isRecording && mediaRecorder) {
    mediaRecorder.stop();
    isRecording = false;
    return;
  }

  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    recordedChunks = [];
    mediaRecorder = new MediaRecorder(stream);

    mediaRecorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) recordedChunks.push(e.data);
    };
    mediaRecorder.onstop = () => {
      stream.getTracks().forEach((t) => t.stop());
      const blob = new Blob(recordedChunks, { type: "audio/webm" });
      submitAudioBlob(blob);
    };

    mediaRecorder.start();
    isRecording = true;
    micBtn.classList.add("recording");
    micVisual.innerHTML = EQ_HTML;
    micLabel.textContent = "Listening — tap to stop";
    startMicTimer();

    setTimeout(() => {
      if (isRecording && mediaRecorder && mediaRecorder.state === "recording") {
        mediaRecorder.stop();
        isRecording = false;
      }
    }, 10000);
  } catch (err) {
    rebuttalEl.className = "verdict freeze";
    rebuttalEl.innerHTML = `
      <div class="verdict-title">${FREEZE_SVG}<span>Microphone access needed</span></div>
      <p class="verdict-body">Allow mic permission for RukPay in Chrome, then try again. (${escapeHtml(err.message)})</p>
    `;
    rebuttalEl.classList.remove("hidden");
    setMicIdle();
  }
}

// Event bindings
tabShieldBtn.addEventListener("click", () => switchView("shield"));
tabActivityBtn.addEventListener("click", () => switchView("activity"));
settingsToggleBtn.addEventListener("click", () => {
  switchView(currentView === "settings" ? lastPrimaryTab : "settings");
});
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

replayBtn.addEventListener("click", () => {
  const a = currentState?.lastIntercept?.audio;
  if (a?.audio_base64) playBase64Audio(a.audio_base64, a.mime_type);
});

translateBtn?.addEventListener("click", () => {
  const last = currentState?.lastIntercept;
  if (!last) return;
  const feesSummary = (last.fees || [])
    .slice(0, 6)
    .map((f) => `${f.label}: Rs ${Math.round(Number(f.amount || 0))}`)
    .join(". ");
  const patternsSummary = (last.dark_patterns || last.analysis?.tactics_detected || []).slice(0, 4).join(", ");
  const sourceText = [
    `${last.merchant || "Checkout"} total is Rs ${Math.round(last.total || 0)}, including Rs ${Math.round(last.junk_total || 0)} in extra fees.`,
    feesSummary ? `Fees: ${feesSummary}.` : "",
    patternsSummary ? `Dark patterns: ${patternsSummary}.` : ""
  ]
    .filter(Boolean)
    .join(" ");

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
        translatedBoxEl.innerHTML = `<div class="translated-meta">Translation failed</div><div>${escapeHtml(resp?.error || "Could not reach backend.")}</div>`;
      } else {
        translatedBoxEl.innerHTML = `<div class="translated-meta">${escapeHtml(resp.data.model || "sarvam-translate")} · ${escapeHtml(targetLang)}</div><div>${escapeHtml(resp.data.translated_text)}</div>`;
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

if (typeof chrome !== "undefined" && chrome.storage?.onChanged) {
  chrome.storage.onChanged.addListener(() => refresh());
}
syncSnow();
refresh();

// Launch Splash Screen — plays rukpay-splash.mp4 then fades out smoothly
(function initSplash() {
  const splash = document.getElementById("splash-screen");
  const video = document.getElementById("splash-video");
  const skipBtn = document.getElementById("splash-skip");
  if (!splash) return;

  if (reducedMotion || !video) {
    splash.remove();
    return;
  }

  let dismissed = false;
  let holdTimer = null;
  let safetyTimer = null;

  function dismiss(immediate = false) {
    if (dismissed) return;
    dismissed = true;
    clearTimeout(holdTimer);
    clearTimeout(safetyTimer);
    document.removeEventListener("keydown", onKey);
    if (immediate) {
      splash.remove();
      return;
    }
    splash.classList.add("is-fading");
    setTimeout(() => splash.remove(), 600);
  }

  function onKey(e) {
    if (e.key === "Escape" || e.key === "Enter" || e.key === " ") dismiss();
  }

  video.addEventListener("ended", () => {
    holdTimer = setTimeout(() => dismiss(), 200);
  });
  video.addEventListener("error", () => dismiss(true));
  splash.addEventListener("click", () => dismiss());
  skipBtn?.addEventListener("click", (e) => {
    e.stopPropagation();
    dismiss();
  });
  document.addEventListener("keydown", onKey);

  safetyTimer = setTimeout(() => dismiss(), 4500);
  video.play().catch(() => dismiss(true));
})();
