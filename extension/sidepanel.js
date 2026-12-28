const Ledger = globalThis.RukPayLedger;
const StoreHelpers = globalThis.RukPayStorage;
const FeeClassifier = globalThis.RukPayFeeClassifier;
const CartDiff = globalThis.RukPayCartDiff;
const BudgetEngine = globalThis.RukPayBudget;
const ApiClient = globalThis.RukPayApi;

const brandLogoEl = document.getElementById("brand-logo");
const stores = ["Swiggy", "Zomato", "Amazon", "Flipkart", "Zepto", "Myntra", "Blinkit"];
const shops = StoreHelpers?.STORE_URLS || {
  Swiggy: "www.swiggy.com",
  Zomato: "www.zomato.com",
  Amazon: "www.amazon.in",
  Flipkart: "www.flipkart.com",
  Zepto: "www.zepto.com",
  Myntra: "www.myntra.com",
  Blinkit: "blinkit.com",
};

function storeIcon(name) {
  if (!stores.includes(name)) return "";
  return `<img class="store-icon" src="stores/${name.toLowerCase()}.png" alt="" title="${name}">`;
}

// Header & status drawer
const connBadge = document.getElementById("conn-badge");
const connLabel = document.getElementById("conn-label");
const statusDrawer = document.getElementById("status-drawer");
const stSiteEl = document.getElementById("st-site");
const stCartEl = document.getElementById("st-cart");
const stBackendEl = document.getElementById("st-backend");
const stAiEl = document.getElementById("st-ai");
const stMicEl = document.getElementById("st-mic");
const backendDetailEl = document.getElementById("backend-detail");

// Tabs & views
const tabShieldBtn = document.getElementById("tab-shield");
const tabPlanBtn = document.getElementById("tab-plan");
const tabVoiceBtn = document.getElementById("tab-voice");
const tabInsightsBtn = document.getElementById("tab-insights");
const activityCountEl = document.getElementById("activity-count");
const settingsToggleBtn = document.getElementById("settings-toggle");
const settingsCloseBtn = document.getElementById("settings-close");

const viewShield = document.getElementById("view-shield");
const viewPlan = document.getElementById("view-plan");
const viewVoice = document.getElementById("view-voice");
const viewInsights = document.getElementById("view-insights");
const viewSettings = document.getElementById("view-settings");
const insightsSubSummary = document.getElementById("insights-sub-summary");
const insightsSubActivity = document.getElementById("insights-sub-activity");
const insightsPaneSummary = document.getElementById("insights-pane-summary");
const insightsPaneActivity = document.getElementById("insights-pane-activity");
const voiceDock = document.getElementById("voice-dock");
const shieldFooter = document.getElementById("shield-footer");

// Shield elements
const junkSavedEl = document.getElementById("junk-saved");
const frozenSavedEl = document.getElementById("frozen-saved");
const interceptCountEl = document.getElementById("intercept-count");
const estimateMetaEl = document.getElementById("estimate-meta");
const activeCartEl = document.getElementById("active-cart");
const replayRowEl = document.getElementById("replay-row");
const compareBoxEl = document.getElementById("compare-box");
const translateBtn = document.getElementById("translate-btn");
const translateLabelEl = document.getElementById("translate-label");
const pauseDurationSelect = document.getElementById("pause-duration-select");
const pauseCartBtn = document.getElementById("pause-cart-btn");
const translatedBoxEl = document.getElementById("translated-box");
const rebuttalEl = document.getElementById("rebuttal-result");

// Audio controls
const audioBarEl = document.getElementById("audio-bar");
const audioPlayBtn = document.getElementById("audio-play-btn");
const audioStopBtn = document.getElementById("audio-stop-btn");
const audioMuteBtn = document.getElementById("audio-mute-btn");
const audioStatusEl = document.getElementById("audio-status");

// Activity & Insights
const radarEl = document.getElementById("radar-stats");
const frozenListEl = document.getElementById("frozen-list");
const insightsContentEl = document.getElementById("insights-content");
const resetBtn = document.getElementById("reset-btn");

// Settings
const langSelect = document.getElementById("lang-select");
const langSelectSettings = document.getElementById("lang-select-settings");
const apiBaseInput = document.getElementById("api-base");
const apiTestBtn = document.getElementById("api-test-btn");
const themeLightBtn = document.getElementById("theme-light-btn");
const themeDarkBtn = document.getElementById("theme-dark-btn");
const snowCanvas = document.getElementById("snow-canvas");
const snowOnBtn = document.getElementById("snow-on-btn");
const snowOffBtn = document.getElementById("snow-off-btn");
const prefBudgetInput = document.getElementById("pref-budget");
const prefDailyInput = document.getElementById("pref-daily");
const prefWeeklyInput = document.getElementById("pref-weekly");
const saveBudgetPrefsBtn = document.getElementById("save-budget-prefs-btn");
const autoplayOffBtn = document.getElementById("autoplay-off-btn");
const autoplayOnBtn = document.getElementById("autoplay-on-btn");

// Defense controls
const micBtn = document.getElementById("mic-btn");
const micVisual = document.getElementById("mic-visual");
const micLabel = document.getElementById("mic-label");
const micTimerEl = document.getElementById("mic-timer");
const dockHintEl = document.getElementById("dock-hint");
const typedDefenseInput = document.getElementById("typed-defense");
const typedSendBtn = document.getElementById("typed-send-btn");

// Drawers
const drawerAsk = document.getElementById("drawer-ask");
const drawerScan = document.getElementById("drawer-scan");
const drawerTools = document.getElementById("drawer-tools");
const toolsListEl = document.getElementById("tools-list");
const toolsSummaryEl = document.getElementById("tools-summary");
const stToolsBtn = document.getElementById("st-tools-btn");
const vaSummaryPill = document.getElementById("va-summary-pill");
let lastCapabilities = null;
const askContextPill = document.getElementById("ask-context-pill");
const askMessages = document.getElementById("ask-messages");
const askForm = document.getElementById("ask-form");
const askInput = document.getElementById("ask-input");
const askSendBtn = document.getElementById("ask-send-btn");

const scanTabUpload = document.getElementById("scan-tab-upload");
const scanTabManual = document.getElementById("scan-tab-manual");
const scanPanelUpload = document.getElementById("scan-panel-upload");
const scanPanelManual = document.getElementById("scan-panel-manual");
const billFileInput = document.getElementById("bill-file-input");
const billFileLabel = document.getElementById("bill-file-label");
const billPreview = document.getElementById("bill-preview");
const billConsent = document.getElementById("bill-consent");
const billExtractBtn = document.getElementById("bill-extract-btn");
const billScanStatus = document.getElementById("bill-scan-status");
const billScanResult = document.getElementById("bill-scan-result");
const manCalcBtn = document.getElementById("man-calc-btn");

// Holiday snowfall (Dec 15 – Jan 2)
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

function initFlakes(count = 24) {
  const w = window.innerWidth || 380;
  const h = window.innerHeight || 680;
  snowFlakes = Array.from({ length: count }, () => ({
    x: Math.random() * w,
    y: Math.random() * h,
    r: 1.4 + Math.random() * 2.2,
    vy: 0.35 + Math.random() * 0.65,
    vx: -0.25 + Math.random() * 0.5,
    phase: Math.random() * Math.PI * 2,
    sway: 0.25 + Math.random() * 0.35,
    alpha: 0.38 + Math.random() * 0.36,
    soft: Math.random() < 0.35,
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
  if (!reducedMotion) snowRaf = requestAnimationFrame(drawSnowFrame);
}

function syncSnow() {
  const active = isSnowActive();
  const row = snowOnBtn?.closest(".setting-row");
  if (row) row.hidden = !inHolidayWindow;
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
    if (snowFlakes.length === 0) initFlakes(24);
    drawSnowFrame(0);
  } else {
    const ctx = snowCanvas.getContext("2d");
    if (ctx) ctx.clearRect(0, 0, window.innerWidth || 380, window.innerHeight || 680);
  }
}

window.addEventListener("resize", () => {
  if (isSnowActive()) resizeSnowCanvas();
});

const MIC_SVG = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" /><path d="M19 10v2a7 7 0 0 1-14 0v-2" /><line x1="12" x2="12" y1="19" y2="22" /></svg>`;
const EQ_HTML = `<span class="eq-bars"><i></i><i></i><i></i></span>`;
const SPINNER_SVG = `<svg class="spin-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M21 12a9 9 0 1 1-6.219-8.56" /></svg>`;
const ALLOW_SVG = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5" /></svg>`;
const PAUSE_SVG = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>`;
const RETRY_SVG = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 8v4m0 4h.01" /></svg>`;

let currentState = null;
let currentSummary = null;
let currentTotals = null;
let currentView = "shield";
let lastPrimaryTab = "shield";
let backendOnline = false;
let sarvamReady = false;
let demoServerAvailable = false;
let activeTabUrl = "";
let activeMerchantHint = null;
let pageState = { state: "unsupported" }; // unsupported | merchant_browsing | product_browsing | cart_detected | checkout_detected | incomplete_checkout

let activePort = null;
let currentTab = null;
let panelWindow = null;
let localCart = null;
let budgetDraft = "";
let changes = [];
let refreshSeq = 0;
let connectSeq = 0;
let contextSeq = 0;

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
let lastAudioData = null;
let activeSound = null;
let isMuted = false;
let autoPlayAudio = false;
let askHistory = [];
let lastScannedDraft = null;
let lastBackendStatusText = "Checking…";

function formatPaise(paise) {
  const abs = Math.max(0, Math.round(Number(paise) || 0));
  const r = Math.floor(abs / 100);
  const p = abs % 100;
  return p === 0
    ? `₹${r.toLocaleString("en-IN")}`
    : `₹${r.toLocaleString("en-IN")}.${String(p).padStart(2, "0")}`;
}

function escapeHtml(s) {
  return String(s ?? "").replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c],
  );
}

function applyTheme(theme) {
  const mode = theme === "dark" ? "dark" : "light";
  document.documentElement.setAttribute("data-theme", mode);
  if (brandLogoEl) brandLogoEl.src = "icons/rukpay-wordmark-" + mode + ".png";
  themeLightBtn.setAttribute("aria-pressed", String(mode === "light"));
  themeDarkBtn.setAttribute("aria-pressed", String(mode === "dark"));
  themeLightBtn?.classList.toggle("is-active", mode === "light");
  themeDarkBtn?.classList.toggle("is-active", mode === "dark");
}

function updateStatusDrawer() {
  const siteMerchant = activeMerchantHint || StoreHelpers?.detectMerchantFromUrl?.(activeTabUrl);
  if (stSiteEl) stSiteEl.textContent = siteMerchant ? `${siteMerchant} connected` : (activeTabUrl ? "Unsupported site" : "No tab");

  const cartLabels = {
    unsupported: "Inactive",
    merchant_browsing: "Listening for cart",
    product_browsing: "Product visible",
    cart_detected: "Cart detected",
    checkout_detected: "Bill X-Ray active",
    incomplete_checkout: "Incomplete bill",
  };
  if (stCartEl) stCartEl.textContent = localCart ? cartLabels[pageState.state] || "Bill detected" : cartLabels[pageState.state] || "Idle";
  if (stBackendEl) stBackendEl.textContent = backendOnline ? "Online" : "Offline (local mode)";
  if (stAiEl) stAiEl.textContent = sarvamReady ? "Configured" : backendOnline ? "Key missing" : "Unavailable";

  if (navigator.permissions?.query) {
    navigator.permissions
      .query({ name: "microphone" })
      .then((p) => {
        if (!stMicEl) return;
        stMicEl.textContent = p.state === "granted" ? "Allowed" : p.state === "denied" ? "Blocked" : "Ask on use";
      })
      .catch(() => {
        if (stMicEl) stMicEl.textContent = currentState?.micGrantedAt ? "Allowed" : "Ask on use";
      });
  } else if (stMicEl) {
    stMicEl.textContent = currentState?.micGrantedAt ? "Allowed" : "Ask on use";
  }

  // Honest topbar summary label (never misleading "Ready" when offline!)
  if (sarvamReady && backendOnline) {
    connLabel.textContent = siteMerchant ? `${siteMerchant}` : "AI online";
    connBadge.className = "status-inline status-ok status-trigger";
  } else if (backendOnline) {
    connLabel.textContent = "Local mode";
    connBadge.className = "status-inline status-warn status-trigger";
  } else {
    connLabel.textContent = siteMerchant ? `${siteMerchant} · Local` : "Offline";
    connBadge.className = "status-inline status-warn status-trigger";
  }
}

function setInsightsSubTab(which) {
  const isAct = which === "activity";
  insightsSubSummary?.classList.toggle("is-active", !isAct);
  insightsSubActivity?.classList.toggle("is-active", isAct);
  insightsPaneSummary?.classList.toggle("hidden", isAct);
  insightsPaneActivity?.classList.toggle("hidden", !isAct);
}

function switchView(view) {
  if (view === "activity") {
    view = "insights";
    setInsightsSubTab("activity");
  } else if (view === "insights") {
    setInsightsSubTab("summary");
  }
  if (view !== "shield" && isRecording) cancelRecording();
  currentView = view;
  const isSettings = view === "settings";
  if (!isSettings) lastPrimaryTab = view;
  viewShield.classList.toggle("hidden", view !== "shield");
  viewPlan?.classList.toggle("hidden", view !== "plan");
  viewVoice?.classList.toggle("hidden", view !== "voice");
  viewInsights.classList.toggle("hidden", view !== "insights");
  viewSettings.classList.toggle("hidden", view !== "settings");
  const showDock = view === "shield" && isCartFresh(currentState?.lastIntercept);
  voiceDock.classList.toggle("hidden", !showDock);
  shieldFooter.classList.toggle("hidden", showDock || view !== "shield");
  tabShieldBtn.classList.toggle("is-active", view === "shield");
  tabShieldBtn.setAttribute("aria-selected", String(view === "shield"));
  tabPlanBtn?.classList.toggle("is-active", view === "plan");
  tabPlanBtn?.setAttribute("aria-selected", String(view === "plan"));
  tabVoiceBtn?.classList.toggle("is-active", view === "voice");
  tabVoiceBtn?.setAttribute("aria-selected", String(view === "voice"));
  tabInsightsBtn.classList.toggle("is-active", view === "insights");
  tabInsightsBtn.setAttribute("aria-selected", String(view === "insights"));
  settingsToggleBtn.setAttribute("aria-expanded", String(isSettings));
  if (view === "insights") renderInsights();
  if (view === "voice" || view === "insights") syncServerCapabilities();
  if (view === "plan") renderPlanItems();
}

function billChanges(old, next) {
  if (CartDiff) return CartDiff.diffBills(old, next).notes;
  return [];
}

function getEffectiveBudgetPaise() {
  if (budgetDraft !== "" && Number.isFinite(Number(budgetDraft)) && Number(budgetDraft) >= 0) {
    return Math.round(Number(budgetDraft) * 100);
  }
  return currentState?.budgetLimitPaise ?? null;
}

function renderBudgetPill(limitPaise, totalPaise = null, removablePaise = 0) {
  if (limitPaise == null) {
    return `<div class="budget-strip"><span>No shopping budget set</span><button type="button" class="link-quiet" data-focus-budget>Set budget</button></div>`;
  }
  if (totalPaise == null) {
    return `<div class="budget-strip"><span>Shopping budget</span><span class="budget-strip-val">${formatPaise(limitPaise)}</span></div>`;
  }
  const ev = BudgetEngine.evaluateBudget({ totalPaise, removablePaise, limitPaise });
  const over = !ev.underBefore;
  const pct = Math.min(100, ev.pctUsed);
  const msg = ev.before_delta === 0 || ev.deltaBeforePaise === 0
    ? "On budget"
    : over
      ? `${formatPaise(Math.abs(ev.deltaBeforePaise))} over`
      : `${formatPaise(ev.deltaBeforePaise)} left`;
  return `
    <div class="budget-strip" style="display:block;">
      <div style="display:flex;justify-content:space-between;gap:8px;">
        <span>Budget ${formatPaise(limitPaise)} · ${ev.pctUsed}% used</span>
        <strong style="color:${over ? "var(--danger)" : "var(--ok)"};">${msg}</strong>
      </div>
      <div class="budget-bar"><div class="budget-bar-fill ${over ? "over" : ""}" style="width:${pct}%"></div></div>
      ${ev.removalBringsUnder ? `<div class="fine" style="margin:4px 0 0;color:var(--ok);">Removing ${formatPaise(removablePaise)} optional extras brings you ${formatPaise(ev.deltaAfterPaise)} under budget.</div>` : ""}
    </div>`;
}

function buildQuickActions(includeScan = true) {
  return `<div class="quick-actions">
    <button type="button" class="qa-btn" data-open-drawer="ask">Ask RukPay</button>
    ${includeScan ? `<button type="button" class="qa-btn" data-open-drawer="scan">Scan a bill</button>` : ""}
  </div>`;
}

function buildWorkflowRail() {
  const steps = [
    { num: "01", title: "Plan & budget", sub: "Dictate list before shopping", tool: "Dictate", action: 'data-go-tab="plan"' },
    { num: "02", title: "Check cart", sub: "Explain fees, risk & translate", tool: "105B · Prism · Translate", action: 'data-open-drawer="tools"' },
    { num: "03", title: "Scan & verify", sub: "Read receipt & cross-check math", tool: "Document AI · gemma4", action: 'data-open-drawer="scan"' },
    { num: "04", title: "Talk live", sub: "Hands-free Hinglish voice coach", tool: "Saaras · Bulbul · Samvaad", action: 'data-go-tab="voice"' },
    { num: "05", title: "Weekly review", sub: "Spending plan & dubbed recap", tool: "Cowork · Content Studio", action: 'data-go-tab="insights"' },
  ];
  return `<section class="wf-rail" aria-label="RukPay workflow">
    <div class="wf-head">
      <h2 class="wf-title">How it works</h2>
      <button type="button" class="link-quiet" data-open-drawer="tools">All 11 tools →</button>
    </div>
    <div class="wf-rows">
      ${steps
        .map(
          (s) => `<button type="button" class="wf-row" ${s.action}>
            <span class="wf-num">${s.num}</span>
            <span class="wf-body">
              <span class="wf-row-title">${s.title}</span>
              <span class="wf-row-sub">${s.sub} · <em>${s.tool}</em></span>
            </span>
            <span class="wf-arrow" aria-hidden="true">›</span>
          </button>`,
        )
        .join("")}
    </div>
  </section>`;
}

function buildStoreGrid() {
  return `<h2 class="shop-head">Supported stores</h2>
    <div class="stores">${stores.map((n) => `<a href="${shops[n]}" target="_blank" rel="noopener noreferrer">${storeIcon(n)}<span>${n}</span></a>`).join("")}</div>`;
}

// STATE 1 — Unsupported Website
function buildIdleHtml() {
  const host = StoreHelpers?.safeHostname?.(activeTabUrl);
  const statusLine = host
    ? `<strong>${escapeHtml(host)}</strong> isn’t a supported checkout site yet.`
    : "Open a cart on a supported store, then check the visible order summary.";
  const budgetPaise = getEffectiveBudgetPaise();
  return `<div class="start">
    <section class="welcome">
      <img src="icons/checkout-bot.png" alt="">
      <h1>Pause before<br>you pay<span>.</span></h1>
      <p>See what’s in your bill before you place an order.</p>
    </section>
    <button class="call" data-scan>Check this tab</button>
    <p class="note" role="status" id="hint">${statusLine}</p>
    ${renderBudgetPill(budgetPaise)}
    ${buildQuickActions(true)}
    ${buildStoreGrid()}
    ${buildWorkflowRail()}
    <p class="fine">Bill details are read locally on this device. No payment data is ever collected.</p>
    <a class="sample" href="${escapeHtml(currentState?.apiBase || "https://rukpay.onrender.com")}/?overlay=1#demo" target="_blank" rel="noopener noreferrer" ${demoServerAvailable ? "" : "hidden"}>Try a sample checkout</a>
  </div>`;
}

// STATE 2 — Merchant Detected (browsing, no cart visible yet)
function buildMerchantBrowsingHtml(snap) {
  const budgetPaise = getEffectiveBudgetPaise();
  return `<div class="start">
    <div class="state-card">
      <div class="state-card-head">
        <span class="state-title">${storeIcon(snap.merchant)}${escapeHtml(snap.merchant)} connected</span>
        <span class="state-pill ok">Watching</span>
      </div>
      <p class="fine" style="margin:4px 0 0;">You are currently browsing ${escapeHtml(snap.merchant)}. Add products to your cart — RukPay will automatically review your bill when it becomes visible.</p>
      ${renderBudgetPill(budgetPaise)}
    </div>
    <button class="call" data-scan>Check this tab</button>
    <p class="note" role="status" id="hint">${escapeHtml(snap.hint || "Open your cart drawer or checkout page when ready.")}</p>
    ${buildQuickActions(true)}
    ${buildWorkflowRail()}
    <div class="quick-actions" style="margin-top:-2px;">
      <button type="button" class="qa-btn" data-go-tab="activity">View activity</button>
      <button type="button" class="qa-btn" data-go-tab="settings">Language &amp; budget</button>
    </div>
    <p class="fine">No products or totals are fabricated while you browse.</p>
  </div>`;
}

// STATE 3 — Product Browsing (visible product & price only)
function buildProductBrowsingHtml(snap) {
  const p = snap.product;
  const budgetPaise = getEffectiveBudgetPaise();
  const fit = BudgetEngine.evaluateProductFit({
    pricePaise: p.price_paise,
    shoppingBudgetPaise: budgetPaise,
    dailyLimitPaise: currentState?.dailyLimitPaise ?? null,
  });
  let fitHtml = "";
  if (fit?.fitsShoppingBudget === true) {
    fitHtml = `<p class="fine" style="color:var(--ok);margin:6px 0 0;">Fits your ${formatPaise(budgetPaise)} budget (${formatPaise(fit.shoppingRemainingPaise)} remaining before fees).</p>`;
  } else if (fit?.fitsShoppingBudget === false) {
    fitHtml = `<p class="fine" style="color:var(--danger);margin:6px 0 0;">${formatPaise(Math.abs(fit.shoppingRemainingPaise))} over your ${formatPaise(budgetPaise)} budget (before delivery/fees).</p>`;
  } else {
    fitHtml = `<p class="fine" style="margin:6px 0 0;">Set a shopping budget in Settings to check if this fits.</p>`;
  }
  return `<div class="start">
    <div class="state-card">
      <div class="state-card-head">
        <span class="state-title">${storeIcon(snap.merchant)}${escapeHtml(snap.merchant)}</span>
        <span class="state-pill">Product page</span>
      </div>
      <div style="font-weight:700;font-size:14px;margin-top:6px;">${escapeHtml(p.name)}</div>
      <div style="font-size:24px;font-weight:800;letter-spacing:-0.03em;margin-top:2px;">${formatPaise(p.price_paise)}</div>
      ${fitHtml}
    </div>
    <button class="call" data-scan>Check cart on this tab</button>
    <button type="button" class="qa-btn deal-radar-btn" style="width:100%;margin-top:6px;" data-find-cheaper="${escapeHtml(p.name)}" data-find-merchant="${escapeHtml(snap.merchant)}" data-find-price="${Math.round(p.price_paise || 0)}">Find cheaper on other stores →</button>
    <div id="sp-deals-box" class="sp-deals-box hidden" role="status" aria-live="polite"></div>
    <p class="note" role="status" id="hint">Add to cart to inspect delivery, platform &amp; optional fees.</p>
    ${buildQuickActions(true)}
    <button type="button" class="qa-btn" style="width:100%;" data-ask-prompt="Does ${escapeHtml(p.name)} at ${formatPaise(p.price_paise)} fit my shopping budget?">Ask RukPay about this item</button>
  </div>`;
}

function openMicPermissionPage() {
  const url = chrome.runtime.getURL("mic-permission.html");
  if (chrome.tabs?.create) chrome.tabs.create({ url });
  else window.open(url, "_blank", "noopener");
}

function isMicPermissionError(err) {
  return (
    err?.name === "NotAllowedError" ||
    err?.name === "PermissionDeniedError" ||
    /permission|dismissed|denied/i.test(String(err?.message || ""))
  );
}
function buildIncompleteHtml(snap) {
  const missingList = (snap.missing || ["Single visible payable total"])
    .map((m) => `<li>${escapeHtml(m)}</li>`)
    .join("");
  return `<div class="start">
    <div class="state-card">
      <div class="state-card-head">
        <span class="state-title">${storeIcon(snap.merchant)}${escapeHtml(snap.merchant)}</span>
        <span class="state-pill warn">Incomplete bill</span>
      </div>
      <p class="fine" style="margin:4px 0 0;">RukPay detected a checkout screen, but could not verify:</p>
      <ul class="missing-list">${missingList}</ul>
      <p class="fine" style="margin:4px 0 0;">${escapeHtml(snap.hint || "Expand the bill summary so one payable total is visible, then refresh.")}</p>
    </div>
    <button class="call" data-scan>Refresh</button>
    <p class="note" role="status" id="hint">${snap.conflict ? "Several totals are visible. Expand one bill, then refresh." : "Scroll to the order summary or upload a screenshot below."}</p>
    <div class="quick-actions">
      <button type="button" class="qa-btn" data-open-drawer="scan">Upload screenshot</button>
      <button type="button" class="qa-btn" data-open-manual="1">Manual bill entry</button>
    </div>
  </div>`;
}

// STATE 4 & 5 — Cart & Checkout (Bill X-Ray)
function receipt(cart) {
  const signed = (n) => (n < 0 ? "−" : "") + formatPaise(Math.abs(n));
  const row = (k, v) =>
    `<div class="entry"><span>${escapeHtml(k)}</span><b>${escapeHtml(v)}</b></div>`;
  const rows = cart.items
    .map((it) =>
      row(
        [it.name, it.variant].filter(Boolean).join(" · ") + (it.qty ? " × " + it.qty : ""),
        it.price === null
          ? "—"
          : formatPaise(it.price) +
              (it.kind === "each" ? " ea." : it.kind === "shown" ? " shown" : ""),
      ),
    )
    .join("");

  const renderFeeRow = (f) =>
    `<div class="charge">${row(f.label, signed(f.amount_paise))}${
      f.target
        ? `<button class="locate" data-show="${escapeHtml(f.target)}" aria-label="Show ${escapeHtml(f.label)} in store">Show</button>`
        : ""
    }</div>`;

  const mandatoryFees = cart.fees.filter((f) => f.category === "required_charge" || !f.category);
  const taxFees = cart.fees.filter((f) => f.category === "tax");
  const optionalFees = cart.fees.filter((f) => f.category === "optional_addon");
  const discountFees = cart.fees.filter((f) => f.category === "discount");

  const summary = FeeClassifier ? FeeClassifier.summarizeBreakdown(cart) : null;
  const gap =
    (cart.subtotal ?? cart.computed) == null
      ? null
      : cart.total - (cart.subtotal ?? cart.computed) - cart.fees.reduce((n, f) => n + f.amount_paise, 0);

  const isCheckout = cart.state === "checkout_detected" || cart.fees.length > 0;
  const badgeText = isCheckout ? "Bill X-Ray" : "Cart";

  return `<div class="real">
    <div class="receipt-head">
      <strong>${storeIcon(cart.merchant)}${escapeHtml(cart.merchant)} <span class="state-pill ${isCheckout ? "ok" : ""}" style="margin-left:4px;">${badgeText}</span></strong>
      <button class="refresh-tab" data-scan>Refresh</button>
    </div>
    <div id="bill-status" class="fine" role="status"></div>
    <div class="due"><span>Order total</span><strong>${formatPaise(cart.total)}</strong></div>
    ${changes.length ? `<section class="changes" role="status"><b>What changed</b><p>${escapeHtml(changes.join(" · "))}</p></section>` : ""}

    ${rows ? `<h3>In your cart</h3>${rows}` : ""}

    <h3>Bill X-Ray</h3>
    ${cart.subtotal != null ? row("Item subtotal", formatPaise(cart.subtotal)) : ""}
    ${cart.computed != null && cart.subtotal == null ? row("Items total", signed(cart.computed)) : ""}
    ${cart.computed != null && cart.subtotal != null && cart.computed !== cart.subtotal ? row("Subtotal diff", signed(cart.subtotal - cart.computed)) : ""}

    ${mandatoryFees.length ? `<div class="xray-group"><div class="xray-group-label">Charges</div>${mandatoryFees.map(renderFeeRow).join("")}</div>` : ""}
    ${taxFees.length ? `<div class="xray-group"><div class="xray-group-label">Taxes</div>${taxFees.map(renderFeeRow).join("")}</div>` : ""}
    ${optionalFees.length ? `<div class="xray-group"><div class="xray-group-label">Optional extras</div>${optionalFees.map(renderFeeRow).join("")}</div>` : ""}
    ${discountFees.length ? `<div class="xray-group is-discount"><div class="xray-group-label">Discounts</div>${discountFees.map(renderFeeRow).join("")}</div>` : ""}
    ${!cart.fees.length ? '<p class="fine">No extra charges detected.</p>' : ""}
    ${gap ? row("Difference", signed(gap)) : ""}
    ${summary?.confirmedRemovablePaise > 0 ? row("Revised total", formatPaise(summary.revisedPaise)) : ""}

    <p class="fine xray-foot">Read-only · Edit cart in store</p>

    <form id="limit-form">
      <label for="limit">Check my budget</label>
      <div><input id="limit" type="number" min="0" max="5000000" step=".01" placeholder="Limit in ₹" required><button class="flat-btn">Check</button></div>
      <output aria-live="polite"></output>
    </form>

    <div class="quick-actions" style="margin-bottom:6px;">
      <button type="button" class="qa-btn" data-open-drawer="ask">Ask RukPay</button>
      <button type="button" class="qa-btn" data-open-drawer="scan">Scan bill</button>
    </div>

    ${cart.subtotal != null
      ? `<div class="quick-actions" style="margin-bottom:6px;">
          <button class="call" id="ask" style="margin-top:0;min-height:40px;font-size:13px;">Explain with 105B</button>
          <button class="qa-btn" id="prism-assess-btn" type="button" style="min-height:40px;">Prism check</button>
        </div>
        <p class="fine">Sends the store, totals and recognised fees to your configured server and Sarvam. Product names stay here.</p>`
      : '<p class="fine">AI bill review needs a visible subtotal and total.</p>'}
    <div id="prism-result" class="prism-box hidden" role="status"></div>
    <div id="ai-result" role="status"></div>
    <div class="wf-inline-links">
      <button type="button" class="link-quiet" data-open-drawer="tools">All 11 Sarvam tools →</button>
    </div>
  </div>`;
}

function signedSummary(s) {
  return [
    s.merchant + " total " + formatPaise(s.total),
    s.subtotal == null ? "" : "Subtotal " + formatPaise(s.subtotal),
    ...s.fees.map(
      (f) => f.label + " " + (f.amount_paise < 0 ? "minus " : "") + formatPaise(Math.abs(f.amount_paise)),
    ),
  ]
    .filter(Boolean)
    .join(". ");
}

function localEntry(s) {
  const id = "cart-" + s.merchant + "-" + s.session;
  return {
    ...s,
    total: s.total / 100,
    subtotal: s.subtotal == null ? null : s.subtotal / 100,
    products: s.items,
    raw: s,
    source: "merchant_dom",
    cartId: id,
    tabId: currentTab,
    capturedAt: Date.now(),
    summary_text: signedSummary(s),
    junk_total: s.subtotal == null ? 0 : Math.max(0, s.total - s.subtotal) / 100,
    breakdown: {
      total_before_paise: s.total,
      items_subtotal_paise: s.subtotal,
      rows: s.fees.map((r) => ({ ...r, active: true })),
      items: [],
    },
  };
}

function setupReceipt(last) {
  const form = document.querySelector("#limit-form");
  const input = form.querySelector("input");
  input.value = budgetDraft || (currentState?.budgetLimitPaise != null ? String(currentState.budgetLimitPaise / 100) : "");
  function updateBudget() {
    budgetDraft = input.value;
    if (!budgetDraft || !input.validity.valid) {
      form.querySelector("output").textContent = "";
      return;
    }
    const gap = Math.round(Number(input.value) * 100) - last.raw.total;
    form.querySelector("output").textContent =
      gap === 0
        ? "Exactly on budget."
        : formatPaise(Math.abs(gap)) + (gap < 0 ? " over budget." : " under budget.");
  }
  input.oninput = updateBudget;
  form.onsubmit = (e) => {
    e.preventDefault();
    updateBudget();
  };
  updateBudget();

  const prismBtn = document.querySelector("#prism-assess-btn");
  if (prismBtn) {
    prismBtn.onclick = async () => {
      const box = document.querySelector("#prism-result");
      const snap = contextSeq;
      prismBtn.disabled = true;
      box.classList.remove("hidden");
      box.textContent = "Running Sarvam Prism assessment…";
      try {
        const res = await ApiClient.prismAssess(currentState.apiBase, {
          merchant: last.merchant,
          fees: last.fees.map(({ target: _t, ...fee }) => fee),
          subtotal_paise: last.raw.subtotal,
          total_paise: last.raw.total,
          budget_limit_paise: getEffectiveBudgetPaise(),
          intention: document.getElementById("plan-intention-input")?.value?.trim() || null,
          hour_local: new Date().getHours(),
          data_complete: last.raw.subtotal != null && last.raw.total != null,
          include_explanation: true,
          language_code: langSelect.value,
        });
        if (snap !== contextSeq || !box.isConnected) return;
        const a = res.assessment;
        const probRows = Object.entries(a.probabilities || {})
          .sort((x, y) => y[1] - x[1])
          .map(([k, v]) => `<div class="prism-prob-row"><span>${escapeHtml(k.replaceAll("_", " "))}</span><strong>${Math.round(v * 100)}%</strong></div>`)
          .join("");
        box.innerHTML = `
          <div class="state-card-head" style="margin-bottom:4px;">
            <strong>${escapeHtml(a.decision_label)}</strong>
            <span class="state-pill">${escapeHtml(a.model)}</span>
          </div>
          <div class="fine" style="margin:0 0 4px;">Confidence: ${Math.round(a.confidence * 100)}% · Needs review: ${Math.round(a.needs_review_probability * 100)}% · Cooldown helpful: ${Math.round(a.cooldown_helpful_probability * 100)}%</div>
          <div class="prism-probs">${probRows}</div>
          ${res.explanation ? `<p class="fine" style="margin:4px 0 0;color:var(--ink);">${escapeHtml(res.explanation)}</p>` : ""}
          <p class="fine" style="margin:4px 0 0;">${escapeHtml(a.note)}</p>
        `;
      } catch (err) {
        if (snap !== contextSeq || !box.isConnected) return;
        box.textContent = `Prism unavailable: ${err.message}`;
      } finally {
        prismBtn.disabled = false;
      }
    };
  }

  const ask = document.querySelector("#ask");
  if (!ask) return;
  ask.onclick = async () => {
    const target = document.querySelector("#ai-result");
    const snap = contextSeq;
    ask.disabled = true;
    target.textContent = "Reviewing charges…";
    try {
      const data = await ApiClient.intercept(currentState.apiBase, {
        merchant: last.merchant,
        source: "merchant_dom",
        fees: last.fees.map(({ target: _t, ...fee }) => fee),
        subtotal_paise: last.raw.subtotal,
        total_paise: last.raw.total,
        budget_limit_paise: getEffectiveBudgetPaise(),
        language_code: langSelect.value,
        hour_local: new Date().getHours(),
        include_audio: true,
      });
      if (snap !== contextSeq || !target.isConnected) return;
      if (!data?.analysis?.voice_script && !data?.summary_text) throw new Error("Empty response");
      target.textContent = data.analysis?.voice_script || data.summary_text;
      if (data.audio?.audio_base64) {
        registerAudio(data.audio, { autoPlay: autoPlayAudio });
        const play = document.createElement("button");
        play.className = "flat-btn";
        play.textContent = "Play alert";
        play.onclick = () => playCurrentAudio();
        target.append(play);
      }
    } catch {
      target.textContent = "AI unavailable. Check your backend in Settings. Your local bill is still available.";
    } finally {
      ask.disabled = false;
    }
  };
}

function registerAudio(audioObj, { autoPlay = false } = {}) {
  if (!audioObj?.audio_base64) return;
  lastAudioData = audioObj;
  audioBarEl.classList.remove("hidden");
  audioStatusEl.textContent = audioObj.model ? `${audioObj.model}` : "Ready";
  if (autoPlay && !isMuted) playCurrentAudio();
}

function playCurrentAudio() {
  if (!lastAudioData?.audio_base64 || isMuted) {
    if (isMuted) audioStatusEl.textContent = "Muted";
    return;
  }
  stopCurrentAudio();
  const audio = new Audio(`data:${lastAudioData.mime_type || "audio/wav"};base64,${lastAudioData.audio_base64}`);
  activeSound = audio;
  audioStatusEl.textContent = "Playing…";
  audio.onended = () => {
    audioStatusEl.textContent = "Replay ready";
  };
  audio.onerror = () => {
    audioStatusEl.textContent = "Playback failed";
  };
  audio.play().catch(() => {
    audioStatusEl.textContent = "Tap Play to listen";
  });
}

function stopCurrentAudio() {
  if (activeSound) {
    activeSound.pause();
    activeSound.currentTime = 0;
    activeSound = null;
  }
  if (lastAudioData) audioStatusEl.textContent = "Stopped";
}

function playBase64Audio(base64, mimeType = "audio/wav") {
  registerAudio({ audio_base64: base64, mime_type: mimeType }, { autoPlay: !isMuted });
}

function renderActiveStageHtml() {
  if (pageState.state === "merchant_browsing") return buildMerchantBrowsingHtml(pageState);
  if (pageState.state === "product_browsing") return buildProductBrowsingHtml(pageState);
  if (pageState.state === "incomplete_checkout") return buildIncompleteHtml(pageState);
  return buildIdleHtml();
}

function resetContext(sameCart = false) {
  if (!sameCart) {
    viewShield.scrollTop = 0;
    budgetDraft = "";
    changes = [];
  }
  refreshSeq++;
  clearInterval(countdownTimer);
  typedSendBtn.textContent = "Check";
  typedDefenseInput.setCustomValidity("");
  rebuttalEl.replaceChildren();
  translatedBoxEl.replaceChildren();
  contextSeq++;
  stopCurrentAudio();
  lastAudioData = null;
  audioBarEl.classList.add("hidden");
  if (mediaRecorder) {
    mediaRecorder.onstop = null;
    mediaRecorder.ondataavailable = null;
    mediaRecorder.onerror = null;
  }
  cleanupMicStream();
  setMicIdle();
  typedDefenseInput.value = "";
  activeCartEl.classList.remove("is-active");
  viewShield.classList.remove("merchant-view");
  rebuttalEl.classList.add("hidden");
  translatedBoxEl.classList.add("hidden");
  translateBtn.disabled = false;
  translateLabelEl.textContent = "Translate breakdown";
  if (currentState) currentState.lastIntercept = null;
  activeCartEl.innerHTML = renderActiveStageHtml();
  replayRowEl.classList.add("hidden");
  compareBoxEl?.classList.add("hidden");
  viewShield.classList.remove("has-cart");
  voiceDock.classList.add("hidden");
  shieldFooter.classList.toggle("hidden", currentView !== "shield");
  updateStatusDrawer();
}

function clearTab() {
  connectSeq++;
  activePort?.disconnect();
  activePort = null;
  localCart = null;
  pageState = { state: "unsupported" };
  activeMerchantHint = null;
  resetContext();
}

async function followTab(manual = false) {
  clearTab();
  const seq = connectSeq;
  const [tab] = await chrome.tabs.query(
    panelWindow == null ? { active: true, currentWindow: true } : { active: true, windowId: panelWindow },
  );
  if (seq !== connectSeq || tab?.id == null) return;
  panelWindow = tab.windowId;
  currentTab = tab.id;
  activeTabUrl = tab.url || "";
  activeMerchantHint = StoreHelpers?.detectMerchantFromUrl?.(activeTabUrl) || null;
  if (activeMerchantHint) {
    pageState = { state: "merchant_browsing", merchant: activeMerchantHint };
  }
  await refresh();
  if (seq !== connectSeq) return;
  function hint(msg) {
    const h = document.querySelector("#hint");
    if (h) h.textContent = msg;
  }
  if (manual) hint("Reading the visible bill…");
  let port;
  try {
    port = chrome.tabs.connect(tab.id, { name: "rukpay-bill", frameId: 0 });
  } catch {
    updateStatusDrawer();
    if (manual || activeTabUrl.startsWith("https:")) {
      hint("Can’t access this bill. Check site access in Chrome, reload the cart and retry.");
    }
    return;
  }
  activePort = port;
  port.onMessage.addListener(async ({ result }) => {
    if (seq !== connectSeq) return;
    if (!result || result.conflict || result.state === "incomplete_checkout") {
      localCart = null;
      pageState = result
        ? { ...result, state: "incomplete_checkout", merchant: result.merchant || activeMerchantHint || "Checkout" }
        : { state: activeMerchantHint ? "merchant_browsing" : "unsupported", merchant: activeMerchantHint };
      resetContext();
      if (result?.conflict) {
        hint("Several totals are visible. Expand one bill, then refresh.");
        const scanBtn = activeCartEl.querySelector("[data-scan]");
        if (scanBtn) scanBtn.textContent = "Refresh";
      } else if (!result) {
        hint("Open a cart with one visible order total, then check again.");
      }
      checkBackendHealth(currentState?.apiBase || "https://rukpay.onrender.com");
      return;
    }

    if (result.state === "merchant_browsing" || result.state === "product_browsing") {
      localCart = null;
      pageState = result;
      activeMerchantHint = result.merchant;
      resetContext();
      updateStatusDrawer();
      checkBackendHealth(currentState?.apiBase || "https://rukpay.onrender.com");
      return;
    }

    // Cart or Checkout detected!
    pageState = { ...result, state: result.state || (result.fees?.length ? "checkout_detected" : "cart_detected") };
    activeMerchantHint = result.merchant;
    window.dispatchEvent(new Event("rukpay:bill"));
    const old = localCart?.raw;
    const same = old && old.session === result.session && old.merchant === result.merchant;
    if (same && JSON.stringify(old) === JSON.stringify(result)) {
      const status = document.querySelector("#bill-status");
      if (status) status.textContent = "Bill checked. No changes.";
      updateStatusDrawer();
      return;
    }
    if (same) changes = billChanges(old, result);
    resetContext(same);
    localCart = localEntry(result);
    refresh();
    if (!same) {
      const sum = FeeClassifier ? FeeClassifier.summarizeBreakdown(result) : {};
      chrome.runtime
        .sendMessage({
          type: "LOCAL_REVIEW",
          merchant: result.merchant,
          session: result.session,
          totalPaise: result.total || 0,
          platformPaise: sum.platformPaise || 0,
          deliveryPaise: sum.deliveryPaise || 0,
          optionalPaise: sum.optionalPaise || 0,
          extraChargesPaise: (sum.mandatoryPaise || 0) + (sum.taxesPaise || 0) + (sum.optionalPaise || 0),
        })
        .catch(() => {});
    }
  });
  port.onDisconnect.addListener(() => {
    void chrome.runtime.lastError;
    if (seq !== connectSeq) return;
    activePort = null;
    if (localCart) {
      localCart = null;
      pageState = { state: activeMerchantHint ? "merchant_browsing" : "unsupported", merchant: activeMerchantHint };
      resetContext();
    }
    updateStatusDrawer();
    if (manual || tab.url?.startsWith("https:")) {
      hint("Can’t access this bill. Check site access in Chrome, reload the cart and retry.");
    }
  });
}

activeCartEl.addEventListener("click", (e) => {
  const target = e.target.closest("[data-show]");
  if (target) activePort?.postMessage({ show: target.dataset.show });
  if (e.target.closest("[data-scan]")) {
    const status = document.getElementById("bill-status");
    if (activeTabUrl && (/^https?:\/\/(localhost|127\.0\.0\.1):8000\//.test(activeTabUrl) || activeTabUrl.startsWith("https://rukpay.onrender.com/")) && currentTab != null) {
      chrome.tabs.sendMessage(currentTab, { type: "RUKPAY_TRIGGER_AGENT" }, () => {
        if (chrome.runtime.lastError) {
          hint("Reload the sample tab (add ?overlay=1#demo to launch the floating AI agent).");
        } else {
          hint("Launched RukPay AI Agent on screen.");
        }
      });
      return;
    }
    if (currentTab != null && /^https:\/\//.test(activeTabUrl || "")) {
      chrome.tabs.sendMessage(currentTab, { type: "RUKPAY_TRIGGER_AGENT" }, () => {
        void chrome.runtime.lastError;
      });
    }
    if (activePort && localCart && status) {
      status.textContent = "Checking…";
      activePort.postMessage({ refresh: true });
    } else {
      followTab(true);
    }
  }
  const openDrawer = e.target.closest("[data-open-drawer]");
  if (openDrawer) openOverlayDrawer(openDrawer.dataset.openDrawer);
  if (e.target.closest("[data-open-manual]")) {
    openOverlayDrawer("scan");
    setScanTab("manual");
  }
  const goTab = e.target.closest("[data-go-tab]");
  if (goTab) switchView(goTab.dataset.goTab);
  if (e.target.closest("[data-focus-budget]")) {
    switchView("settings");
    setTimeout(() => prefBudgetInput?.focus(), 60);
  }
  const askPrompt = e.target.closest("[data-ask-prompt]");
  if (askPrompt) {
    openOverlayDrawer("ask");
    askInput.value = askPrompt.dataset.askPrompt;
    askInput.focus();
  }
  const findBtn = e.target.closest("[data-find-cheaper]");
  if (findBtn) {
    const outBox = document.getElementById("sp-deals-box");
    runSidepanelDealRadar(
      findBtn,
      outBox,
      findBtn.dataset.findCheaper,
      findBtn.dataset.findMerchant || "",
      Number(findBtn.dataset.findPrice) || 0,
    );
  }
});

chrome.tabs.onActivated.addListener((info) => {
  if (panelWindow == null || info?.windowId == null || info.windowId === panelWindow) followTab();
});
chrome.tabs.onRemoved.addListener((id) => {
  if (id === currentTab) followTab();
});
chrome.tabs.onUpdated.addListener((id, change) => {
  if (id !== currentTab) return;
  if (change.status === "loading") clearTab();
  if (change.status === "complete") followTab();
});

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
  document.getElementById("cancel-mic").hidden = true;
  mediaRecorder = null;
}

window.addEventListener("pagehide", cleanupMicStream);
window.addEventListener("beforeunload", cleanupMicStream);

function isCartFresh(intercept) {
  if (!intercept || !intercept.merchant) return false;
  if (intercept === localCart) return true;
  const ageMs = Date.now() - Number(intercept.capturedAt || 0);
  return ageMs <= 30 * 60 * 1000;
}

function setDefenseEnabled(enabled, hintText) {
  micBtn.disabled = !enabled;
  typedDefenseInput.disabled = !enabled;
  typedSendBtn.disabled = !enabled;
  dockHintEl.textContent = hintText;
  if (!enabled) micLabel.textContent = "Scan a cart first";
  else if (!isRecording) micLabel.textContent = "Tap to speak";
}

async function checkBackendHealth(apiBase) {
  const cleaned = ApiClient.cleanBase(apiBase);
  try {
    const data = await ApiClient.health(cleaned);
    backendOnline = true;
    demoServerAvailable = data.service === "rukpay-checkout-intercept";
    const sample = document.querySelector(".sample");
    if (sample) sample.hidden = !demoServerAvailable;
    if (data.ready) {
      sarvamReady = true;
      lastBackendStatusText = data.fallback_key_configured
        ? "Connected · Primary + backup key ready"
        : "Connected · Sarvam API key ready";
    } else {
      sarvamReady = false;
      lastBackendStatusText = "Server up, but SARVAM_API_KEY is missing";
    }
  } catch {
    backendOnline = false;
    sarvamReady = false;
    lastBackendStatusText = "Start backend with: python backend/main.py";
  }
  backendDetailEl.textContent = lastBackendStatusText;
  updateStatusDrawer();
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
        </div>`,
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

function renderInsights() {
  const s = currentSummary;
  const t = currentTotals;
  if (!insightsContentEl) return;
  if (!s || s.checkouts_this_week === 0) {
    insightsContentEl.className = "radar-empty";
    insightsContentEl.textContent = "No store checkouts recorded in the last 7 days. Open a store cart to build local spending insights.";
    return;
  }
  const spendEntries = Object.entries(s.merchant_spend_paise || {}).sort((a, b) => b[1] - a[1]);
  const maxSpend = Math.max(1, ...spendEntries.map(([, v]) => v));
  const merchantBars = spendEntries
    .map(
      ([m, v]) => `<div class="m-bar-row">
        <span>${storeIcon(m)}${escapeHtml(m)}</span>
        <div class="m-bar-track"><div class="m-bar-fill" style="width:${Math.round((v / maxSpend) * 100)}%"></div></div>
        <span class="m-bar-count">${formatPaise(v)}</span>
      </div>`,
    )
    .join("");

  const weeklyLimit = currentState?.weeklyLimitPaise ?? null;
  let budgetRow = "";
  if (weeklyLimit != null) {
    const ev = BudgetEngine.evaluateBudget({ totalPaise: s.total_reviewed_paise || 0, limitPaise: weeklyLimit });
    budgetRow = renderBudgetPill(weeklyLimit, s.total_reviewed_paise || 0);
  }

  insightsContentEl.className = "";
  insightsContentEl.innerHTML = `
    <div class="insight-grid">
      <div class="insight-tile"><span>Reviewed (7d)</span><strong>${formatPaise(s.total_reviewed_paise || 0)}</strong></div>
      <div class="insight-tile"><span>Verified saved</span><strong style="color:var(--ok);">${formatPaise(t?.liveVerifiedSavedPaise || 0)}</strong></div>
      <div class="insight-tile"><span>Platform &amp; handling</span><strong>${formatPaise(s.platform_fees_paise || 0)}</strong></div>
      <div class="insight-tile"><span>Delivery &amp; surge</span><strong>${formatPaise(s.delivery_fees_paise || 0)}</strong></div>
      <div class="insight-tile"><span>Optional extras seen</span><strong>${formatPaise(s.optional_expenses_paise || 0)}</strong></div>
      <div class="insight-tile"><span>Late-night (10p–3a)</span><strong>${s.late_night_checkouts}</strong></div>
    </div>
    ${budgetRow}
    <h3 class="block-title" style="margin:12px 0 8px;">By merchant</h3>
    <div class="merchant-bars" style="margin-top:0;border-top:0;padding-top:0;">${merchantBars || '<p class="muted-line">No merchant amounts captured yet.</p>'}</div>
    <p class="fine" style="margin-top:12px;">All insights stay in local Chrome storage. Paused carts (${formatPaise(t?.activePausedPaise || 0)}) are excluded from verified savings.</p>
  `;
}

function renderState(state, summary, totals) {
  currentState = state;
  currentSummary = summary;
  const theme = state.theme === "dark" ? "dark" : "light";
  snowPref = state.holidaySnow !== false;
  autoPlayAudio = state.autoPlayAudio === true;
  isMuted = state.muted === true;
  applyTheme(theme);
  syncSnow();

  autoplayOnBtn?.classList.toggle("is-active", autoPlayAudio);
  autoplayOffBtn?.classList.toggle("is-active", !autoPlayAudio);
  audioMuteBtn?.setAttribute("aria-pressed", String(isMuted));
  if (audioMuteBtn) audioMuteBtn.textContent = isMuted ? "Unmute" : "Mute";

  if (prefBudgetInput) prefBudgetInput.value = state.budgetLimitPaise != null ? String(state.budgetLimitPaise / 100) : "";
  if (prefDailyInput) prefDailyInput.value = state.dailyLimitPaise != null ? String(state.dailyLimitPaise / 100) : "";
  if (prefWeeklyInput) prefWeeklyInput.value = state.weeklyLimitPaise != null ? String(state.weeklyLimitPaise / 100) : "";

  const lang = state.languageCode || "hi-IN";
  const apiBase = state.apiBase || "https://rukpay.onrender.com";
  langSelect.value = lang;
  langSelectSettings.value = lang;
  apiBaseInput.value = apiBase;

  const t = totals || Ledger.getActiveTotals(state.savingsVault, Date.now());
  currentTotals = t;
  junkSavedEl.textContent = formatPaise(t.liveVerifiedSavedPaise);
  junkSavedEl.classList.toggle("has-savings", t.liveVerifiedSavedPaise > 0);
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

  const last = state.lastIntercept;
  const fresh = isCartFresh(last);
  viewShield.classList.toggle("has-cart", fresh);
  viewShield.classList.toggle("merchant-view", Boolean(last?.raw));
  voiceDock.classList.toggle("hidden", !fresh || currentView !== "shield");
  shieldFooter.classList.toggle("hidden", (fresh && currentView === "shield") || currentView !== "shield");

  if (last && fresh) {
    const bd = last.breakdown || {};
    const a = last.analysis || {};
    const beforePaise = bd.total_before_paise ?? Ledger.rupeesToPaise(last.total || 0);
    const removablePaise = bd.removable_paise ?? 0;
    const remainingPaise = bd.remaining_charges_paise ?? 0;
    const afterPaise = bd.total_after_paise ?? beforePaise;
    const itemsPaise = bd.items_subtotal_paise ?? Ledger.rupeesToPaise(last.subtotal || 0);
    const risk = a.risk_score;
    const level = String(a.risk_level || "UNRATED").toUpperCase();
    const riskClass =
      !Number.isFinite(risk) || level === "UNRATED"
        ? "risk-tag"
        : level === "CRITICAL" || level === "HIGH"
          ? "risk-tag risk-high"
          : level === "MEDIUM"
            ? "risk-tag risk-med"
            : "risk-tag risk-low";
    const denom = Math.max(1, beforePaise);
    const basePct = Math.round((itemsPaise / denom) * 100);
    const extraPct = Math.max(beforePaise > itemsPaise ? 5 : 0, 100 - basePct);
    const isPaused = (state.savingsVault?.activePauses || []).some(
      (p) => p.cartId === last.cartId && p.unlockAt > Date.now(),
    );

    activeCartEl.classList.add("is-active");
    activeCartEl.innerHTML = last.raw
      ? receipt(last.raw)
      : `
      <div class="receipt-head">
        <span class="receipt-merchant">${storeIcon(last.merchant)}${escapeHtml(last.merchant)} ${last.source === "simulator" ? `<span style="font-size:11px;font-weight:500;color:var(--ink-3);">· Demo</span>` : ""}</span>
        <span class="${riskClass}">${Number.isFinite(risk) ? risk + "/100 · " + escapeHtml(level) : "Unrated"}</span>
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
      ${
        removablePaise > 0
          ? `<div class="metric-rows" style="margin-top:8px;">
              <div class="metric-row"><span>Original total</span><strong>${formatPaise(beforePaise)}</strong></div>
              <div class="metric-row accent"><span>Pre-selected add-ons</span><strong>−${formatPaise(removablePaise)}</strong></div>
              <div class="metric-row"><span>Revised total</span><strong>${formatPaise(afterPaise)}</strong></div>
            </div>`
          : ""
      }
      <p class="receipt-quote">“${escapeHtml(a.voice_script || a.headline || "Checkout scanned.")}”</p>
    `;
    if (last.raw) setupReceipt(last);
    window.dispatchEvent(new Event("rukpay:bill"));
    replayRowEl.classList.remove("hidden");
    renderCompareBox(last, state.peerIntercepts || [], beforePaise);
    pauseCartBtn.disabled = isPaused || !beforePaise;
    pauseDurationSelect.disabled = isPaused || !beforePaise;
    pauseCartBtn.textContent = isPaused ? "Paused" : "Pause";
    translatedBoxEl.classList.add("hidden");
    setDefenseEnabled(true, `Active cart: ${last.merchant} (${formatPaise(beforePaise)})`);
  } else {
    activeCartEl.classList.remove("is-active");
    activeCartEl.innerHTML = renderActiveStageHtml();
    replayRowEl.classList.add("hidden");
    compareBoxEl?.classList.add("hidden");
    translatedBoxEl.classList.add("hidden");
    setDefenseEnabled(false, last ? "Last scan is stale — re-scan checkout" : "Scan a cart to enable");
  }

  // Activity summary
  if (summary && summary.checkouts_this_week > 0) {
    const entries = Object.entries(summary.merchant_counts || {})
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4);
    const maxCount = Math.max(1, ...entries.map(([, c]) => c));
    const barsHtml = entries
      .map(
        ([m, c]) => `<div class="m-bar-row">
          <span>${storeIcon(m)}${escapeHtml(m)}</span>
          <div class="m-bar-track"><div class="m-bar-fill" style="width:${Math.round((c / maxCount) * 100)}%"></div></div>
          <span class="m-bar-count">${c}</span>
        </div>`,
      )
      .join("");
    radarEl.className = "";
    radarEl.innerHTML = `
      <div class="metric-rows">
        <div class="metric-row"><span>Checkouts scanned</span><strong>${summary.checkouts_this_week}</strong></div>
        <div class="metric-row"><span>Late-night (10 PM–3 AM)</span><strong>${summary.late_night_checkouts}</strong></div>
        <div class="metric-row"><span>Verified saved</span><strong>${formatPaise(t.liveVerifiedSavedPaise)}</strong></div>
      </div>
      ${barsHtml ? `<div class="merchant-bars">${barsHtml}</div>` : ""}
    `;
  } else {
    radarEl.className = "radar-empty";
    radarEl.textContent = "No recent store checkouts. Activity stays on this device.";
  }

  document.getElementById("activity-values").textContent =
    `Verified ${formatPaise(t.liveVerifiedSavedPaise)} · Demo ${formatPaise(t.simVerifiedSavedPaise)} · Estimated ${formatPaise(t.estimatedUnverifiedPaise)} · Paused ${formatPaise(t.activePausedPaise)}`;
  renderFrozenList(state.savingsVault);
  if (currentView === "insights") renderInsights();
  checkBackendHealth(apiBase);

  clearInterval(countdownTimer);
  if ((state.savingsVault?.activePauses || []).length > 0) {
    countdownTimer = setInterval(() => {
      const pruned = Ledger.migrateLedger(currentState?.savingsVault, Date.now());
      if (last && pauseCartBtn.disabled && last.total > 0 && !pruned.activePauses.some((p) => p.cartId === last?.cartId)) {
        refresh();
        return;
      }
      renderFrozenList(pruned);
      const nextTotals = Ledger.getActiveTotals(pruned, Date.now());
      frozenSavedEl.textContent = formatPaise(nextTotals.activePausedPaise);
    }, 15000);
  }
}

async function refresh() {
  const id = ++refreshSeq;
  const resp = await chrome.runtime
    .sendMessage({ type: "GET_STATE", activeTabId: currentTab })
    .catch(() => null);
  if (id === refreshSeq && !resp?.ok) {
    const hint = document.getElementById("hint");
    if (hint) hint.textContent = "Extension unavailable. Check this tab again to retry.";
  }
  if (id !== refreshSeq || !resp?.ok) return;
  const last = resp.state.lastIntercept;
  if (!localCart && currentState?.lastIntercept?.source === "simulator" && last?.capturedAt !== currentState.lastIntercept.capturedAt) {
    resetContext();
  }
  resp.state.lastIntercept =
    localCart || (last?.source === "simulator" && last.tabId === currentTab ? last : null);
  renderState(resp.state, resp.summary, resp.totals);
}

function setLanguage(lang) {
  resetContext(true);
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
  micLabel.textContent = canUse ? "Tap to speak" : "Scan a cart first";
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
  if (lastCart?.cartId !== currentState?.lastIntercept?.cartId) return;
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
      <span>${isAllow ? "WITHIN REASON" : "SUGGESTED PAUSE"} · ${escapeHtml(v.verdict_title || "")}</span>
    </div>
    <p class="verdict-heard">“${escapeHtml(data.transcript || "")}”</p>
    <p class="verdict-body">${escapeHtml(v.voice_reply || v.reason || "")}</p>
    ${!isAllow && lastCart ? `<button type="button" id="verdict-pause-btn" class="flat-btn" style="margin-top:8px;">Confirm voluntary pause</button>` : ""}
  `;
  rebuttalEl.classList.remove("hidden");
  rebuttalEl.querySelector("#verdict-pause-btn")?.addEventListener("click", () => startPauseForActiveCart());
  if (data.audio?.audio_base64) registerAudio(data.audio, { autoPlay: autoPlayAudio });
}

async function submitAudioBlob(blob) {
  const epoch = contextSeq;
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

  const fd = new FormData();
  fd.append("audio", blob, "defense.webm");
  fd.append("merchant", String(last.merchant));
  fd.append("total", String(last.total ?? 0));
  fd.append("junk_total", String(last.junk_total ?? 0));
  fd.append("language_code", langSelect.value || "hi-IN");

  try {
    const data = await ApiClient.rebuttalAudio(currentState?.apiBase, fd);
    if (epoch !== contextSeq) return;
    renderDefenseOutcome(data, last);
  } catch (err) {
    if (epoch !== contextSeq) return;
    rebuttalEl.className = "verdict freeze";
    rebuttalEl.innerHTML = `
      <div class="verdict-title">${RETRY_SVG}<span>Defense unavailable</span></div>
      <p class="verdict-body">${escapeHtml(err.message)}</p>
    `;
    rebuttalEl.classList.remove("hidden");
  } finally {
    if (epoch === contextSeq) setMicIdle();
  }
}

async function submitTypedDefense() {
  const epoch = contextSeq;
  const last = currentState?.lastIntercept;
  const text = typedDefenseInput.value.trim();
  if (!isCartFresh(last) || typedSendBtn.disabled) return;
  if (text.length < 2) {
    typedDefenseInput.setCustomValidity("Please enter a reason.");
    typedDefenseInput.reportValidity();
    return;
  }
  typedSendBtn.disabled = true;
  typedSendBtn.textContent = "…";

  try {
    const data = await ApiClient.rebuttalText(currentState?.apiBase, {
      explanation: text,
      merchant: last.merchant,
      items: [],
      fees: (last.breakdown?.rows || last.fees || []).map((r) => ({
        label: r.label,
        amount_paise: r.amount_paise,
        category: r.category,
        selection_state: r.selection_state,
        selected: r.active ?? r.selected ?? true,
        removable: Boolean(r.removable),
      })),
      subtotal: last.subtotal,
      total: last.total,
      budget_limit: getEffectiveBudgetPaise() != null ? getEffectiveBudgetPaise() / 100 : null,
      language_code: langSelect.value || "hi-IN",
      include_audio: true,
    });
    if (epoch !== contextSeq) return;
    renderDefenseOutcome(data, last);
    typedDefenseInput.value = "";
  } catch (err) {
    if (epoch !== contextSeq) return;
    rebuttalEl.className = "verdict freeze";
    rebuttalEl.innerHTML = `
      <div class="verdict-title">${RETRY_SVG}<span>Defense unavailable</span></div>
      <p class="verdict-body">${escapeHtml(err.message)}</p>
    `;
    rebuttalEl.classList.remove("hidden");
  } finally {
    if (epoch !== contextSeq) return;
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
  const context = contextSeq;
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    if (context !== contextSeq || currentView !== "shield") {
      stream.getTracks().forEach((t) => t.stop());
      return;
    }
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
    document.getElementById("cancel-mic").hidden = false;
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
    if (context !== contextSeq) return;
    cleanupMicStream();
    const isPermIssue = isMicPermissionError(err);
    rebuttalEl.className = "verdict freeze";
    if (isPermIssue) {
      rebuttalEl.innerHTML = `
        <div class="verdict-title">${RETRY_SVG}<span>Microphone permission needed</span></div>
        <p class="verdict-body">Chrome side panels can’t show the mic prompt directly. Allow it once in a tab, or use the typed box above.</p>
        <button id="enable-mic-btn" type="button" class="text-action" style="margin-top:8px;">Enable microphone →</button>
      `;
      rebuttalEl.querySelector("#enable-mic-btn")?.addEventListener("click", openMicPermissionPage);
    } else {
      rebuttalEl.innerHTML = `
        <div class="verdict-title">${RETRY_SVG}<span>Mic unavailable</span></div>
        <p class="verdict-body">Check your microphone or use the typed box above. (${escapeHtml(err?.message || err)})</p>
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
  if (!amountPaise) return;
  const durationMs = Number(pauseDurationSelect?.value) || Ledger.PAUSE_DURATION_MS;
  const label = pauseDurationSelect?.selectedOptions?.[0]?.textContent || "2h";
  chrome.runtime.sendMessage(
    {
      type: "RECORD_SAVING",
      kind: "freeze",
      cartId: last.cartId,
      amountPaise,
      durationMs,
      merchant: last.merchant,
      source: last.source || "live_merchant",
      note: `Voluntary ${label} pause (${formatPaise(amountPaise)})`,
    },
    (resp) => {
      if (chrome.runtime.lastError || !resp?.ok) return;
      refresh();
    },
  );
}

function cancelRecording() {
  if (mediaRecorder) {
    mediaRecorder.onstop = null;
    mediaRecorder.ondataavailable = null;
    mediaRecorder.onerror = null;
  }
  cleanupMicStream();
  setMicIdle();
}

// Drawers: Ask RukPay, Scan a Bill & Sarvam Toolkit (all 11 tools)
const SARVAM_TOOLKIT = [
  {
    stage: "01 · Plan before shopping",
    items: [
      { id: "dictate", name: "Dictate", desc: "Speak or type a Hinglish shopping list & budget", cta: "Open Plan", action: "plan" },
    ],
  },
  {
    stage: "02 · At checkout",
    items: [
      { id: "sarvam_105b", name: "Sarvam 105B", desc: "Plain-English fee breakdown & Ask RukPay Q&A", cta: "Ask / Explain", action: "ask" },
      { id: "prism", name: "Sarvam Prism", desc: "Purchase risk score & pause recommendation", cta: "Open Shield", action: "shield" },
      { id: "translate", name: "Translate / Mayura", desc: "Number-locked translation in 10 Indian languages", cta: "Open Shield", action: "shield_translate" },
    ],
  },
  {
    stage: "03 · Scan & verify receipts",
    items: [
      { id: "document_ai", name: "Document AI", desc: "Read screenshots, receipts & PDFs into exact math", cta: "Scan bill", action: "scan" },
      { id: "token_factory", name: "Token Factory (gemma4)", desc: "Independent vision cross-check against Document AI", cta: "Upload image", action: "scan" },
    ],
  },
  {
    stage: "04 · Talk live",
    items: [
      { id: "saaras", name: "Saaras v4", desc: "Streaming Hinglish & 11-locale voice transcription", cta: "Open Voice", action: "voice" },
      { id: "bulbul", name: "Bulbul v4-flash", desc: "Spoken alerts & live voice replies (offscreen audio)", cta: "Open Voice", action: "voice" },
      { id: "voice_agents", name: "Voice Agents (Samvaad)", desc: "Isolated read-only session & 5 verification tools", cta: "Open Samvaad", action: "samvaad" },
    ],
  },
  {
    stage: "05 · Weekly review",
    items: [
      { id: "cowork", name: "Cowork (Managed Agents)", desc: "Minimal 7-day spending plan from aggregate totals", cta: "Open plan", action: "cowork" },
      { id: "content_studio", name: "Content Studio (Dubbing)", desc: "Free recap script & opt-in dubbed audio job", cta: "Open recap", action: "content_studio" },
    ],
  },
];

function toolStatusMeta(product, offline) {
  if (offline) return { label: "Offline", cls: "is-off" };
  if (!product) return { label: "Unknown", cls: "is-warn" };
  if (product.configured) {
    return product.status === "CONFIGURED"
      ? { label: "Configured", cls: "is-ok" }
      : { label: "Ready", cls: "is-ok" };
  }
  return { label: "Needs ID", cls: "is-warn" };
}

function runToolkitAction(action) {
  closeAllDrawers();
  if (action === "plan") {
    switchView("plan");
    setTimeout(() => planTextInput?.focus(), 60);
  } else if (action === "ask") {
    openOverlayDrawer("ask");
  } else if (action === "shield" || action === "shield_translate") {
    switchView("shield");
    if (action === "shield_translate") {
      const tBtn = document.getElementById("translate-btn");
      if (tBtn && !tBtn.closest(".hidden")) {
        tBtn.scrollIntoView({ behavior: "smooth", block: "center" });
        tBtn.focus();
      } else if (hintEl) {
        hintEl.textContent = "Open any store cart (or sample checkout) to translate its breakdown.";
      }
    }
  } else if (action === "scan") {
    openOverlayDrawer("scan");
    setScanTab("upload");
  } else if (action === "voice") {
    switchView("voice");
  } else if (action === "samvaad") {
    switchView("voice");
    const det = document.getElementById("va-details");
    if (det) {
      det.open = true;
      setTimeout(() => det.scrollIntoView({ behavior: "smooth", block: "start" }), 60);
    }
  } else if (action === "cowork" || action === "content_studio") {
    switchView("insights");
    setInsightsSubTab("summary");
    const el = document.getElementById(action === "cowork" ? "cw-section" : "cs-section");
    if (el) setTimeout(() => el.scrollIntoView({ behavior: "smooth", block: "start" }), 60);
  }
}

function renderToolsDrawer() {
  if (!toolsListEl) return;
  toolsListEl.replaceChildren();
  const products = lastCapabilities?.products || [];
  const offline = !lastCapabilities;
  const byId = Object.fromEntries(products.map((p) => [p.id, p]));
  const readyCount = products.filter((p) => p.configured).length;
  if (toolsSummaryEl) {
    toolsSummaryEl.textContent = offline
      ? "Backend offline — wait a few seconds if waking up, or check API URL in Settings."
      : `${readyCount} of 11 Sarvam tools connected · Read-only, consent-gated.`;
  }
  if (stToolsBtn) {
    stToolsBtn.textContent = offline ? "Offline · View →" : `${readyCount}/11 ready →`;
  }

  for (const group of SARVAM_TOOLKIT) {
    const sec = makeEl("div", "tk-group");
    sec.appendChild(makeEl("div", "tk-stage", group.stage));
    for (const item of group.items) {
      const meta = toolStatusMeta(byId[item.id], offline);
      const row = makeEl("div", "tk-row");
      const info = makeEl("div", "tk-info");
      const top = makeEl("div", "tk-name-line");
      top.appendChild(makeEl("span", "tk-name", item.name));
      const badge = makeEl("span", `tk-badge ${meta.cls}`);
      badge.appendChild(makeEl("span", "tk-dot"));
      badge.appendChild(document.createTextNode(meta.label));
      top.appendChild(badge);
      info.appendChild(top);
      info.appendChild(makeEl("p", "tk-desc", item.desc));
      const btn = makeEl("button", "tk-btn", item.cta);
      btn.type = "button";
      btn.addEventListener("click", () => runToolkitAction(item.action));
      row.appendChild(info);
      row.appendChild(btn);
      sec.appendChild(row);
    }
    toolsListEl.appendChild(sec);
  }
}

function openOverlayDrawer(name) {
  statusDrawer?.classList.add("hidden");
  connBadge?.setAttribute("aria-expanded", "false");
  drawerAsk.classList.toggle("hidden", name !== "ask");
  drawerScan.classList.toggle("hidden", name !== "scan");
  drawerTools?.classList.toggle("hidden", name !== "tools");
  if (name === "ask") {
    const last = currentState?.lastIntercept;
    askContextPill.textContent = isCartFresh(last)
      ? `Grounded in ${last.merchant} bill (${formatPaise(last.raw?.total ?? last.breakdown?.total_before_paise ?? 0)}).`
      : "No active cart detected — general spending answers only.";
    setTimeout(() => askInput?.focus(), 40);
  } else if (name === "tools") {
    renderToolsDrawer();
    syncServerCapabilities();
  }
}

function closeAllDrawers() {
  drawerAsk.classList.add("hidden");
  drawerScan.classList.add("hidden");
  drawerTools?.classList.add("hidden");
}

function setScanTab(which) {
  const isUpload = which === "upload";
  scanTabUpload.classList.toggle("is-active", isUpload);
  scanTabManual.classList.toggle("is-active", !isUpload);
  scanPanelUpload.classList.toggle("hidden", !isUpload);
  scanPanelManual.classList.toggle("hidden", isUpload);
}

function appendAskMsg(role, text) {
  const div = document.createElement("div");
  div.className = `ask-msg ${role}`;
  div.textContent = text;
  askMessages.appendChild(div);
  askMessages.scrollTop = askMessages.scrollHeight;
}

askForm?.addEventListener("submit", async (e) => {
  e.preventDefault();
  const q = askInput.value.trim();
  if (q.length < 2) return;
  askInput.value = "";
  appendAskMsg("user", q);
  askSendBtn.disabled = true;
  askSendBtn.textContent = "…";
  const last = currentState?.lastIntercept;
  const fresh = isCartFresh(last);
  try {
    const payload = {
      question: q,
      merchant: fresh ? last.merchant : null,
      fees: fresh
        ? (last.fees || []).map(({ target: _t, ...f }) => ({
            label: f.label,
            amount_paise: f.amount_paise,
            category: f.category,
            selection_state: f.selection_state,
            selected: f.active ?? f.selected ?? true,
            removable: Boolean(f.removable),
          }))
        : [],
      subtotal_paise: fresh ? last.raw?.subtotal ?? last.breakdown?.items_subtotal_paise ?? null : null,
      total_paise: fresh ? last.raw?.total ?? last.breakdown?.total_before_paise ?? null : null,
      budget_limit_paise: getEffectiveBudgetPaise(),
      language_code: langSelect.value || "hi-IN",
      include_audio: false,
      history: askHistory.slice(-4),
    };
    const data = await ApiClient.ask(currentState?.apiBase, payload);
    askHistory.push({ role: "user", content: q }, { role: "assistant", content: data.answer });
    appendAskMsg("bot", data.answer);
  } catch (err) {
    appendAskMsg("bot", `Unavailable right now: ${err.message}`);
  } finally {
    askSendBtn.disabled = false;
    askSendBtn.textContent = "Ask";
  }
});

document.querySelectorAll("[data-prompt]").forEach((btn) => {
  btn.addEventListener("click", () => {
    askInput.value = btn.dataset.prompt;
    askForm.requestSubmit();
  });
});

document.querySelectorAll("[data-close-drawer]").forEach((btn) => {
  btn.addEventListener("click", closeAllDrawers);
});

scanTabUpload?.addEventListener("click", () => setScanTab("upload"));
scanTabManual?.addEventListener("click", () => setScanTab("manual"));

function syncExtractBtn() {
  billExtractBtn.disabled = !(billFileInput?.files?.length && billConsent?.checked);
}
billFileInput?.addEventListener("change", () => {
  const f = billFileInput.files?.[0];
  billPreview.innerHTML = "";
  billPreview.classList.add("hidden");
  if (f) {
    billFileLabel.textContent = `${f.name} (${Math.round(f.size / 1024)} KB)`;
    if (f.type.startsWith("image/")) {
      const url = URL.createObjectURL(f);
      const img = document.createElement("img");
      img.src = url;
      img.alt = "Bill preview";
      img.onload = () => URL.revokeObjectURL(url);
      billPreview.appendChild(img);
      billPreview.classList.remove("hidden");
    }
  } else {
    billFileLabel.textContent = "Choose receipt, screenshot or PDF (max 10 MB)";
  }
  syncExtractBtn();
});
billConsent?.addEventListener("change", syncExtractBtn);

function renderScanDraft(draft, sourceLabel) {
  lastScannedDraft = draft;
  const bd = draft.breakdown || {};
  const uncHtml = (draft.uncertainty || []).length
    ? `<ul class="uncertainty-list">${draft.uncertainty.map((u) => `<li>${escapeHtml(u)}</li>`).join("")}</ul>`
    : "";
  const itemsText = (draft.items || []).map((i) => `${i.name} × ${i.qty}: ${formatPaise(i.price_paise)}`).join(" · ");
  billScanResult.innerHTML = `
    <div class="state-card-head">
      <strong>${escapeHtml(draft.merchant || "Bill")}</strong>
      <span class="state-pill ${draft.arithmetic_ok ? "ok" : "warn"}">${draft.arithmetic_ok ? "Math verified" : "Check lines"}</span>
    </div>
    <div class="entry"><span>Items subtotal</span><b>${formatPaise(bd.items_subtotal_paise || 0)}</b></div>
    <div class="entry"><span>Mandatory &amp; taxes</span><b>${formatPaise((bd.required_charges_paise || 0) + (bd.taxes_paise || 0))}</b></div>
    <div class="entry"><span>Optional extras</span><b>${formatPaise(bd.optional_selected_paise || 0)}</b></div>
    ${bd.discounts_paise ? `<div class="entry"><span>Discounts</span><b>−${formatPaise(bd.discounts_paise)}</b></div>` : ""}
    ${bd.unclassified_diff_paise ? `<div class="entry"><span>Difference</span><b>${formatPaise(bd.unclassified_diff_paise)}</b></div>` : ""}
    <div class="entry" style="border-top:1px solid var(--rule);margin-top:4px;padding-top:6px;"><strong>Final total</strong><strong>${formatPaise(bd.total_before_paise || 0)}</strong></div>
    ${itemsText ? `<p class="fine" style="margin:6px 0 0;">Items: ${escapeHtml(itemsText)}</p>` : ""}
    ${uncHtml}
    <p class="fine" style="margin:6px 0 0;">Source: ${escapeHtml(sourceLabel)}</p>
    <button type="button" id="bill-explain-btn" class="flat-btn" style="margin-top:8px;height:34px;width:100%;">Explain with Sarvam AI</button>
    <button type="button" id="bill-second-opinion-btn" class="flat-btn" style="margin-top:6px;height:34px;width:100%;" ${billFileInput?.files?.[0]?.type?.startsWith("image/") ? "" : "disabled"}>Verify with Token Factory (gemma4)</button>
    <div id="bill-verify-out" class="verify-table hidden" role="status"></div>
    <div id="bill-explain-out" class="fine" role="status"></div>
  `;
  billScanResult.classList.remove("hidden");
  document.getElementById("bill-second-opinion-btn")?.addEventListener("click", async () => {
    const f = billFileInput?.files?.[0];
    const vOut = document.getElementById("bill-verify-out");
    if (!f || !billConsent.checked) {
      vOut.classList.remove("hidden");
      vOut.textContent = "Attach a PNG/JPEG/WEBP bill screenshot and check consent above.";
      return;
    }
    vOut.classList.remove("hidden");
    vOut.textContent = "Running independent Token Factory (gemma4) check…";
    try {
      const fd = new FormData();
      fd.append("file", f);
      fd.append("consent", "true");
      fd.append("doc_ai_draft_json", JSON.stringify(draft));
      const res = await ApiClient.verifyBillSecondOpinion(currentState?.apiBase, fd);
      const cmp = res.comparison;
      if (!cmp) {
        vOut.textContent = `Extracted with ${res.model}. No Document AI baseline to diff.`;
        return;
      }
      const rows = cmp.comparisons
        .map((c) => {
          const badge = c.status === "matches" ? "ok" : c.status === "review_required" ? "warn" : "";
          const label = c.status === "matches" ? "Match" : c.status === "review_required" ? "Review" : "N/A";
          return `<div class="verify-row"><span>${escapeHtml(c.label)}</span><span class="state-pill ${badge}">${label}</span></div>`;
        })
        .join("");
      vOut.innerHTML = `<div style="font-weight:700;margin-bottom:4px;">Second opinion (${escapeHtml(res.model)}) — ${escapeHtml(cmp.overall_status.replaceAll("_", " "))}</div>${rows}<p class="fine" style="margin:4px 0 0;">${escapeHtml(cmp.disclaimer)}</p>`;
    } catch (err) {
      vOut.textContent = `Token Factory unavailable: ${err.message}`;
    }
  });
  document.getElementById("bill-explain-btn")?.addEventListener("click", async () => {
    const out = document.getElementById("bill-explain-out");
    out.textContent = "Explaining…";
    try {
      const res = await ApiClient.explainBill(currentState?.apiBase, {
        merchant: draft.merchant || "Scanned Bill",
        items: draft.items || [],
        fees: draft.fees || [],
        subtotal_paise: draft.stated_subtotal_paise,
        total_paise: draft.stated_total_paise,
        budget_limit_paise: getEffectiveBudgetPaise(),
        language_code: langSelect.value || "hi-IN",
        include_audio: true,
      });
      out.textContent = res.analysis?.voice_script || res.summary_text || res.ai_error || "Done.";
      if (res.audio?.audio_base64) registerAudio(res.audio, { autoPlay: autoPlayAudio });
    } catch (err) {
      out.textContent = `AI unavailable: ${err.message}. Local breakdown above is exact.`;
    }
  });
}

billExtractBtn?.addEventListener("click", async () => {
  const f = billFileInput.files?.[0];
  if (!f || !billConsent.checked) return;
  billExtractBtn.disabled = true;
  billScanStatus.textContent = "Uploading & parsing with Sarvam Document AI…";
  billScanResult.classList.add("hidden");
  try {
    const fd = new FormData();
    fd.append("file", f);
    fd.append("consent", "true");
    fd.append("language_code", langSelect.value || "en-IN");
    const res = await ApiClient.scanBill(currentState?.apiBase, fd);
    billScanStatus.textContent = `Parsed with ${res.model}. File was not retained.`;
    renderScanDraft(res.draft, res.model || "Sarvam Document AI");
  } catch (err) {
    billScanStatus.textContent = `Document AI unavailable: ${err.message}. You can use Manual entry instead.`;
  } finally {
    syncExtractBtn();
  }
});

manCalcBtn?.addEventListener("click", () => {
  const toP = (id) => Math.max(0, Math.round((Number(document.getElementById(id).value) || 0) * 100));
  const merchant = document.getElementById("man-merchant").value.trim() || "Manual Bill";
  const sub = toP("man-subtotal");
  const mand = toP("man-mandatory");
  const opt = toP("man-optional");
  const disc = toP("man-discount");
  const rawTotal = document.getElementById("man-total").value.trim();
  const total = rawTotal === "" ? Math.max(0, sub + mand + opt - disc) : toP("man-total");
  const expected = sub + mand + opt - disc;
  const diff = total - expected;
  const uncertainty = diff !== 0 ? [`Entered total differs from lines by ${formatPaise(Math.abs(diff))}.`] : [];
  renderScanDraft(
    {
      merchant,
      items: [],
      fees: [
        ...(mand ? [{ label: "Mandatory fees & taxes", amount_paise: mand, category: "required_charge", selected: true, removable: false }] : []),
        ...(opt ? [{ label: "Optional extras", amount_paise: opt, category: "optional_addon", selection_state: "default_selected", selected: true, removable: true }] : []),
        ...(disc ? [{ label: "Discount", amount_paise: -disc, category: "discount", selected: true, removable: false }] : []),
      ],
      stated_subtotal_paise: sub,
      stated_total_paise: total,
      arithmetic_ok: diff === 0,
      uncertainty,
      breakdown: {
        items_subtotal_paise: sub,
        required_charges_paise: mand,
        taxes_paise: 0,
        optional_selected_paise: opt,
        discounts_paise: disc,
        unclassified_diff_paise: diff,
        total_before_paise: total,
      },
    },
    "Manual local calculation",
  );
  billScanStatus.textContent = "Calculated locally in integer paise.";
});

// Event bindings
connBadge.addEventListener("click", () => {
  const open = statusDrawer.classList.toggle("hidden") === false;
  connBadge.setAttribute("aria-expanded", String(open));
  if (open) updateStatusDrawer();
});

document.getElementById("cancel-mic").onclick = cancelRecording;
window.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    if (!drawerAsk.classList.contains("hidden") || !drawerScan.classList.contains("hidden")) closeAllDrawers();
    else if (isRecording) cancelRecording();
  }
});

tabShieldBtn.addEventListener("click", () => switchView("shield"));
tabPlanBtn?.addEventListener("click", () => switchView("plan"));
tabVoiceBtn?.addEventListener("click", () => switchView("voice"));
tabInsightsBtn.addEventListener("click", () => {
  switchView("insights");
  refresh();
});
insightsSubSummary?.addEventListener("click", () => setInsightsSubTab("summary"));
insightsSubActivity?.addEventListener("click", () => setInsightsSubTab("activity"));

// ---- v0.5.0: Server capabilities sync (honest per-product status) ----
async function syncServerCapabilities() {
  try {
    const caps = await ApiClient.capabilities(currentState?.apiBase || "https://rukpay.onrender.com");
    lastCapabilities = caps;
    const va = (caps.products || []).find((p) => p.id === "voice_agents");
    const cw = (caps.products || []).find((p) => p.id === "cowork");
    const vaPill = document.getElementById("va-status-pill");
    const vaNote = document.getElementById("va-access-note");
    const vaText = va?.configured ? "Configured" : "Needs ID";
    const vaCls = `state-pill ${va?.configured ? "ok" : "warn"}`;
    if (vaPill) {
      vaPill.textContent = vaText;
      vaPill.className = vaCls;
    }
    if (vaSummaryPill) {
      vaSummaryPill.textContent = vaText;
      vaSummaryPill.className = vaCls;
    }
    if (vaNote && va?.note) vaNote.textContent = va.note;
    const cwPill = document.getElementById("cw-status-pill");
    if (cwPill) {
      cwPill.textContent = cw?.configured ? "Configured" : "Agent ID needed";
      cwPill.className = `state-pill ${cw?.configured ? "ok" : "warn"}`;
    }
    renderToolsDrawer();
  } catch {
    lastCapabilities = null;
    const vaPill = document.getElementById("va-status-pill");
    if (vaPill) { vaPill.textContent = "Server offline"; vaPill.className = "state-pill warn"; }
    if (vaSummaryPill) { vaSummaryPill.textContent = "Offline"; vaSummaryPill.className = "state-pill warn"; }
    const cwPill = document.getElementById("cw-status-pill");
    if (cwPill) { cwPill.textContent = "Server offline"; cwPill.className = "state-pill warn"; }
    renderToolsDrawer();
  }
}

// ---- Product 8: Dictate Shopping List Planner ----
let planItems = [];
let dictateRec = null;
let dictateStream = null;
let dictateChunks = [];
const planListEl = document.getElementById("plan-items-list");
const planTextInput = document.getElementById("plan-text-input");
const planStatusEl = document.getElementById("plan-status");
const planBudgetBox = document.getElementById("plan-budget-proposal");
const dictateBtn = document.getElementById("dictate-record-btn");
const dictateCancelBtn = document.getElementById("dictate-cancel-btn");

async function loadPlanItems() {
  try {
    const d = await chrome.storage.local.get(["shoppingList", "purchaseIntention"]);
    if (Array.isArray(d.shoppingList)) planItems = d.shoppingList;
    const intentEl = document.getElementById("plan-intention-input");
    if (intentEl && typeof d.purchaseIntention === "string") intentEl.value = d.purchaseIntention;
  } catch {}
  renderPlanItems();
}
function savePlanItems() {
  chrome.storage?.local?.set({ shoppingList: planItems }).catch?.(() => {});
  renderPlanItems();
}
function renderPlanItems() {
  if (!planListEl) return;
  if (!planItems.length) {
    planListEl.innerHTML = `<p class="muted-line">No shopping items yet. Dictate or type above to plan before shopping.</p>`;
    return;
  }
  planListEl.innerHTML = planItems
    .map(
      (it, idx) => `<div class="plan-item ${it.done ? "done" : ""}">
        <label><input type="checkbox" data-plan-toggle="${idx}" ${it.done ? "checked" : ""}><span>${escapeHtml(it.name)}</span></label>
        <button type="button" class="remove-item-btn" data-plan-del="${idx}" aria-label="Remove ${escapeHtml(it.name)}">✕</button>
      </div>`,
    )
    .join("");
}
planListEl?.addEventListener("change", (e) => {
  const cb = e.target.closest("[data-plan-toggle]");
  if (!cb) return;
  const idx = Number(cb.dataset.planToggle);
  if (planItems[idx]) { planItems[idx].done = cb.checked; savePlanItems(); }
});
planListEl?.addEventListener("click", (e) => {
  const del = e.target.closest("[data-plan-del]");
  if (!del) return;
  planItems.splice(Number(del.dataset.planDel), 1);
  savePlanItems();
});
document.getElementById("plan-clear-done-btn")?.addEventListener("click", () => {
  planItems = planItems.filter((it) => !it.done);
  savePlanItems();
});
document.getElementById("plan-intention-input")?.addEventListener("change", (e) => {
  chrome.storage?.local?.set({ purchaseIntention: e.target.value.trim().slice(0, 250) }).catch?.(() => {});
});
function applyShoppingListResult(res) {
  const list = res.shopping_list || {};
  const added = list.items || [];
  for (const it of added) {
    if (!planItems.some((p) => p.name.toLowerCase() === it.name.toLowerCase())) {
      planItems.push({ id: it.id || crypto.randomUUID(), name: it.name, done: false });
    }
  }
  savePlanItems();
  if (list.proposed_budget_paise) {
    planBudgetBox.classList.remove("hidden");
    planBudgetBox.innerHTML = `
      <div style="font-weight:700;margin-bottom:4px;">Suggested budget: ${formatPaise(list.proposed_budget_paise)}</div>
      <p class="fine" style="margin:0 0 8px;">Confirm to update your saved shopping budget (never changed automatically).</p>
      <div class="quick-actions" style="margin:0;">
        <button type="button" id="plan-confirm-budget" class="flat-btn" style="height:34px;">Set ${formatPaise(list.proposed_budget_paise)}</button>
        <button type="button" id="plan-dismiss-budget" class="flat-btn" style="height:34px;">Dismiss</button>
      </div>`;
    document.getElementById("plan-confirm-budget")?.addEventListener("click", () => {
      chrome.runtime?.sendMessage?.({ type: "SET_PREFS", budgetLimitPaise: list.proposed_budget_paise }, refresh);
      planBudgetBox.classList.add("hidden");
      planStatusEl.textContent = `Budget updated to ${formatPaise(list.proposed_budget_paise)}.`;
    });
    document.getElementById("plan-dismiss-budget")?.addEventListener("click", () => planBudgetBox.classList.add("hidden"));
  }
  planStatusEl.textContent = added.length
    ? `Added ${added.length} item(s) (${res.source === "dictate_api" ? "Sarvam Dictate" : "local parse"}).`
    : "No items recognised — edit your note and retry.";
}
document.getElementById("plan-parse-btn")?.addEventListener("click", async () => {
  const txt = planTextInput?.value?.trim();
  if (!txt) return;
  planStatusEl.textContent = "Parsing…";
  try {
    const fd = new FormData();
    fd.append("text_fallback", txt);
    const res = await ApiClient.dictateShoppingList(currentState?.apiBase, fd);
    applyShoppingListResult(res);
    planTextInput.value = "";
  } catch (err) {
    planStatusEl.textContent = `Parse unavailable: ${err.message}`;
  }
});
function stopDictateTracks() {
  if (dictateStream) { dictateStream.getTracks().forEach((t) => t.stop()); dictateStream = null; }
  dictateRec = null;
  if (dictateCancelBtn) dictateCancelBtn.hidden = true;
  if (dictateBtn) dictateBtn.textContent = "Dictate shopping list";
}
dictateCancelBtn?.addEventListener("click", () => {
  if (dictateRec) { dictateRec.onstop = null; dictateRec.stop(); }
  stopDictateTracks();
  planStatusEl.textContent = "Recording cancelled.";
});
dictateBtn?.addEventListener("click", async () => {
  if (dictateRec && dictateRec.state === "recording") { dictateRec.stop(); return; }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    dictateStream = stream;
    dictateChunks = [];
    dictateRec = new MediaRecorder(stream);
    dictateRec.ondataavailable = (e) => { if (e.data?.size) dictateChunks.push(e.data); };
    dictateRec.onstop = async () => {
      const blob = new Blob(dictateChunks, { type: "audio/webm" });
      stopDictateTracks();
      if (!blob.size) return;
      planStatusEl.textContent = "Polishing with Sarvam Dictate…";
      try {
        const fd = new FormData();
        fd.append("audio", blob, "list.webm");
        fd.append("language_code", langSelect.value || "auto");
        fd.append("mode", "codemix");
        const res = await ApiClient.dictateShoppingList(currentState?.apiBase, fd);
        if (res.dictate?.text) planTextInput.value = res.dictate.text;
        applyShoppingListResult(res);
      } catch (err) {
        planStatusEl.textContent = `Dictate unavailable: ${err.message}. Use typed input above.`;
      }
    };
    dictateRec.start();
    dictateBtn.textContent = "Stop & parse";
    if (dictateCancelBtn) dictateCancelBtn.hidden = false;
    planStatusEl.textContent = "Listening… speak items and budget (up to 30s).";
  } catch (err) {
    stopDictateTracks();
    const planMicBtn = document.getElementById("plan-enable-mic-btn");
    if (isMicPermissionError(err)) {
      planStatusEl.textContent = "Microphone permission needed — allow it once in a tab, or type above.";
      planMicBtn?.classList.remove("hidden");
    } else {
      planStatusEl.textContent = `Microphone unavailable (${err?.message || err}). Use typed input above.`;
      planMicBtn?.classList.add("hidden");
    }
  }
});
document.getElementById("plan-enable-mic-btn")?.addEventListener("click", openMicPermissionPage);

// ---- Product 9: Voice Agents (isolated read-only session & tools) ----
let vaSession = null;
const vaConsent = document.getElementById("va-consent");
const vaStartBtn = document.getElementById("va-start-btn");
const vaEndBtn = document.getElementById("va-end-btn");
const vaOut = document.getElementById("va-session-out");
const vaToolsPanel = document.getElementById("va-tools-panel");
const vaToolOut = document.getElementById("va-tool-result");
vaConsent?.addEventListener("change", () => { if (vaStartBtn) vaStartBtn.disabled = !vaConsent.checked || Boolean(vaSession); });
vaStartBtn?.addEventListener("click", async () => {
  vaOut.textContent = "Creating isolated session…";
  const last = currentState?.lastIntercept;
  const fresh = isCartFresh(last);
  try {
    const res = await ApiClient.createVoiceSession(currentState?.apiBase, {
      consent: true,
      merchant: fresh ? last.merchant : null,
      fees: fresh ? (last.fees || []).map(({ target: _t, ...f }) => f) : [],
      subtotal_paise: fresh ? last.raw?.subtotal ?? last.breakdown?.items_subtotal_paise ?? null : null,
      total_paise: fresh ? last.raw?.total ?? last.breakdown?.total_before_paise ?? null : null,
      budget_limit_paise: getEffectiveBudgetPaise(),
      daily_limit_paise: currentState?.dailyLimitPaise ?? null,
      weekly_limit_paise: currentState?.weeklyLimitPaise ?? null,
      spending_summary: {
        ...(currentSummary || {}),
        live_verified_saved_paise: currentTotals?.liveVerifiedSavedPaise || 0,
        active_paused_paise: currentTotals?.activePausedPaise || 0,
      },
    });
    vaSession = res;
    vaStartBtn.disabled = true;
    vaEndBtn.disabled = false;
    vaToolsPanel.classList.remove("hidden");
    vaOut.textContent = `Session active (${res.session_id}). Bearer-isolated read-only tools ready.`;
  } catch (err) {
    vaOut.textContent = `Session error: ${err.message}`;
  }
});
vaEndBtn?.addEventListener("click", async () => {
  if (!vaSession) return;
  try { await ApiClient.endVoiceSession(currentState?.apiBase, vaSession.session_id, vaSession.session_token); } catch {}
  vaSession = null;
  vaEndBtn.disabled = true;
  vaStartBtn.disabled = !vaConsent.checked;
  vaToolsPanel.classList.add("hidden");
  vaToolOut.classList.add("hidden");
  vaOut.textContent = "Session ended and context cleared.";
});
document.querySelectorAll("[data-va-tool]").forEach((btn) => {
  btn.addEventListener("click", async () => {
    if (!vaSession) return;
    try {
      const data = await ApiClient.callVoiceTool(currentState?.apiBase, vaSession.session_id, btn.dataset.vaTool, vaSession.session_token);
      vaToolOut.textContent = JSON.stringify(data, null, 2);
      vaToolOut.classList.remove("hidden");
    } catch (err) {
      vaToolOut.textContent = `Tool error: ${err.message}`;
      vaToolOut.classList.remove("hidden");
    }
  });
});
document.querySelectorAll("[data-open-ask-inline]").forEach((btn) => {
  btn.addEventListener("click", () => openOverlayDrawer("ask"));
});

// ---- Product 11: Cowork weekly plan & Product 10: Content Studio recap ----
let activeCoworkJobId = null;
const cwConsent = document.getElementById("cw-consent");
const cwGenBtn = document.getElementById("cw-generate-btn");
const cwCancelBtn = document.getElementById("cw-cancel-btn");
const cwOut = document.getElementById("cw-output");
function currentAggregateSummary() {
  return {
    ...(currentSummary || {}),
    live_verified_saved_paise: currentTotals?.liveVerifiedSavedPaise || 0,
    active_paused_paise: currentTotals?.activePausedPaise || 0,
    weekly_limit_paise: currentState?.weeklyLimitPaise ?? null,
  };
}
cwConsent?.addEventListener("change", () => { if (cwGenBtn) cwGenBtn.disabled = !cwConsent.checked; });
function makeEl(tag, className, text) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text != null) el.textContent = text;
  return el;
}

function renderCoworkPlan(container, plan, fallbackText) {
  if (!container) return;
  container.replaceChildren();
  if (!plan || typeof plan !== "object") {
    const clean = String(fallbackText || "").replace(/\*\*/g, "").trim();
    if (!clean) return;
    const card = makeEl("div", "cw-card");
    card.appendChild(makeEl("p", "cw-headline", clean));
    container.appendChild(card);
    return;
  }

  const card = makeEl("div", "cw-card");

  if (plan.headline) {
    card.appendChild(makeEl("p", "cw-headline", plan.headline));
  }

  if (Array.isArray(plan.stats) && plan.stats.length) {
    const grid = makeEl("div", "cw-kpi-grid");
    for (const s of plan.stats.slice(0, 4)) {
      const tile = makeEl("div", `cw-kpi cw-kpi-${s.tone || "default"}`);
      tile.appendChild(makeEl("span", "cw-kpi-label", s.label || ""));
      tile.appendChild(makeEl("span", "cw-kpi-value", s.value || "—"));
      if (s.sub) tile.appendChild(makeEl("span", "cw-kpi-sub", s.sub));
      grid.appendChild(tile);
    }
    card.appendChild(grid);
  }

  if (Array.isArray(plan.merchants) && plan.merchants.length) {
    const mWrap = makeEl("div", "cw-merchants");
    mWrap.appendChild(makeEl("div", "cw-sec-label", "Spend split"));
    for (const m of plan.merchants.slice(0, 3)) {
      const row = makeEl("div", "cw-m-row");
      const meta = makeEl("div", "cw-m-meta");
      meta.appendChild(makeEl("span", "cw-m-name", m.name || ""));
      meta.appendChild(makeEl("span", "cw-m-val", `${m.amount || ""} · ${Number(m.pct || 0)}%`));
      const track = makeEl("div", "cw-m-track");
      const fill = makeEl("div", "cw-m-fill");
      fill.style.width = `${Math.max(4, Math.min(100, Number(m.pct || 0)))}%`;
      track.appendChild(fill);
      row.appendChild(meta);
      row.appendChild(track);
      mWrap.appendChild(row);
    }
    card.appendChild(mWrap);
  }

  if (Array.isArray(plan.findings) && plan.findings.length) {
    const sec = makeEl("div", "cw-sec");
    sec.appendChild(makeEl("div", "cw-sec-label", "Key takeaways"));
    const ul = makeEl("ul", "cw-bullets");
    for (const item of plan.findings.slice(0, 3)) {
      ul.appendChild(makeEl("li", "", item));
    }
    sec.appendChild(ul);
    card.appendChild(sec);
  }

  if (Array.isArray(plan.actions) && plan.actions.length) {
    const sec = makeEl("div", "cw-sec");
    sec.appendChild(makeEl("div", "cw-sec-label", "Next steps"));
    const ol = makeEl("ol", "cw-actions");
    plan.actions.slice(0, 3).forEach((item, idx) => {
      const li = makeEl("li", "cw-action-item");
      li.appendChild(makeEl("span", "cw-action-num", String(idx + 1)));
      li.appendChild(makeEl("span", "cw-action-txt", item));
      ol.appendChild(li);
    });
    sec.appendChild(ol);
    card.appendChild(sec);
  }

  if (plan.next_goal) {
    const goal = makeEl("div", "cw-goal");
    goal.appendChild(makeEl("span", "cw-goal-tag", "Goal"));
    goal.appendChild(makeEl("span", "cw-goal-txt", plan.next_goal));
    card.appendChild(goal);
  }

  if (plan.data_note) {
    card.appendChild(makeEl("p", "cw-note", plan.data_note));
  }

  container.appendChild(card);
}

cwGenBtn?.addEventListener("click", async () => {
  cwGenBtn.disabled = true;
  cwCancelBtn.disabled = false;
  cwOut.replaceChildren(makeEl("div", "cw-status", "Building your 7-day plan…"));
  try {
    const res = await ApiClient.coworkWeeklyPlan(currentState?.apiBase, {
      summary: currentAggregateSummary(),
      consent: true,
      language_code: langSelect.value || "en-IN",
    });
    activeCoworkJobId = res.job_id;
    renderCoworkPlan(cwOut, res.plan, res.report || `Status: ${res.status}`);
  } catch (err) {
    cwOut.replaceChildren(makeEl("div", "cw-status cw-status-err", `Cowork unavailable: ${err.message}`));
  } finally {
    cwCancelBtn.disabled = true;
    cwGenBtn.disabled = !cwConsent.checked;
  }
});
cwCancelBtn?.addEventListener("click", async () => {
  if (!activeCoworkJobId) return;
  try { await ApiClient.coworkCancelJob(currentState?.apiBase, activeCoworkJobId); } catch {}
  cwOut.replaceChildren(makeEl("div", "cw-status", "Cancelled."));
  cwCancelBtn.disabled = true;
});

const csConsent = document.getElementById("cs-consent");
const csPreviewBtn = document.getElementById("cs-preview-btn");
const csGenBtn = document.getElementById("cs-generate-btn");
const csOut = document.getElementById("cs-output");
csConsent?.addEventListener("change", () => { if (csGenBtn) csGenBtn.disabled = !csConsent.checked; });
csPreviewBtn?.addEventListener("click", async () => {
  csOut.textContent = "Building preview script…";
  try {
    const res = await ApiClient.contentStudioRecap(currentState?.apiBase, {
      summary: currentAggregateSummary(),
      source_language_code: "en-IN",
      target_language_codes: [langSelect.value || "hi-IN"],
      generate_media: false,
      consent: false,
    });
    csOut.textContent = `Preview (no credits spent): ${res.script?.script || ""}`;
  } catch (err) {
    csOut.textContent = `Preview unavailable: ${err.message}`;
  }
});
csGenBtn?.addEventListener("click", async () => {
  if (!csConsent.checked) return;
  csGenBtn.disabled = true;
  csOut.textContent = "Starting Content Studio dubbing job…";
  try {
    const res = await ApiClient.contentStudioRecap(currentState?.apiBase, {
      summary: currentAggregateSummary(),
      source_language_code: "en-IN",
      target_language_codes: [langSelect.value || "hi-IN"],
      generate_media: true,
      consent: true,
    });
    csOut.textContent = `Dubbing job started: ${res.job?.job_id} (${res.job?.status}). Review financial amounts once ready.`;
  } catch (err) {
    csOut.textContent = `Content Studio unavailable: ${err.message}`;
  } finally {
    csGenBtn.disabled = !csConsent.checked;
  }
});

loadPlanItems();
settingsToggleBtn.addEventListener("click", () =>
  switchView(currentView === "settings" ? lastPrimaryTab : "settings"),
);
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

autoplayOffBtn?.addEventListener("click", () => {
  autoPlayAudio = false;
  autoplayOffBtn.classList.add("is-active");
  autoplayOnBtn.classList.remove("is-active");
  chrome.runtime?.sendMessage({ type: "SET_PREFS", autoPlayAudio: false });
});
autoplayOnBtn?.addEventListener("click", () => {
  autoPlayAudio = true;
  autoplayOnBtn.classList.add("is-active");
  autoplayOffBtn.classList.remove("is-active");
  chrome.runtime?.sendMessage({ type: "SET_PREFS", autoPlayAudio: true });
});

saveBudgetPrefsBtn?.addEventListener("click", () => {
  const parseField = (el) => (el.value.trim() === "" ? null : BudgetEngine.toPaise(el.value.trim()));
  chrome.runtime?.sendMessage(
    {
      type: "SET_PREFS",
      budgetLimitPaise: parseField(prefBudgetInput),
      dailyLimitPaise: parseField(prefDailyInput),
      weeklyLimitPaise: parseField(prefWeeklyInput),
    },
    () => {
      saveBudgetPrefsBtn.textContent = "Saved";
      setTimeout(() => (saveBudgetPrefsBtn.textContent = "Save budget limits"), 1200);
      refresh();
    },
  );
});

audioPlayBtn?.addEventListener("click", playCurrentAudio);
audioStopBtn?.addEventListener("click", stopCurrentAudio);
audioMuteBtn?.addEventListener("click", () => {
  isMuted = !isMuted;
  if (isMuted) stopCurrentAudio();
  audioMuteBtn.setAttribute("aria-pressed", String(isMuted));
  audioMuteBtn.textContent = isMuted ? "Unmute" : "Mute";
  chrome.runtime?.sendMessage({ type: "SET_PREFS", muted: isMuted });
});

document.querySelectorAll('#shield-footer [data-open-drawer="ask"]').forEach((btn) => {
  btn.addEventListener("click", () => openOverlayDrawer("ask"));
});
document.querySelectorAll('#shield-footer [data-open-drawer="tools"], #status-drawer [data-open-drawer="tools"]').forEach((btn) => {
  btn.addEventListener("click", () => openOverlayDrawer("tools"));
});
document.querySelectorAll('#view-plan [data-open-drawer="scan"]').forEach((btn) => {
  btn.addEventListener("click", () => { openOverlayDrawer("scan"); setScanTab("upload"); });
});
document.querySelectorAll('#view-plan [data-go-tab]').forEach((btn) => {
  btn.addEventListener("click", () => switchView(btn.dataset.goTab));
});
// Populate live 11-tool status pills & count on startup
setTimeout(() => syncServerCapabilities(), 250);

langSelect.addEventListener("change", () => setLanguage(langSelect.value));
langSelectSettings.addEventListener("change", () => setLanguage(langSelectSettings.value));

apiTestBtn.addEventListener("click", async () => {
  try {
    const url = new URL(apiBaseInput.value.trim());
    const local =
      ["localhost", "127.0.0.1"].includes(url.hostname) &&
      url.protocol === "http:" &&
      url.port === "8000";
    if (!local && !(url.protocol === "https:" && url.hostname.endsWith(".onrender.com"))) {
      throw new Error("Use localhost:8000 or an HTTPS Render service.");
    }
    if (url.username || url.password || url.pathname !== "/" || url.hash || url.search) {
      throw new Error("Use the server origin only.");
    }
    if (!local && !(await chrome.permissions.request({ origins: [url.origin + "/*"] }))) {
      throw new Error("Server permission declined.");
    }
    const r = await fetch(url.origin + "/health", { signal: AbortSignal.timeout(6000) });
    if (!r.ok || (await r.json()).service !== "rukpay-checkout-intercept") {
      throw new Error("No RukPay server at this address.");
    }
    await chrome.runtime.sendMessage({ type: "SET_PREFS", apiBase: url.origin });
    refresh();
  } catch (e) {
    backendDetailEl.textContent = "Could not save. " + e.message;
  }
});

pauseCartBtn?.addEventListener("click", startPauseForActiveCart);

function buildFeeSummaryText(last) {
  if (last.summary_text) return last.summary_text;
  const totalPaise = last.raw?.total ?? last.breakdown?.total_before_paise ?? Ledger.rupeesToPaise(last.total || 0);
  const subPaise = last.raw?.subtotal ?? last.breakdown?.items_subtotal_paise ?? null;
  const plain = (p) => formatPaise(p).replace("₹", "Rs ");
  const parts = [`${last.merchant} total is ${plain(totalPaise)}.`];
  if (subPaise != null) parts.push(`Items subtotal: ${plain(subPaise)}.`);
  for (const f of last.fees || []) {
    const kind =
      f.category === "discount" ? "discount" : f.category === "tax" ? "tax" : f.category === "optional_addon" ? "optional" : "charge";
    const amt = f.amount_paise < 0 ? `-${plain(Math.abs(f.amount_paise))}` : plain(f.amount_paise);
    parts.push(`${f.label} (${kind}): ${amt}.`);
  }
  return parts.join(" ");
}

translateBtn?.addEventListener("click", () => {
  const last = currentState?.lastIntercept;
  if (!isCartFresh(last)) return;
  const sourceText = buildFeeSummaryText(last);
  const context = contextSeq;
  const targetLang = langSelect.value || "hi-IN";
  translateBtn.disabled = true;
  translateLabelEl.textContent = "Translating…";
  translatedBoxEl.classList.add("hidden");

  chrome.runtime.sendMessage(
    {
      type: "TRANSLATE_TEXT",
      text: sourceText,
      sourceLanguageCode: "en-IN",
      targetLanguageCode: targetLang,
    },
    (resp) => {
      if (context !== contextSeq) return;
      translateBtn.disabled = false;
      translateLabelEl.textContent = "Translate breakdown";
      if (chrome.runtime.lastError) {
        translatedBoxEl.innerHTML = `<div class="translated-meta">Extension reloaded</div><div>Reload the side panel and try again.</div>`;
      } else if (!resp?.ok || !resp.data?.translated_text) {
        translatedBoxEl.innerHTML = `<div class="translated-meta">Translation unavailable</div><div>${escapeHtml(resp?.error || "Could not reach backend.")}</div>`;
      } else if (resp.data.amounts_verified === false) {
        translatedBoxEl.innerHTML = `<div class="translated-meta">Amounts could not be verified</div><div>The translated amounts changed. Check the original bill above.</div>`;
      } else {
        const fb = resp.data.fallback_used ? " · fallback model" : "";
        translatedBoxEl.innerHTML = `<div class="translated-meta">${escapeHtml(resp.data.model || "sarvam-translate")}${fb} · ${escapeHtml(targetLang)}</div><div>${escapeHtml(resp.data.translated_text)}</div>`;
      }
      translatedBoxEl.classList.remove("hidden");
    },
  );
});

resetBtn.addEventListener("click", () => {
  if (!resetArmed) {
    resetArmed = true;
    resetBtn.textContent = "Tap again to clear history";
    resetTimeout = setTimeout(() => {
      resetArmed = false;
      resetBtn.textContent = "Clear activity";
    }, 3000);
    return;
  }
  clearTimeout(resetTimeout);
  resetArmed = false;
  resetBtn.textContent = "Clear activity";
  if (typeof chrome !== "undefined" && chrome.runtime?.sendMessage) {
    chrome.runtime.sendMessage({ type: "CLEAR_VAULT" }, refresh);
  }
});

micBtn.addEventListener("click", toggleRecording);
typedDefenseInput.addEventListener("input", () => typedDefenseInput.setCustomValidity(""));
typedSendBtn.addEventListener("click", submitTypedDefense);
typedDefenseInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") submitTypedDefense();
});

// ---------------------------------------------------------------------------
// Live Voice Studio (Saaras v4 -> Sarvam 105B -> Bulbul v4-flash)
// Real 24-bar Web Audio spectrum (both mic input & Bulbul output), barge-in,
// live scrollable transcript, latency chips, language sync, and text+voice.
// ---------------------------------------------------------------------------
const lvStage = document.getElementById("lv-stage");
const lvSpectrumBars = Array.from(document.querySelectorAll("#lv-spectrum span"));
const lvStateEl = document.getElementById("lv-state");
const lvCaptionEl = document.getElementById("lv-caption");
const lvMetricsEl = document.getElementById("lv-metrics");
const lvCartPill = document.getElementById("lv-cart-pill");
const lvCartLabel = document.getElementById("lv-cart-label");
const lvLangSelect = document.getElementById("lv-lang-select");
const lvToggleBtn = document.getElementById("lv-toggle-btn");
const lvConfessBtn = document.getElementById("lv-confess-btn");
const lvSendNowBtn = document.getElementById("lv-send-now-btn");
const lvInterruptBtn = document.getElementById("lv-interrupt-btn");
const lvMuteBtn = document.getElementById("lv-mute-btn");
const lvEndBtn = document.getElementById("lv-end-btn");
const lvEnableMicBtn = document.getElementById("lv-enable-mic-btn");
const lvStarters = document.getElementById("lv-starters");
const lvToneSeg = document.querySelector(".lv-tone-seg");
const lvTranscriptWrap = document.getElementById("lv-transcript-wrap");
const lvTranscriptEl = document.getElementById("lv-transcript");
const lvClearBtn = document.getElementById("lv-clear-btn");
const lvComposerForm = document.getElementById("lv-composer");
const lvTextInput = document.getElementById("lv-text-input");
const lvTextSendBtn = document.getElementById("lv-text-send");
const lvContextNote = document.getElementById("lv-context-note");

const LV_REDUCED = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
const LV_SPEAK_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/></svg>';

let lvActive = false;
let lvMuted = false;
let lvTurnSeq = 0;
let lvNoSpeechCount = 0;
let lvDiscardTurn = false;
let lvHistory = [];
let lvMessages = [];
let lvStream = null;
let lvRecorder = null;
let lvChunks = [];
let lvAudioCtx = null;
let lvAnalyser = null;
let lvVadRaf = null;
let lvAnimRaf = null;
let lvPlayCtx = null;
let lvPlayAnalyser = null;
let lvReplyAudio = null;
let lvSpeechDetected = false;
let lvTurnStart = 0;
let lvSilenceStart = 0;
let lvTextBusy = false;
let lvTone = "direct";
let lvLastDetectedLang = null;
let lvStreamAbort = null;

const LV_LOCALE_SHORT = {
  "en-IN": "English", "hi-IN": "Hindi", "ta-IN": "Tamil", "mr-IN": "Marathi",
  "bn-IN": "Bengali", "te-IN": "Telugu", "gu-IN": "Gujarati", "kn-IN": "Kannada",
  "ml-IN": "Malayalam", "pa-IN": "Punjabi", "od-IN": "Odia",
};

function lvSyncCartAndLang() {
  if (lvLangSelect && langSelect && lvLangSelect.value !== "auto" && lvLangSelect.value !== langSelect.value) {
    lvLangSelect.value = langSelect.value;
  }
  const last = currentState?.lastIntercept;
  const fresh = typeof isCartFresh === "function" ? isCartFresh(last) : Boolean(last);
  if (lvCartPill && lvCartLabel) {
    if (fresh && last) {
      const totalPaise = last.total_paise ?? (last.total != null ? Math.round(Number(last.total) * 100) : null);
      lvCartPill.classList.add("is-live");
      lvCartLabel.textContent = totalPaise != null
        ? `${last.merchant || "Cart"} · ${formatPaise(totalPaise)}`
        : `${last.merchant || "Cart"} active`;
    } else if (typeof localCart !== "undefined" && localCart?.raw?.merchant) {
      lvCartPill.classList.add("is-live");
      lvCartLabel.textContent = `${localCart.raw.merchant} · ${formatPaise(localCart.raw.total || 0)}`;
    } else {
      lvCartPill.classList.remove("is-live");
      lvCartLabel.textContent = "General mode";
    }
  }
}

function sanitizeFeesForApi(fees) {
  return (Array.isArray(fees) ? fees : [])
    .filter((f) => f && typeof f.label === "string" && f.label.trim())
    .map(({ target: _t, insight_type: _it, ...f }) => ({
      label: String(f.label).slice(0, 120),
      amount: Number.isFinite(Number(f.amount))
        ? Number(f.amount)
        : (Number(f.amount_paise) || 0) / 100,
      amount_paise: Number.isFinite(Number(f.amount_paise)) ? Math.round(Number(f.amount_paise)) : 0,
      category: f.category || "required_charge",
      selection_state: f.selection_state || "unknown",
      selected: f.selected !== false,
      removable: f.removable === true,
      source: f.source || "merchant_dom",
    }));
}

function lvGetCartContext() {
  const last = currentState?.lastIntercept;
  const fresh = typeof isCartFresh === "function" ? isCartFresh(last) : Boolean(last);
  if (fresh && last) {
    const rawSub = last.raw?.subtotal ?? last.raw?.computed ?? null;
    const bdSub = last.breakdown?.items_subtotal_paise ?? null;
    const sub =
      rawSub && rawSub > 0
        ? rawSub
        : bdSub && bdSub > 0
          ? bdSub
          : last.subtotal_paise && last.subtotal_paise > 0
            ? last.subtotal_paise
            : last.subtotal != null && Number(last.subtotal) > 0
              ? Math.round(Number(last.subtotal) * 100)
              : null;
    return {
      merchant: last.merchant || "",
      subtotal_paise: sub,
      total_paise: last.raw?.total ?? last.breakdown?.total_before_paise ?? last.total_paise ?? (last.total != null ? Math.round(Number(last.total) * 100) : null),
      fees: sanitizeFeesForApi(last.fees),
      items: [], // Product names remain local
    };
  }
  if (typeof localCart !== "undefined" && localCart?.raw?.total) {
    return {
      merchant: localCart.raw.merchant || "",
      subtotal_paise: localCart.raw.subtotal ?? localCart.raw.computed ?? null,
      total_paise: localCart.raw.total,
      fees: sanitizeFeesForApi(localCart.raw.fees),
      items: [],
    };
  }
  return null;
}

function lvSetBars(heights) {
  lvSpectrumBars.forEach((bar, i) => {
    const h = Math.max(6, Math.min(58, Math.round(heights[i] ?? 8)));
    bar.style.height = `${h}px`;
  });
}

function lvStopAnimLoop() {
  if (lvAnimRaf) {
    cancelAnimationFrame(lvAnimRaf);
    lvAnimRaf = null;
  }
}

function lvStartThinkingWave() {
  lvStopAnimLoop();
  if (LV_REDUCED) {
    lvSetBars(lvSpectrumBars.map((_, i) => 12 + (i % 3) * 6));
    return;
  }
  const tick = (ts) => {
    const t = ts * 0.0045;
    const heights = lvSpectrumBars.map((_, i) => {
      const dist = Math.abs(i - (lvSpectrumBars.length - 1) / 2);
      const env = Math.max(0.28, 1 - dist / 14);
      return 9 + env * (12 + 12 * Math.sin(t - i * 0.42));
    });
    lvSetBars(heights);
    lvAnimRaf = requestAnimationFrame(tick);
  };
  lvAnimRaf = requestAnimationFrame(tick);
}

function lvStartOutputSpectrum(audioEl) {
  lvStopAnimLoop();
  if (LV_REDUCED) {
    lvSetBars(lvSpectrumBars.map((_, i) => 16 + (i % 4) * 8));
    return;
  }
  let freqBuf = null;
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (Ctx && !audioEl._lvConnected) {
      if (!lvPlayCtx) lvPlayCtx = new Ctx();
      if (lvPlayCtx.state === "suspended") lvPlayCtx.resume().catch(() => {});
      const src = lvPlayCtx.createMediaElementSource(audioEl);
      lvPlayAnalyser = lvPlayCtx.createAnalyser();
      lvPlayAnalyser.fftSize = 128;
      lvPlayAnalyser.smoothingTimeConstant = 0.72;
      src.connect(lvPlayAnalyser);
      lvPlayAnalyser.connect(lvPlayCtx.destination);
      audioEl._lvConnected = true;
      freqBuf = new Uint8Array(lvPlayAnalyser.frequencyBinCount);
    }
  } catch {
    freqBuf = null;
  }

  const tick = (ts) => {
    if (!lvReplyAudio || lvReplyAudio.paused || lvReplyAudio.ended) return;
    if (lvPlayAnalyser && freqBuf) {
      lvPlayAnalyser.getByteFrequencyData(freqBuf);
      const mid = (lvSpectrumBars.length - 1) / 2;
      const heights = lvSpectrumBars.map((_, i) => {
        const dist = Math.round(Math.abs(i - mid));
        const val = freqBuf[Math.min(freqBuf.length - 1, dist + 1)] || 0;
        return 8 + (val / 255) * 48;
      });
      lvSetBars(heights);
    } else {
      const t = ts * 0.009;
      const heights = lvSpectrumBars.map((_, i) => {
        const env = 1 - Math.abs(i - 11.5) / 13;
        return 8 + env * (16 + 20 * Math.abs(Math.sin(t + i * 0.45)));
      });
      lvSetBars(heights);
    }
    lvAnimRaf = requestAnimationFrame(tick);
  };
  lvAnimRaf = requestAnimationFrame(tick);
}

function lvRestBars() {
  lvStopAnimLoop();
  const mid = (lvSpectrumBars.length - 1) / 2;
  lvSetBars(lvSpectrumBars.map((_, i) => 7 + Math.max(0, 6 - Math.abs(i - mid) * 0.6)));
}

function lvSetVisualState(state, label, caption) {
  if (!lvStage) return;
  lvStage.dataset.state = state;
  if (lvStateEl && label) lvStateEl.textContent = label;
  if (lvCaptionEl && caption !== undefined) lvCaptionEl.textContent = caption;
  if (state === "thinking") lvStartThinkingWave();
  else if (state === "idle" || state === "muted") lvRestBars();
  lvSyncControlsForState(state);
}

function lvSyncControlsForState(state) {
  lvToggleBtn?.classList.toggle("hidden", lvActive);
  lvConfessBtn?.classList.toggle("hidden", lvActive && state === "listening");
  lvSendNowBtn?.classList.toggle("hidden", !(lvActive && state === "listening"));
  lvInterruptBtn?.classList.toggle("hidden", state !== "speaking");
  lvMuteBtn?.classList.toggle("hidden", !lvActive);
  lvEndBtn?.classList.toggle("hidden", !lvActive);
}

function lvRenderMetrics(timings, detectedLang = null) {
  if (!lvMetricsEl) return;
  const chips = [];
  if (detectedLang && LV_LOCALE_SHORT[detectedLang]) {
    chips.push(`<span class="lv-detected-chip">Detected ${escapeHtml(LV_LOCALE_SHORT[detectedLang])}</span>`);
  }
  if (timings?.stt) chips.push(`<span class="lv-metric-chip">Saaras ${(timings.stt / 1000).toFixed(1)}s</span>`);
  if (timings?.llm) chips.push(`<span class="lv-metric-chip">105B ${(timings.llm / 1000).toFixed(1)}s</span>`);
  if (timings?.tts) chips.push(`<span class="lv-metric-chip">Bulbul ${(timings.tts / 1000).toFixed(1)}s</span>`);
  if (timings?.total) chips.push(`<span class="lv-metric-chip">Total ${(timings.total / 1000).toFixed(1)}s</span>`);
  if (!chips.length) {
    lvMetricsEl.classList.add("hidden");
    return;
  }
  lvMetricsEl.innerHTML = chips.join("");
  lvMetricsEl.classList.remove("hidden");
}

function lvRenderActionChipHtml(action, msgIdx) {
  if (!action || !action.type) return "";
  if (action.type === "CHECK_BUDGET") {
    const cls = action.fits ? "is-ok" : "is-warn";
    return `<div><span class="lv-action-chip ${cls}">${escapeHtml(action.label || "Budget checked")}</span></div>`;
  }
  return `<div><button type="button" class="lv-action-chip" data-lv-action="${msgIdx}">${escapeHtml(action.label || "Apply")}</button></div>`;
}

function lvRenderTranscript() {
  if (!lvTranscriptWrap || !lvTranscriptEl) return;
  if (!lvMessages.length) {
    lvTranscriptWrap.classList.add("hidden");
    lvStarters?.classList.remove("hidden");
    return;
  }
  lvTranscriptWrap.classList.remove("hidden");
  const isDark = document.documentElement.dataset.theme === "dark";
  const mascot = isDark ? "icons/mascot-dark.png" : "icons/mascot-light.png";
  lvTranscriptEl.innerHTML = lvMessages.map((m, idx) => {
    if (m.role === "user") {
      return `<div class="lv-msg lv-msg-user"><div class="lv-bubble">${escapeHtml(m.content)}</div></div>`;
    }
    const meta = [];
    if (m.timings?.total) meta.push(`${(m.timings.total / 1000).toFixed(1)}s`);
    if (m.model) meta.push(m.model);
    if (m.tone && m.tone !== "direct") meta.push(m.tone);
    const replayHtml = m.streaming
      ? `<span>${escapeHtml(m.streamLabel || "Generating reply…")}</span>`
      : `<button type="button" class="lv-replay-btn" data-lv-replay="${idx}">${LV_SPEAK_ICON}<span>Replay</span></button>`;
    return `
      <div class="lv-msg lv-msg-ai">
        <img class="lv-avatar" src="${mascot}" alt="" />
        <div class="lv-bubble">
          <div>${escapeHtml(m.content)}</div>
          ${lvRenderActionChipHtml(m.action, idx)}
          <div class="lv-msg-meta">
            ${replayHtml}
            ${meta.length ? `<span>${escapeHtml(meta.join(" · "))}</span>` : ""}
          </div>
        </div>
      </div>`;
  }).join("");
  lvTranscriptEl.scrollTop = lvTranscriptEl.scrollHeight;
}

function lvCleanupTurnAudio() {
  if (lvStreamAbort) {
    try { lvStreamAbort.abort(); } catch {}
    lvStreamAbort = null;
  }
  if (lvVadRaf) {
    cancelAnimationFrame(lvVadRaf);
    lvVadRaf = null;
  }
  lvStopAnimLoop();
  if (lvReplyAudio) {
    try { lvReplyAudio.pause(); } catch {}
    lvReplyAudio = null;
  }
}

function lvStopAll() {
  lvActive = false;
  lvMuted = false;
  lvDiscardTurn = true;
  lvTurnSeq++;
  lvCleanupTurnAudio();
  try {
    if (lvRecorder && lvRecorder.state === "recording") lvRecorder.stop();
  } catch {}
  lvRecorder = null;
  if (lvStream) {
    lvStream.getTracks().forEach((t) => t.stop());
    lvStream = null;
  }
  if (lvAudioCtx) {
    lvAudioCtx.close().catch(() => {});
    lvAudioCtx = null;
    lvAnalyser = null;
  }
  if (lvToggleBtn) {
    const span = lvToggleBtn.querySelector("span");
    if (span) span.textContent = "Start Voice";
  }
  if (lvMuteBtn) {
    lvMuteBtn.setAttribute("aria-pressed", "false");
    lvMuteBtn.textContent = "Mute";
  }
  lvSetVisualState(
    "idle",
    "Ready to talk",
    "Tap Start Voice to talk hands-free in Hinglish or any of 11 locales.",
  );
}

function lvPickMime() {
  if (typeof MediaRecorder?.isTypeSupported !== "function") return "";
  return ["audio/webm;codecs=opus", "audio/webm", "audio/ogg;codecs=opus", "audio/mp4"].find((t) =>
    MediaRecorder.isTypeSupported(t),
  ) || "";
}

function lvPlayReply(audioObj, fallbackText, { resumeListen = false, seq = lvTurnSeq } = {}) {
  if (!audioObj?.audio_base64) {
    lvSetVisualState("idle", "Reply ready", fallbackText.slice(0, 120));
    if (resumeListen && lvActive && !lvMuted && seq === lvTurnSeq) {
      setTimeout(() => { if (lvActive && !lvMuted && seq === lvTurnSeq) lvStartListeningTurn(); }, 1800);
    }
    return;
  }
  const audio = new Audio(`data:${audioObj.mime_type || "audio/wav"};base64,${audioObj.audio_base64}`);
  lvReplyAudio = audio;
  lvSetVisualState("speaking", "Speaking…", "Tap waveform or Interrupt to reply.");
  lvStartOutputSpectrum(audio);
  const done = () => {
    lvStopAnimLoop();
    lvReplyAudio = null;
    if (resumeListen && lvActive && !lvMuted && seq === lvTurnSeq) {
      lvStartListeningTurn();
    } else if (!lvActive && seq === lvTurnSeq) {
      lvSetVisualState("idle", "Ready to talk", "Tap Start Voice or ask another question below.");
    }
  };
  audio.onended = done;
  audio.onerror = done;
  audio.play().catch(done);
}

async function lvSendTurn(blob, mimeType, seq) {
  if (!lvActive || seq !== lvTurnSeq) return;
  lvSetVisualState("thinking", "Thinking…", "Transcribing with Saaras v4…");

  const apiBase = String(currentState?.apiBase || "https://rukpay.onrender.com").trim().replace(/\/+$/, "");
  const ctx = lvGetCartContext();
  const chosenLang = lvLangSelect?.value || "auto";
  const isAuto = chosenLang === "auto";
  const ext = mimeType.includes("ogg") ? "ogg" : mimeType.includes("mp4") ? "mp4" : "webm";

  const fd = new FormData();
  fd.append("audio", blob, `voice-turn.${ext}`);
  fd.append("language_code", isAuto ? "auto" : chosenLang);
  fd.append("auto_language", isAuto ? "true" : "false");
  fd.append("tone", lvTone);
  fd.append("include_audio", "true");
  fd.append("history_json", JSON.stringify(lvHistory.slice(-8)));
  if (ctx) {
    fd.append("merchant", ctx.merchant || "");
    if (ctx.subtotal_paise != null) fd.append("subtotal_paise", String(Math.round(ctx.subtotal_paise)));
    if (ctx.total_paise != null) fd.append("total_paise", String(Math.round(ctx.total_paise)));
    fd.append("fees_json", JSON.stringify(ctx.fees || []));
    fd.append("items_json", JSON.stringify(ctx.items || []));
  }

  lvStreamAbort = new AbortController();
  let aiMsg = null;
  let answerText = "";
  let sttMs = 0;
  let llmMs = 0;

  try {
    let resp = await fetch(`${apiBase}/api/voice/chat/stream`, {
      method: "POST",
      signal: lvStreamAbort.signal,
      body: fd,
    });
    if (resp.status === 404) {
      // Graceful fallback for older backend instances without /stream
      const fbFd = new FormData();
      fbFd.append("audio", blob, `voice-turn.${ext}`);
      fbFd.append("language_code", langSelect?.value || "hi-IN");
      fbFd.append("include_audio", "true");
      fbFd.append("history_json", JSON.stringify(lvHistory.slice(-8)));
      if (ctx) {
        fbFd.append("merchant", ctx.merchant || "");
        if (ctx.subtotal_paise != null) fbFd.append("subtotal_paise", String(Math.round(ctx.subtotal_paise)));
        if (ctx.total_paise != null) fbFd.append("total_paise", String(Math.round(ctx.total_paise)));
        fbFd.append("fees_json", JSON.stringify(ctx.fees || []));
        fbFd.append("items_json", JSON.stringify(ctx.items || []));
      }
      const fbResp = await fetch(`${apiBase}/api/voice/chat`, { method: "POST", signal: lvStreamAbort.signal, body: fbFd });
      const data = await fbResp.json().catch(() => ({}));
      if (!lvActive || seq !== lvTurnSeq) return;
      if (!fbResp.ok) throw new Error(data.detail || `Server returned HTTP ${fbResp.status}`);
      if (data.status === "NO_SPEECH" || !data.transcript) {
        lvNoSpeechCount++;
        if (lvNoSpeechCount >= 2) { lvStopAll(); lvSetVisualState("idle", "Paused after quiet moment", "Tap Start Voice whenever you're ready."); return; }
        lvSetVisualState("listening", "Listening…", "Didn't catch that — speak a bit closer.");
        setTimeout(() => { if (lvActive && !lvMuted && seq === lvTurnSeq) lvStartListeningTurn(); }, 550);
        return;
      }
      lvNoSpeechCount = 0;
      const ans = data.answer || "Got it.";
      lvHistory.push({ role: "user", content: data.transcript });
      lvHistory.push({ role: "assistant", content: ans });
      if (lvHistory.length > 8) lvHistory = lvHistory.slice(-8);
      lvMessages.push({ role: "user", content: data.transcript });
      lvMessages.push({ role: "assistant", content: ans, model: data.model || "sarvam-105b", timings: data.timings_ms, audio: data.audio });
      lvRenderMetrics(data.timings_ms);
      lvRenderTranscript();
      lvPlayReply(data.audio, ans, { resumeListen: true, seq });
      return;
    }
    if (!resp.ok || !resp.body) {
      const err = await resp.json().catch(() => ({}));
      throw new Error(err.detail || `Server returned HTTP ${resp.status}`);
    }

    const reader = resp.body.getReader();
    const decoder = new TextDecoder();
    let buf = "";
    const handleEvent = (ev) => {
      if (!lvActive || seq !== lvTurnSeq) return;
      if (ev.event === "no_speech") {
        lvNoSpeechCount++;
        if (lvNoSpeechCount >= 2) {
          lvStopAll();
          lvSetVisualState("idle", "Paused after quiet moment", "Tap Start Voice whenever you're ready.");
          return;
        }
        lvSetVisualState("listening", "Listening…", "Didn't catch that — speak a bit closer.");
        setTimeout(() => { if (lvActive && !lvMuted && seq === lvTurnSeq) lvStartListeningTurn(); }, 550);
        return;
      }
      if (ev.event === "error") {
        throw new Error(ev.detail || "Voice stream failed.");
      }
      if (ev.event === "stt") {
        lvNoSpeechCount = 0;
        sttMs = ev.stt_ms || 0;
        lvLastDetectedLang = ev.detected_language || null;
        lvMessages.push({ role: "user", content: ev.transcript });
        aiMsg = { role: "assistant", content: "Thinking…", streaming: true, streamLabel: "Sarvam 105B…" };
        lvMessages.push(aiMsg);
        lvRenderMetrics({ stt: sttMs }, isAuto ? lvLastDetectedLang : null);
        lvRenderTranscript();
        lvSetVisualState("thinking", "Thinking…", ev.auto_switched ? `Switched to ${LV_LOCALE_SHORT[ev.effective_language] || ev.effective_language}…` : "Drafting reply with Sarvam 105B…");
      } else if (ev.event === "answer") {
        answerText = ev.answer || "Got it.";
        llmMs = ev.llm_ms || 0;
        lvHistory.push({ role: "user", content: lvMessages[lvMessages.length - 2]?.content || "" });
        lvHistory.push({ role: "assistant", content: answerText });
        if (lvHistory.length > 8) lvHistory = lvHistory.slice(-8);
        if (aiMsg) {
          aiMsg.content = answerText;
          aiMsg.model = ev.model || "sarvam-105b";
          aiMsg.tone = ev.tone || lvTone;
          aiMsg.action = ev.action || null;
          aiMsg.streamLabel = "Synthesizing voice…";
        }
        lvRenderMetrics({ stt: sttMs, llm: llmMs }, isAuto ? (ev.detected_language || lvLastDetectedLang) : null);
        lvRenderTranscript();
      } else if (ev.event === "audio") {
        if (aiMsg) {
          aiMsg.streaming = false;
          aiMsg.audio = ev.audio || null;
          aiMsg.timings = ev.timings_ms || null;
        }
        lvRenderMetrics(ev.timings_ms || { stt: sttMs, llm: llmMs }, isAuto ? lvLastDetectedLang : null);
        lvRenderTranscript();
        lvPlayReply(ev.audio, answerText, { resumeListen: true, seq });
      }
    };

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += decoder.decode(value, { stream: true });
      let nl;
      while ((nl = buf.indexOf("\n")) >= 0) {
        const line = buf.slice(0, nl).trim();
        buf = buf.slice(nl + 1);
        if (line) handleEvent(JSON.parse(line));
      }
    }
    if (buf.trim()) handleEvent(JSON.parse(buf.trim()));
  } catch (err) {
    if (err?.name === "AbortError" || !lvActive || seq !== lvTurnSeq) return;
    lvStopAll();
    if (lvToggleBtn?.querySelector("span")) lvToggleBtn.querySelector("span").textContent = "Retry Voice";
    lvSetVisualState("idle", "Connection issue", err?.message || "Could not reach backend.");
  } finally {
    lvStreamAbort = null;
  }
}

async function lvAskWithVoice(question) {
  const q = String(question || "").trim();
  if (!q || lvTextBusy) return;
  lvTextBusy = true;
  if (lvTextSendBtn) lvTextSendBtn.disabled = true;
  lvCleanupTurnAudio();
  const seq = ++lvTurnSeq;

  const apiBase = String(currentState?.apiBase || "https://rukpay.onrender.com").trim().replace(/\/+$/, "");
  const ctx = lvGetCartContext();
  const chosenLang = lvLangSelect?.value || langSelect?.value || "hi-IN";
  const langCode = chosenLang === "auto" ? (lvLastDetectedLang || langSelect?.value || "hi-IN") : chosenLang;
  lvMessages.push({ role: "user", content: q });
  lvRenderTranscript();
  lvSetVisualState("thinking", "Thinking…", "Preparing spoken reply with Sarvam 105B + Bulbul…");

  const t0 = performance.now();
  try {
    const resp = await fetch(`${apiBase}/api/ask`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        question: q,
        merchant: ctx?.merchant || null,
        items: ctx?.items || [],
        fees: ctx?.fees || [],
        subtotal_paise: ctx?.subtotal_paise ?? null,
        total_paise: ctx?.total_paise ?? null,
        language_code: langCode,
        tone: lvTone,
        include_audio: true,
        history: lvHistory.slice(-8),
      }),
    });
    const data = await resp.json().catch(() => ({}));
    if (seq !== lvTurnSeq) return;
    if (!resp.ok) throw new Error(data.detail || `Server returned HTTP ${resp.status}`);
    const answer = data.answer || "Got it.";
    const totalMs = Math.round(performance.now() - t0);
    lvHistory.push({ role: "user", content: q });
    lvHistory.push({ role: "assistant", content: answer });
    if (lvHistory.length > 8) lvHistory = lvHistory.slice(-8);
    const timings = { total: totalMs };
    lvMessages.push({ role: "assistant", content: answer, model: data.model || "sarvam-105b", tone: data.tone || lvTone, action: data.action || null, timings, audio: data.audio });
    lvRenderMetrics(timings);
    lvRenderTranscript();
    lvPlayReply(data.audio, answer, { resumeListen: lvActive && !lvMuted, seq });
  } catch (err) {
    if (seq !== lvTurnSeq) return;
    lvSetVisualState("idle", "Reply unavailable", err?.message || "Could not reach backend.");
  } finally {
    lvTextBusy = false;
    if (lvTextSendBtn) lvTextSendBtn.disabled = false;
  }
}

function lvStartListeningTurn() {
  if (!lvActive || lvMuted || !lvStream) return;
  const seq = ++lvTurnSeq;
  lvStopAnimLoop();
  lvChunks = [];
  lvSpeechDetected = false;
  lvDiscardTurn = false;
  lvTurnStart = Date.now();
  lvSilenceStart = 0;

  const mimeType = lvPickMime();
  try {
    lvRecorder = mimeType ? new MediaRecorder(lvStream, { mimeType }) : new MediaRecorder(lvStream);
  } catch {
    lvStopAll();
    lvSetVisualState("idle", "Mic unavailable", "Browser could not start recording.");
    return;
  }

  lvRecorder.ondataavailable = (e) => {
    if (e.data && e.data.size > 0) lvChunks.push(e.data);
  };
  lvRecorder.onstop = () => {
    if (lvVadRaf) { cancelAnimationFrame(lvVadRaf); lvVadRaf = null; }
    if (lvDiscardTurn || !lvActive || seq !== lvTurnSeq || lvMuted) return;
    const recMime = (lvRecorder?.mimeType || mimeType || "audio/webm").split(";")[0];
    const blob = new Blob(lvChunks, { type: recMime });
    if (!lvSpeechDetected || blob.size < 800) {
      lvNoSpeechCount++;
      if (lvNoSpeechCount >= 2) {
        lvStopAll();
        lvSetVisualState("idle", "Paused after quiet moment", "Tap Start Voice whenever you're ready.");
        return;
      }
      lvStartListeningTurn();
      return;
    }
    lvSendTurn(blob, recMime, seq);
  };

  lvRecorder.start(200);
  lvSyncCartAndLang();
  lvSetVisualState("listening", "Listening…", "Speak naturally — pauses auto-send.");

  if (lvAnalyser) {
    const buf = new Uint8Array(lvAnalyser.fftSize);
    const freqBuf = new Uint8Array(lvAnalyser.frequencyBinCount);
    const mid = (lvSpectrumBars.length - 1) / 2;
    const tick = () => {
      if (!lvActive || lvMuted || seq !== lvTurnSeq || !lvRecorder || lvRecorder.state !== "recording") return;
      lvAnalyser.getByteTimeDomainData(buf);
      let sum = 0;
      for (let i = 0; i < buf.length; i++) {
        const v = (buf[i] - 128) / 128;
        sum += v * v;
      }
      const rms = Math.sqrt(sum / buf.length);

      lvAnalyser.getByteFrequencyData(freqBuf);
      const heights = lvSpectrumBars.map((_, i) => {
        const dist = Math.round(Math.abs(i - mid));
        const val = freqBuf[Math.min(freqBuf.length - 1, dist * 2 + 2)] || 0;
        return 7 + (val / 255) * 48;
      });
      lvSetBars(heights);

      const now = Date.now();
      if (rms > 0.024) {
        if (!lvSpeechDetected) {
          lvSpeechDetected = true;
          if (lvCaptionEl) lvCaptionEl.textContent = "Hearing you… pause to send.";
        }
        lvSilenceStart = 0;
      } else if (lvSpeechDetected) {
        if (!lvSilenceStart) lvSilenceStart = now;
        else if (now - lvSilenceStart >= 1350 && now - lvTurnStart >= 500) {
          lvRecorder.stop();
          return;
        }
      }
      if ((!lvSpeechDetected && now - lvTurnStart >= 6500) || now - lvTurnStart >= 12000) {
        lvRecorder.stop();
        return;
      }
      lvVadRaf = requestAnimationFrame(tick);
    };
    lvVadRaf = requestAnimationFrame(tick);
  }
}

async function lvStartSession() {
  if (!navigator.mediaDevices?.getUserMedia) {
    lvSetVisualState("idle", "Mic unsupported", "This Chrome window does not support microphone capture.");
    return;
  }
  lvNoSpeechCount = 0;
  lvSyncCartAndLang();
  try {
    if (navigator.permissions?.query) {
      const perm = await navigator.permissions.query({ name: "microphone" });
      if (perm.state !== "granted") {
        lvEnableMicBtn?.classList.remove("hidden");
        lvSetVisualState(
          "idle",
          "Allow microphone once",
          "Click Enable microphone and choose “Allow while visiting” — Chrome will never ask again on any store.",
        );
        return;
      }
    }
  } catch {}
  try {
    lvStream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    });
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (Ctx) {
      lvAudioCtx = new Ctx();
      const src = lvAudioCtx.createMediaStreamSource(lvStream);
      lvAnalyser = lvAudioCtx.createAnalyser();
      lvAnalyser.fftSize = 256;
      lvAnalyser.smoothingTimeConstant = 0.65;
      src.connect(lvAnalyser);
    }
    lvActive = true;
    lvMuted = false;
    lvEnableMicBtn?.classList.add("hidden");
    lvStartListeningTurn();
  } catch (err) {
    if (isMicPermissionError(err)) {
      lvEnableMicBtn?.classList.remove("hidden");
      lvSetVisualState("idle", "Microphone permission needed", "Chrome side panels can’t show the mic prompt directly. Click Enable microphone below to allow it once in a tab.");
    } else {
      lvSetVisualState("idle", "Mic blocked", `Allow microphone permission for RukPay (${err.message || err}).`);
    }
  }
}

function lvInterruptNow() {
  if (!lvActive) {
    lvCleanupTurnAudio();
    lvSetVisualState("idle", "Ready to talk", "Stopped audio playback.");
    return;
  }
  lvCleanupTurnAudio();
  lvTurnSeq++;
  if (!lvMuted) lvStartListeningTurn();
}

lvRestBars();
lvSyncCartAndLang();

lvToneSeg?.addEventListener("click", (e) => {
  const btn = e.target.closest("[data-lv-tone]");
  if (!btn) return;
  lvTone = btn.dataset.lvTone || "direct";
  lvToneSeg.querySelectorAll("[data-lv-tone]").forEach((b) => b.classList.toggle("is-active", b === btn));
  if (lvContextNote) lvContextNote.textContent = `Tone: ${btn.textContent} · Saaras v4 · 105B · Bulbul`;
});

lvLangSelect?.addEventListener("change", () => {
  const code = lvLangSelect.value;
  if (code !== "auto") {
    if (langSelect) langSelect.value = code;
    chrome.runtime.sendMessage({ type: "SET_PREFS", languageCode: code }).catch(() => {});
  }
  if (lvContextNote) lvContextNote.textContent = code === "auto"
    ? "Auto-detect on · switches voice mid-chat"
    : `Voice: ${lvLangSelect.options[lvLangSelect.selectedIndex]?.text || code} · Saaras v4 · 105B · Bulbul`;
});

lvStage?.addEventListener("click", () => {
  const st = lvStage.dataset.state;
  if (st === "speaking") lvInterruptNow();
  else if (st === "idle") lvStartSession();
});

lvEnableMicBtn?.addEventListener("click", openMicPermissionPage);
lvToggleBtn?.addEventListener("click", lvStartSession);
lvInterruptBtn?.addEventListener("click", lvInterruptNow);
lvSendNowBtn?.addEventListener("click", () => {
  if (lvRecorder && lvRecorder.state === "recording") {
    lvSpeechDetected = true;
    lvRecorder.stop();
  }
});
lvEndBtn?.addEventListener("click", lvStopAll);
lvClearBtn?.addEventListener("click", () => {
  lvMessages = [];
  lvHistory = [];
  lvMetricsEl?.classList.add("hidden");
  lvRenderTranscript();
});

lvStarters?.addEventListener("click", (e) => {
  const chip = e.target.closest("[data-lv-prompt]");
  if (!chip) return;
  lvAskWithVoice(chip.dataset.lvPrompt);
});

lvComposerForm?.addEventListener("submit", (e) => {
  e.preventDefault();
  const q = (lvTextInput?.value || "").trim();
  if (!q) return;
  lvTextInput.value = "";
  lvAskWithVoice(q);
});

lvTranscriptEl?.addEventListener("click", async (e) => {
  const actBtn = e.target.closest("[data-lv-action]");
  if (actBtn) {
    const msg = lvMessages[parseInt(actBtn.dataset.lvAction, 10)];
    const action = msg?.action;
    if (!action) return;
    if (action.type === "PAUSE_CART") {
      const ctx = lvGetCartContext();
      if (!ctx) return;
      actBtn.disabled = true;
      chrome.runtime.sendMessage({
        type: "RECORD_SAVING",
        kind: "freeze",
        merchant: ctx.merchant || "Checkout",
        amountPaise: Math.round(Number(ctx.total_paise) || 0),
        durationMs: action.duration_ms || 7200000,
        source: "live_merchant",
        note: "Paused from Voice Studio",
      }, (resp) => {
        if (resp?.ok) {
          actBtn.classList.add("is-ok");
          actBtn.textContent = resp.meta?.reason === "already_paused" ? "Already paused" : "Pause started";
        } else {
          actBtn.disabled = false;
        }
      });
    } else if (action.type === "SHOW_FEE_ROW") {
      if (currentTab != null) {
        chrome.tabs.sendMessage(currentTab, { type: "RUKPAY_HIGHLIGHT_FEE", query: action.query }, (resp) => {
          actBtn.textContent = !chrome.runtime.lastError && resp?.ok ? "Highlighted in store" : "Fee row not visible";
          actBtn.classList.add(!chrome.runtime.lastError && resp?.ok ? "is-ok" : "is-warn");
        });
      }
    } else if (action.type === "TRANSLATE_BREAKDOWN" && action.target_language_code) {
      if (lvLangSelect) lvLangSelect.value = action.target_language_code;
      if (langSelect) langSelect.value = action.target_language_code;
      chrome.runtime.sendMessage({ type: "SET_PREFS", languageCode: action.target_language_code }).catch(() => {});
      actBtn.classList.add("is-ok");
      actBtn.textContent = `Switched to ${LV_LOCALE_SHORT[action.target_language_code] || action.target_language_code}`;
    }
    return;
  }
  const btn = e.target.closest("[data-lv-replay]");
  if (!btn) return;
  const msg = lvMessages[parseInt(btn.dataset.lvReplay, 10)];
  if (!msg) return;
  lvCleanupTurnAudio();
  if (msg.audio?.audio_base64) {
    lvPlayReply(msg.audio, msg.content, { resumeListen: false });
    return;
  }
  btn.disabled = true;
  try {
    const apiBase = String(currentState?.apiBase || "https://rukpay.onrender.com").trim().replace(/\/+$/, "");
    const resp = await fetch(`${apiBase}/api/tts`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: msg.content.slice(0, 480), language_code: lvLangSelect?.value || "hi-IN" }),
    });
    const audio = await resp.json();
    if (resp.ok && audio?.audio_base64) {
      msg.audio = audio;
      lvPlayReply(audio, msg.content, { resumeListen: false });
    }
  } finally {
    btn.disabled = false;
  }
});

lvConfessBtn?.addEventListener("click", async () => {
  const apiBase = String(currentState?.apiBase || "https://rukpay.onrender.com").trim().replace(/\/+$/, "");
  const ctx = lvGetCartContext();
  const langCode = lvLangSelect?.value || langSelect?.value || "hi-IN";
  const payload = ctx
    ? {
        merchant: ctx.merchant || "Swiggy",
        items: ctx.items || [],
        fees: ctx.fees || [],
        subtotal_paise: ctx.subtotal_paise,
        total_paise: ctx.total_paise,
        hour_local: new Date().getHours(),
        language_code: langCode,
        include_audio: true,
      }
    : {
        merchant: "Swiggy",
        items: [{ name: "Paneer Butter Masala + Garlic Naan", price: 465, qty: 1 }],
        fees: [
          { label: "Platform fee", amount: 12, category: "required_charge" },
          { label: "Rain surge", amount: 49, category: "required_charge" },
          { label: "Packaging charges", amount: 45, category: "required_charge" },
          { label: "Pre-selected delivery tip", amount: 50, category: "optional_addon", selection_state: "default_selected" },
          { label: "Pre-selected donation", amount: 25, category: "optional_addon", selection_state: "default_selected" },
        ],
        hour_local: 23,
        language_code: langCode,
        include_audio: true,
      };

  lvCleanupTurnAudio();
  const seq = ++lvTurnSeq;
  if (lvConfessBtn) lvConfessBtn.disabled = true;
  lvSetVisualState("thinking", "Confessing…", "Letting the checkout explain its own extra fees…");

  try {
    const resp = await fetch(`${apiBase}/api/confess`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) throw new Error(data.detail || `Server returned HTTP ${resp.status}`);
    const text = data.confession || "Look closely at the extra fees before you tap Pay.";
    lvMessages.push({ role: "assistant", content: text, model: `${data.merchant || "Checkout"} confess`, audio: data.audio });
    lvRenderTranscript();
    lvPlayReply(data.audio, text, { resumeListen: lvActive && !lvMuted, seq });
  } catch (err) {
    lvSetVisualState("idle", "Confess unavailable", err?.message || "Could not reach backend.");
  } finally {
    if (lvConfessBtn) lvConfessBtn.disabled = false;
  }
});

lvMuteBtn?.addEventListener("click", () => {
  if (!lvActive) return;
  lvMuted = !lvMuted;
  lvMuteBtn.setAttribute("aria-pressed", String(lvMuted));
  lvMuteBtn.textContent = lvMuted ? "Resume" : "Mute";
  if (lvMuted) {
    lvDiscardTurn = true;
    lvTurnSeq++;
    lvCleanupTurnAudio();
    try { if (lvRecorder && lvRecorder.state === "recording") lvRecorder.stop(); } catch {}
    lvSetVisualState("muted", "Paused", "Mic muted. Tap Resume when you're ready.");
  } else {
    lvStartListeningTurn();
  }
});

function safeHttpsDealUrl(url) {
  try {
    const u = new URL(String(url || ""));
    return u.protocol === "https:" ? u.href : "";
  } catch {
    return "";
  }
}

const SP_STORE_BADGE_MAP = {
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

function spStoreBadgeMeta(storeName) {
  const raw = String(storeName || "Store").trim();
  const low = raw.toLowerCase();
  for (const [key, meta] of Object.entries(SP_STORE_BADGE_MAP)) {
    if (low.includes(key)) return { code: meta[0], bg: meta[1] };
  }
  const words = raw.replace(/[^a-z0-9\s]/gi, "").trim().split(/\s+/).filter(Boolean);
  const code = words.length >= 2
    ? (words[0][0] + words[1][0]).toUpperCase()
    : raw.slice(0, 2).toUpperCase();
  return { code: code || "ST", bg: "#374151" };
}

function cleanSpDealNote(raw) {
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

const SP_STORE_LOGO_FILES = [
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

function getSpStoreLogoUrl(storeName) {
  const low = String(storeName || "").toLowerCase();
  for (const [key, rel] of SP_STORE_LOGO_FILES) {
    if (low.includes(key)) return rel;
  }
  return "";
}

function makeSpStoreAvatar(storeName) {
  const badge = spStoreBadgeMeta(storeName);
  const logoSrc = getSpStoreLogoUrl(storeName);
  if (logoSrc) {
    const wrap = makeEl("span", "sp-store-logo-wrap");
    const img = document.createElement("img");
    img.className = "sp-store-logo";
    img.src = logoSrc;
    img.alt = "";
    img.decoding = "async";
    img.addEventListener("error", () => {
      wrap.className = "sp-store-badge";
      wrap.style.background = badge.bg;
      wrap.textContent = badge.code;
    }, { once: true });
    wrap.appendChild(img);
    return wrap;
  }
  const badgeEl = makeEl("span", "sp-store-badge", badge.code);
  badgeEl.style.background = badge.bg;
  badgeEl.setAttribute("aria-hidden", "true");
  return badgeEl;
}

function renderSidepanelDeals(outBox, deals, currentPaise) {
  if (!outBox) return;
  outBox.replaceChildren();
  if (!Array.isArray(deals) || deals.length === 0) {
    outBox.appendChild(makeEl("div", "sp-deal-empty", "No verified matching listings found on other Indian stores."));
    outBox.classList.remove("hidden");
    return;
  }
  const bestIdx = deals.findIndex((d) => d.cheaper && Number.isFinite(d.diff_paise) && d.diff_paise > 0);
  deals.forEach((d, idx) => {
    const href = safeHttpsDealUrl(d.url);
    if (!href) return;
    const isBest = idx === bestIdx;
    const storeName = d.store || "Store";

    const a = document.createElement("a");
    a.className = `sp-deal-card${d.cheaper ? " is-cheaper" : ""}${isBest ? " is-best" : ""}`;
    a.href = href;
    a.target = "_blank";
    a.rel = "noopener noreferrer";

    const top = makeEl("div", "sp-deal-top");
    const brand = makeEl("div", "sp-deal-brand");
    const avatarEl = makeSpStoreAvatar(storeName);
    const brandText = makeEl("div", "sp-deal-brand-text");
    brandText.appendChild(makeEl("span", "sp-deal-store", storeName));

    let isMeaningful = false;
    const priceCol = makeEl("div", "sp-deal-price-col");
    priceCol.appendChild(makeEl("strong", "sp-deal-price", Number.isFinite(d.price_paise) ? formatPaise(d.price_paise) : "Check price"));
    if (d.cheaper && Number.isFinite(d.diff_paise) && d.diff_paise > 0) {
      const pct = Number.isFinite(currentPaise) && currentPaise > 0
        ? Math.round((d.diff_paise / currentPaise) * 100)
        : 0;
      isMeaningful = d.diff_paise >= 1000 || pct >= 1;
      priceCol.appendChild(
        makeEl(
          "span",
          "sp-deal-save",
          isMeaningful
            ? `Save ${formatPaise(d.diff_paise)}${pct >= 1 ? ` · ${pct}%` : ""}`
            : `${formatPaise(d.diff_paise)} less`,
        ),
      );
    } else if (Number.isFinite(d.price_paise) && Number.isFinite(currentPaise)) {
      if (d.price_paise === currentPaise) {
        priceCol.appendChild(makeEl("span", "sp-deal-same", "Same price"));
      } else if (d.price_paise > currentPaise) {
        priceCol.appendChild(makeEl("span", "sp-deal-more", `+${formatPaise(d.price_paise - currentPaise)}`));
      }
    }
    if (isBest) brandText.appendChild(makeEl("span", "sp-deal-best-tag", isMeaningful ? "Best deal" : "Lowest price"));
    brand.append(avatarEl, brandText);
    top.append(brand, priceCol);

    a.appendChild(top);
    if (d.title) a.appendChild(makeEl("div", "sp-deal-title", d.title));
    const cleanedNote = cleanSpDealNote(d.note);
    if (cleanedNote) a.appendChild(makeEl("div", "sp-deal-note", cleanedNote));

    const foot = makeEl("div", "sp-deal-foot");
    if (d.url_verified !== false) {
      const ver = makeEl("span", "sp-deal-verified");
      ver.appendChild(makeEl("span", "sp-deal-vdot"));
      ver.appendChild(document.createTextNode("Verified link"));
      foot.appendChild(ver);
    } else {
      foot.appendChild(document.createElement("span"));
    }
    foot.appendChild(makeEl("span", "sp-deal-cta", `Open on ${storeName} ↗`));
    a.appendChild(foot);
    outBox.appendChild(a);
  });
  outBox.classList.remove("hidden");
}

const spDealCache = new Map();
const spAutoSearched = new Set();

function cleanSpDealQuery(name) {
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

function runSidepanelDealRadar(btn, outBox, query, merchant, currentPaise) {
  if (!query || !outBox || !chrome.runtime?.sendMessage) return;
  const cleanQ = cleanSpDealQuery(query) || query;
  const ck = `${merchant}|${cleanQ}|${currentPaise || 0}`;
  if (spDealCache.has(ck)) {
    const cached = spDealCache.get(ck);
    renderSidepanelDeals(outBox, cached.deals || [], currentPaise);
    if (btn) btn.textContent = cached.cheapest_saving_paise > 0 ? `Cheaper found — save ${formatPaise(cached.cheapest_saving_paise)}` : "Refresh deals";
    return;
  }
  if (btn) { btn.disabled = true; btn.textContent = "Searching Indian stores…"; }
  outBox.replaceChildren(makeEl("div", "sp-deal-empty", "Finding exact same product on cheaper Indian stores…"));
  outBox.classList.remove("hidden");
  chrome.runtime.sendMessage(
    {
      type: "FIND_CHEAPER_DEALS",
      query: cleanQ,
      current_merchant: merchant,
      current_price_paise: currentPaise,
    },
    (resp) => {
      if (btn) btn.disabled = false;
      if (chrome.runtime.lastError || !resp?.ok) {
        if (btn) btn.textContent = "Retry cheaper search";
        outBox.replaceChildren(makeEl("div", "sp-deal-empty", resp?.error || "Could not search deals right now."));
        return;
      }
      const data = resp.data || {};
      spDealCache.set(ck, data);
      if (btn) {
        btn.textContent = data.cheapest_saving_paise > 0
          ? `Cheaper found — save ${formatPaise(data.cheapest_saving_paise)}`
          : "Refresh deals";
      }
      renderSidepanelDeals(outBox, data.deals || [], currentPaise);
    },
  );
}

function renderCompareBox(activeCart, peerIntercepts, currentPaise) {
  if (!compareBoxEl || !activeCart?.merchant) return;
  const merchant = activeCart.merchant;
  const firstItem = activeCart.items?.[0]?.name || activeCart.raw?.items?.[0]?.name || "";

  const matches = StoreHelpers?.findBestPeerComparisons
    ? StoreHelpers.findBestPeerComparisons(activeCart, peerIntercepts, currentPaise, 2)
    : [];
  const deepLinks = StoreHelpers?.getComparePeers?.(merchant, firstItem, 4) || [];

  if (matches.length === 0 && deepLinks.length === 0 && !firstItem) {
    compareBoxEl.classList.add("hidden");
    return;
  }

  let html = `<div class="compare-head"><span>Compare on other stores</span><span>${matches.some((m) => m.itemMatched) ? "Item matched" : matches.length ? "Live tab totals" : "Live deal finder"}</span></div>`;

  for (const peer of matches) {
    const scopeLabel = peer.itemMatched ? "Same item · " : "";
    if (peer.cheaper) {
      html += `
        <div class="compare-winner">
          <span>${scopeLabel}${escapeHtml(peer.merchant)} is ${formatPaise(peer.diffPaise)} cheaper (${formatPaise(peer.total_paise)})</span>
          <button type="button" class="compare-switch-btn" data-switch-tab="${peer.tabId}">Switch</button>
        </div>`;
    } else {
      const extra = Math.abs(peer.diffPaise);
      html += `
        <div class="compare-alt">
          <span>${scopeLabel}${escapeHtml(peer.merchant)}: ${formatPaise(peer.total_paise)}${extra ? ` (+${formatPaise(extra)})` : " (same)"}</span>
          <button type="button" class="compare-switch-btn" data-switch-tab="${peer.tabId}">View</button>
        </div>`;
    }
  }

  if (firstItem && firstItem.length >= 3) {
    html += `<button type="button" id="cmp-find-deals-btn" class="deal-radar-btn">Find cheaper listing for this item →</button><div id="cmp-deals-box" class="sp-deals-box hidden"></div>`;
  }

  if (deepLinks.length > 0 && !firstItem) {
    html += `<div class="compare-peers">${deepLinks
      .map(
        (p) =>
          `<a class="compare-peer-link" href="${escapeHtml(p.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(p.name)} ↗</a>`,
      )
      .join("")}</div>`;
  }

  compareBoxEl.innerHTML = html;
  compareBoxEl.querySelectorAll("[data-switch-tab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const tabId = Number(btn.dataset.switchTab);
      if (Number.isFinite(tabId) && chrome.runtime?.sendMessage) {
        chrome.runtime.sendMessage({ type: "SWITCH_TO_TAB", tabId });
      }
    });
  });
  const cBtn = compareBoxEl.querySelector("#cmp-find-deals-btn");
  const cBox = compareBoxEl.querySelector("#cmp-deals-box");
  if (cBtn && cBox) {
    cBtn.addEventListener("click", () => runSidepanelDealRadar(cBtn, cBox, firstItem, merchant, currentPaise));
    const autoKey = `${merchant}|${cleanSpDealQuery(firstItem)}|${currentPaise || 0}`;
    if (spDealCache.has(autoKey) || !spAutoSearched.has(autoKey)) {
      spAutoSearched.add(autoKey);
      runSidepanelDealRadar(cBtn, cBox, firstItem, merchant, currentPaise);
    }
  }
  compareBoxEl.classList.remove("hidden");
}

if (typeof chrome !== "undefined" && chrome.storage?.onChanged) {
  chrome.storage.onChanged.addListener((changes, area) => {
    if ((!area || area === "local") && changes.micGrantedAt?.newValue) {
      lvEnableMicBtn?.classList.add("hidden");
      document.getElementById("plan-enable-mic-btn")?.classList.add("hidden");
      if (lvStage?.dataset.state === "idle" && /microphone/i.test(lvStateEl?.textContent || "")) {
        lvSetVisualState("idle", "Ready to talk", "Microphone saved — tap Start Voice to talk live.");
      }
    }
    if ((!area || area === "local") && changes.languageCode?.newValue && lvLangSelect) {
      lvLangSelect.value = changes.languageCode.newValue;
    }
    if ((!area || area === "local") && !(changes.passiveHistory && Object.keys(changes).length === 1)) {
      refresh();
      lvSyncCartAndLang();
    }
  });
}

activeCartEl.innerHTML = buildIdleHtml();
syncSnow();
followTab();
