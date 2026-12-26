importScripts("ledger.js");

const Ledger = self.RukPayLedger;

const DEFAULT_STATE = {
  apiBase: "http://localhost:8000",
  languageCode: "hi-IN",
  theme: "light",
  holidaySnow: false,
  autoPlayAudio: false,
  muted: false,
  budgetLimitPaise: null,
  dailyLimitPaise: null,
  weeklyLimitPaise: null,
  micGrantedAt: null,
  passiveHistory: [],
  savingsVault: Ledger.emptyLedger(),
  lastInterceptByTab: {},
  lastIntercept: null,
};

// Serialize storage mutations to eliminate read-modify-write races
let storageQueue = Promise.resolve();
function withStorageLock(fn) {
  const next = storageQueue.then(fn, fn);
  storageQueue = next.catch(() => {});
  return next;
}

function applyToolbarIcon(theme) {
  const suffix = theme === "dark" ? "-dark" : "-light";
  chrome.action
    .setIcon({
      path: {
        16: `icons/icon16${suffix}.png`,
        32: `icons/icon32${suffix}.png`,
        48: `icons/icon48${suffix}.png`,
        128: `icons/icon128${suffix}.png`,
      },
    })
    .catch(() => {});
}

async function getState() {
  const data = await chrome.storage.local.get(Object.keys(DEFAULT_STATE));
  const migratedVault = Ledger.migrateLedger(data.savingsVault, Date.now());
  return {
    apiBase: data.apiBase || DEFAULT_STATE.apiBase,
    languageCode: data.languageCode || DEFAULT_STATE.languageCode,
    theme: data.theme === "dark" ? "dark" : "light",
    holidaySnow: data.holidaySnow === true,
    autoPlayAudio: data.autoPlayAudio === true,
    muted: data.muted === true,
    budgetLimitPaise:
      Number.isFinite(Number(data.budgetLimitPaise)) && data.budgetLimitPaise !== null
        ? Math.max(0, Math.round(Number(data.budgetLimitPaise)))
        : null,
    dailyLimitPaise:
      Number.isFinite(Number(data.dailyLimitPaise)) && data.dailyLimitPaise !== null
        ? Math.max(0, Math.round(Number(data.dailyLimitPaise)))
        : null,
    weeklyLimitPaise:
      Number.isFinite(Number(data.weeklyLimitPaise)) && data.weeklyLimitPaise !== null
        ? Math.max(0, Math.round(Number(data.weeklyLimitPaise)))
        : null,
    micGrantedAt: data.micGrantedAt || null,
    passiveHistory: Array.isArray(data.passiveHistory)
      ? data.passiveHistory
      : [],
    savingsVault: migratedVault,
    lastInterceptByTab:
      data.lastInterceptByTab && typeof data.lastInterceptByTab === "object"
        ? data.lastInterceptByTab
        : {},
    lastIntercept: data.lastIntercept || null,
  };
}

function summarizePassiveHistory(history) {
  const now = Date.now();
  const weekAgo = now - 7 * 24 * 60 * 60 * 1000;
  const recent = history.filter(
    (h) => h.ts >= weekAgo && h.source !== "simulator",
  );
  const lateNight = recent.filter((h) => h.hour >= 22 || h.hour <= 3);
  const merchantCounts = {};
  const merchantSpendPaise = {};
  let platformFeesPaise = 0;
  let deliveryFeesPaise = 0;
  let optionalExpensesPaise = 0;
  let extraChargesPaise = 0;
  let totalReviewedPaise = 0;
  for (const h of recent) {
    merchantCounts[h.merchant] = (merchantCounts[h.merchant] || 0) + 1;
    const tPaise = Math.max(0, Math.round(Number(h.totalPaise) || (Number(h.total) || 0) * 100));
    merchantSpendPaise[h.merchant] = (merchantSpendPaise[h.merchant] || 0) + tPaise;
    totalReviewedPaise += tPaise;
    platformFeesPaise += Math.max(0, Math.round(Number(h.platformPaise) || 0));
    deliveryFeesPaise += Math.max(0, Math.round(Number(h.deliveryPaise) || 0));
    optionalExpensesPaise += Math.max(0, Math.round(Number(h.optionalPaise) || 0));
    extraChargesPaise += Math.max(
      0,
      Math.round(Number(h.extraChargesPaise) || (Number(h.junkTotal) || 0) * 100),
    );
  }
  return {
    checkouts_this_week: recent.length,
    late_night_checkouts: lateNight.length,
    merchant_counts: merchantCounts,
    merchant_spend_paise: merchantSpendPaise,
    total_reviewed_paise: totalReviewedPaise,
    platform_fees_paise: platformFeesPaise,
    delivery_fees_paise: deliveryFeesPaise,
    optional_expenses_paise: optionalExpensesPaise,
    extra_charges_paise: extraChargesPaise,
    total_junk_exposed_inr: Math.round(extraChargesPaise / 100),
  };
}

function stripHeavyAudioForStorage(data) {
  // Never persist base64 audio blobs indefinitely in chrome.storage.local
  const copy = { ...data };
  if (copy.audio && typeof copy.audio === "object") {
    copy.audio = {
      available: Boolean(copy.audio.audio_base64),
      model: copy.audio.model || null,
      speaker: copy.audio.speaker || null,
      language_code: copy.audio.language_code || null,
      fallback_used: Boolean(copy.audio.fallback_used),
    };
  }
  return copy;
}

// Register immediately, even when installation and the first toolbar click race.
chrome.sidePanel?.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});
chrome.runtime.onInstalled.addListener(async () => {
  await withStorageLock(async () => {
    const existing = await chrome.storage.local.get(["savingsVault", "theme"]);
    const migrated = Ledger.migrateLedger(existing.savingsVault, Date.now());
    await chrome.storage.local.set({
      ...(existing.savingsVault ? {} : DEFAULT_STATE),
      savingsVault: migrated,
    });
    applyToolbarIcon(existing.theme === "dark" ? "dark" : "light");
  });
});

chrome.runtime.onStartup.addListener(async () => {
  const { theme } = await chrome.storage.local.get("theme");
  applyToolbarIcon(theme === "dark" ? "dark" : "light");
});

const latest = new Map();
function clearScan(tabId) {
  latest.delete(tabId);
  chrome.action.setBadgeText({ text: "", tabId }).catch(() => {});
  return withStorageLock(async () => {
    const { lastInterceptByTab: map = {} } =
      await chrome.storage.local.get("lastInterceptByTab");
    if (!map[tabId]) return;
    delete map[tabId];
    await chrome.storage.local.set({
      lastInterceptByTab: map,
      lastIntercept: null,
    });
  });
}
chrome.tabs.onRemoved.addListener(clearScan);
chrome.tabs.onUpdated.addListener((id, change) => {
  if (change.status === "loading") clearScan(id);
});
chrome.runtime.onStartup.addListener(() =>
  chrome.storage.local.set({ lastInterceptByTab: {}, lastIntercept: null }),
);
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  (async () => {
    try {
      const state = await getState();
      const tabId = sender.tab?.id ?? message.tabId ?? null;

      if (message.type === "GET_STATE") {
        const activeId =
          message.activeTabId ??
          (await chrome.tabs.query({ active: true, currentWindow: true }))[0]
            ?.id;
        const activeTabIntercept = state.lastInterceptByTab[activeId] || null;
        sendResponse({
          ok: true,
          state: {
            ...state,
            lastInterceptByTab: {},
            lastIntercept: activeTabIntercept,
          },
          summary: summarizePassiveHistory(state.passiveHistory),
          totals: Ledger.getActiveTotals(state.savingsVault, Date.now()),
        });
        return;
      }

      if (message.type === "SET_PREFS") {
        await withStorageLock(async () => {
          const next = {};
          if (message.languageCode) next.languageCode = message.languageCode;
          if (message.apiBase)
            next.apiBase = String(message.apiBase).trim().replace(/\/+$/, "");
          if (message.theme === "light" || message.theme === "dark") {
            next.theme = message.theme;
            applyToolbarIcon(message.theme);
          }
          if (typeof message.holidaySnow === "boolean") {
            next.holidaySnow = message.holidaySnow;
          }
          if (typeof message.autoPlayAudio === "boolean") {
            next.autoPlayAudio = message.autoPlayAudio;
          }
          if (typeof message.muted === "boolean") {
            next.muted = message.muted;
          }
          for (const k of ["budgetLimitPaise", "dailyLimitPaise", "weeklyLimitPaise"]) {
            if (Object.prototype.hasOwnProperty.call(message, k)) {
              const v = message[k];
              next[k] = v === null || v === "" ? null : Math.max(0, Math.round(Number(v) || 0));
            }
          }
          await chrome.storage.local.set(next);
        });
        sendResponse({ ok: true, ...(await getState()) });
        return;
      }

      if (message.type === "OPEN_SIDE_PANEL") {
        if (sender.tab?.id && chrome.sidePanel?.open) {
          await chrome.sidePanel.open({ tabId: sender.tab.id });
        }
        sendResponse({ ok: true });
        return;
      }

      if (message.type === "OPEN_MIC_PERMISSION") {
        const url = chrome.runtime.getURL("mic-permission.html");
        if (chrome.tabs?.create) {
          await chrome.tabs.create({ url });
        }
        sendResponse({ ok: true, url });
        return;
      }

      if (message.type === "LOCAL_REVIEW") {
        const merchant = message.merchant;
        if (
          sender.tab ||
          ![
            "Amazon",
            "Flipkart",
            "Zepto",
            "Zomato",
            "Blinkit",
            "Swiggy",
            "Myntra",
          ].includes(merchant)
        ) {
          sendResponse({ ok: false });
          return;
        }
        await withStorageLock(async () => {
          const fresh = await getState();
          // Session ids contain no store data. Session storage survives worker suspension.
          const key = "review:" + message.session;
          if (chrome.storage.session && message.session) {
            if ((await chrome.storage.session.get(key))[key]) return;
            await chrome.storage.session.set({ [key]: true });
          }
          const entry = {
            merchant,
            source: "merchant_dom",
            ts: Date.now(),
            hour: new Date().getHours(),
            totalPaise: Math.max(0, Math.round(Number(message.totalPaise) || 0)),
            platformPaise: Math.max(0, Math.round(Number(message.platformPaise) || 0)),
            deliveryPaise: Math.max(0, Math.round(Number(message.deliveryPaise) || 0)),
            optionalPaise: Math.max(0, Math.round(Number(message.optionalPaise) || 0)),
            extraChargesPaise: Math.max(0, Math.round(Number(message.extraChargesPaise) || 0)),
          };
          await chrome.storage.local.set({
            passiveHistory: [entry, ...fresh.passiveHistory].slice(0, 100),
          });
        });
        sendResponse({ ok: true });
        return;
      }

      if (message.type === "DEMO_CHANGED" && sender.tab) {
        await clearScan(sender.tab.id);
        sendResponse({ok: true});
        return;
      }
      if (message.type === "INTERCEPT_CHECKOUT") {
        const token = {};
        latest.set(tabId, token);
        const payload = { ...(message.payload || {}) };
        // Never forward full checkout URLs to the backend
        delete payload.url;
        const source =
          payload.source === "simulator" ? "simulator" : "merchant_dom";
        const passiveSummary = summarizePassiveHistory(state.passiveHistory);
        const body = {
          merchant: payload.merchant,
          subtotal_paise: payload.subtotal_paise,
          total_paise: payload.total_paise,
          fees: payload.fees,
          source,
          language_code: message.languageCode || state.languageCode,
          hour_local: payload.hour_local ?? new Date().getHours(),
          passive_stats: {
            checkouts_this_week: passiveSummary.checkouts_this_week,
            late_night_checkouts: passiveSummary.late_night_checkouts,
          },
          include_audio: true,
        };

        const resp = await fetch(`${state.apiBase}/api/intercept`, {
          method: "POST",
          signal: AbortSignal.timeout(25000),
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });

        const data = await resp.json().catch(() => ({}));
        if (!resp.ok) {
          throw new Error(
            data.detail || `Backend returned HTTP ${resp.status}`,
          );
        }

        const cartId =
          payload.cartId ||
          Ledger.makeStableCartId({
            merchant: data.merchant,
            items: payload.items || [],
            source,
          });

        const storedEntry = {
          ...stripHeavyAudioForStorage(data),
          cartId,
          source,
          tabId,
          capturedAt: Date.now(),
        };

        const entry = {
          ts: Date.now(),
          cartId,
          merchant: data.merchant,
          total: data.total,
          subtotal: data.subtotal,
          junkTotal: data.junk_total,
          hour: data.hour_local,
          riskScore: data.analysis?.risk_score ?? null,
          verdict: data.analysis?.verdict || "STRIP_FIRST",
          source,
        };

        const resultState = await withStorageLock(async () => {
          const fresh = await getState();
          if (latest.get(tabId) !== token) throw new Error("Checkout changed");
          const nextHistory = [entry, ...fresh.passiveHistory].slice(0, 100);
          const nextVault = {
            ...fresh.savingsVault,
            interceptCount: (fresh.savingsVault.interceptCount || 0) + 1,
          };
          const nextByTab = { ...fresh.lastInterceptByTab };
          if (tabId != null) nextByTab[tabId] = storedEntry;

          await chrome.storage.local.set({
            passiveHistory: nextHistory,
            savingsVault: nextVault,
            lastInterceptByTab: nextByTab,
            lastIntercept: null,
          });
          return { nextHistory, nextVault };
        });

        if (tabId != null && Number.isFinite(entry.riskScore)) {
          const score = entry.riskScore;
          const color =
            score >= 70 ? "#ef4444" : score >= 45 ? "#f59e0b" : "#10b981";
          chrome.action
            .setBadgeText({ text: String(score), tabId })
            .catch(() => {});
          chrome.action
            .setBadgeBackgroundColor({ color, tabId })
            .catch(() => {});
        }

        // Return full live audio to the immediate overlay caller, without persisting base64 in storage
        sendResponse({
          ok: true,
          data: { ...data, cartId, source },
          passiveSummary: summarizePassiveHistory(resultState.nextHistory),
          savingsVault: resultState.nextVault,
        });
        return;
      }

      if (message.type === "TRANSLATE_TEXT") {
        const resp = await fetch(`${state.apiBase}/api/translate`, {
          method: "POST",
          signal: AbortSignal.timeout(25000),
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            text: String(message.text || "").slice(0, 2000),
            source_language_code: message.sourceLanguageCode || "en-IN",
            target_language_code:
              message.targetLanguageCode || state.languageCode,
            mode: message.mode || "formal",
          }),
        });
        const data = await resp.json().catch(() => ({}));
        if (!resp.ok) {
          throw new Error(
            data.detail || `Backend returned HTTP ${resp.status}`,
          );
        }
        if (!data.amounts_verified) throw Error("Translation changed the bill amounts.");
        sendResponse({ ok: true, data });
        return;
      }

      if (message.type === "ASK_RUKPAY") {
        const resp = await fetch(`${state.apiBase}/api/ask`, {
          method: "POST",
          signal: AbortSignal.timeout(25000),
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            question: String(message.question || "").trim().slice(0, 500),
            merchant: message.merchant || null,
            items: Array.isArray(message.items) ? message.items.slice(0, 50) : [],
            fees: Array.isArray(message.fees) ? message.fees.slice(0, 50) : [],
            subtotal_paise: message.subtotal_paise ?? null,
            total_paise: message.total_paise ?? null,
            budget_limit_paise: message.budget_limit_paise ?? state.budgetLimitPaise ?? null,
            language_code: message.languageCode || state.languageCode,
            include_audio: Boolean(message.includeAudio),
            history: Array.isArray(message.history) ? message.history.slice(-8) : [],
          }),
        });
        const data = await resp.json().catch(() => ({}));
        if (!resp.ok) {
          throw new Error(data.detail || `Backend returned HTTP ${resp.status}`);
        }
        sendResponse({ ok: true, data });
        return;
      }

      if (message.type === "VOICE_CHAT") {
        const b64 = String(message.audioBase64 || "");
        if (!b64) throw new Error("Empty audio recording.");
        // Bound base64 payload (~8.5 MB binary max)
        if (b64.length > 11_600_000) throw new Error("Recording is too large. Keep turns shorter.");
        const binStr = atob(b64);
        const bytes = new Uint8Array(binStr.length);
        for (let i = 0; i < binStr.length; i++) bytes[i] = binStr.charCodeAt(i);
        const mimeType = String(message.mimeType || "audio/webm").split(";")[0].trim().toLowerCase();
        const ext = mimeType.includes("ogg") ? "ogg" : mimeType.includes("mp4") ? "mp4" : mimeType.includes("wav") ? "wav" : "webm";
        const form = new FormData();
        form.append("audio", new Blob([bytes], { type: mimeType }), `turn.${ext}`);
        form.append("language_code", message.languageCode || state.languageCode);
        form.append("include_audio", message.includeAudio === false ? "false" : "true");
        if (message.merchant) form.append("merchant", String(message.merchant).slice(0, 60));
        if (message.subtotal_paise != null) form.append("subtotal_paise", String(Math.round(Number(message.subtotal_paise) || 0)));
        if (message.total_paise != null) form.append("total_paise", String(Math.round(Number(message.total_paise) || 0)));
        if (message.budget_limit_paise != null) form.append("budget_limit_paise", String(Math.round(Number(message.budget_limit_paise) || 0)));
        form.append("fees_json", JSON.stringify(Array.isArray(message.fees) ? message.fees.slice(0, 50) : []));
        form.append("items_json", JSON.stringify(Array.isArray(message.items) ? message.items.slice(0, 50) : []));
        form.append("history_json", JSON.stringify(Array.isArray(message.history) ? message.history.slice(-8) : []));

        const resp = await fetch(`${state.apiBase}/api/voice/chat`, {
          method: "POST",
          signal: AbortSignal.timeout(60000),
          body: form,
        });
        const data = await resp.json().catch(() => ({}));
        if (!resp.ok) {
          throw new Error(data.detail || `Backend returned HTTP ${resp.status}`);
        }
        sendResponse({ ok: true, data });
        return;
      }

      if (message.type === "TTS_SPEAK") {
        const resp = await fetch(`${state.apiBase}/api/tts`, {
          method: "POST",
          signal: AbortSignal.timeout(25000),
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            text: String(message.text || "").trim().slice(0, 500),
            language_code: message.languageCode || state.languageCode,
          }),
        });
        const data = await resp.json().catch(() => ({}));
        if (!resp.ok) {
          throw new Error(data.detail || `Backend returned HTTP ${resp.status}`);
        }
        sendResponse({ ok: true, data });
        return;
      }

      if (message.type === "RECORD_SAVING") {
        const result = await withStorageLock(async () => {
          const fresh = await getState();
          const now = Date.now();
          const amountPaise =
            message.amountPaise != null
              ? Ledger.toIntPaise(message.amountPaise)
              : Ledger.rupeesToPaise(message.amount || 0);
          const cartId = String(
            message.cartId ||
              Ledger.makeStableCartId({
                merchant: message.merchant,
                items: message.items || [],
                source:
                  message.source === "simulator"
                    ? "simulator"
                    : "live_merchant",
              }),
          );
          const source =
            message.source === "simulator" ? "simulator" : "live_merchant";

          if (message.kind === "verified_saving") {
            const out = Ledger.recordVerifiedSaving(
              fresh.savingsVault,
              {
                actionId: message.actionId || `save:${cartId}:${amountPaise}`,
                cartId,
                amountPaise,
                merchant: message.merchant,
                source,
                note: message.note,
              },
              now,
            );
            await chrome.storage.local.set({ savingsVault: out.vault });
            return { ok: true, ...out };
          }

          if (message.kind === "unverified_estimate") {
            const out = Ledger.recordUnverifiedEstimate(
              fresh.savingsVault,
              {
                actionId: message.actionId || `est:${cartId}:${amountPaise}`,
                cartId,
                amountPaise,
                merchant: message.merchant,
                source,
                note: message.note,
              },
              now,
            );
            await chrome.storage.local.set({ savingsVault: out.vault });
            return { ok: true, ...out };
          }

          if (message.kind === "freeze") {
            const durMs = Number(message.durationMs) || Ledger.PAUSE_DURATION_MS;
            const out = Ledger.startVoluntaryPause(
              fresh.savingsVault,
              {
                cartId,
                amountPaise,
                merchant: message.merchant,
                source,
                durationMs: durMs,
                note: message.note || "Voluntary pause",
              },
              now,
            );
            await chrome.storage.local.set({ savingsVault: out.vault });
            return { ok: true, ...out };
          }

          if (message.kind === "resume") {
            const out = Ledger.resumeVoluntaryPause(
              fresh.savingsVault,
              cartId,
              now,
            );
            await chrome.storage.local.set({ savingsVault: out.vault });
            return { ok: true, ...out };
          }

          return {
            ok: false,
            error: `Unsupported saving kind: ${message.kind}`,
          };
        });

        sendResponse(
          result.ok
            ? { ok: true, savingsVault: result.vault, meta: result }
            : { ok: false, error: result.error },
        );
        return;
      }

      if (message.type === "CLEAR_VAULT") {
        await withStorageLock(async () => {
          await chrome.storage.local.set({
            passiveHistory: [],
            savingsVault: Ledger.emptyLedger(),
            lastInterceptByTab: {},
            lastIntercept: null,
          });
        });
        sendResponse({ ok: true });
        return;
      }

      sendResponse({
        ok: false,
        error: `Unknown message type: ${message.type}`,
      });
    } catch (err) {
      sendResponse({ ok: false, error: String(err.message || err) });
    }
  })();

  return true;
});
