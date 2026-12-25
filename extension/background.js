importScripts("ledger.js");

const Ledger = self.RukPayLedger;

const DEFAULT_STATE = {
  apiBase: "http://localhost:8000",
  languageCode: "hi-IN",
  theme: "light",
  holidaySnow: true,
  passiveHistory: [],
  savingsVault: Ledger.emptyLedger(),
  lastInterceptByTab: {},
  lastIntercept: null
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
        48: `icons/icon48${suffix}.png`,
        128: `icons/icon128${suffix}.png`
      }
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
    holidaySnow: data.holidaySnow !== false,
    passiveHistory: Array.isArray(data.passiveHistory) ? data.passiveHistory : [],
    savingsVault: migratedVault,
    lastInterceptByTab: data.lastInterceptByTab && typeof data.lastInterceptByTab === "object" ? data.lastInterceptByTab : {},
    lastIntercept: data.lastIntercept || null
  };
}

function summarizePassiveHistory(history) {
  const now = Date.now();
  const weekAgo = now - 7 * 24 * 60 * 60 * 1000;
  const recent = history.filter((h) => h.ts >= weekAgo);
  const lateNight = recent.filter((h) => h.hour >= 22 || h.hour <= 3);
  const merchantCounts = {};
  for (const h of recent) {
    merchantCounts[h.merchant] = (merchantCounts[h.merchant] || 0) + 1;
  }
  return {
    checkouts_this_week: recent.length,
    late_night_checkouts: lateNight.length,
    merchant_counts: merchantCounts,
    total_junk_exposed_inr: Math.round(
      recent.reduce((acc, h) => acc + (Number(h.junkTotal) || 0), 0)
    )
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
      fallback_used: Boolean(copy.audio.fallback_used)
    };
  }
  return copy;
}

chrome.runtime.onInstalled.addListener(async () => {
  await withStorageLock(async () => {
    const existing = await chrome.storage.local.get(["savingsVault", "theme"]);
    const migrated = Ledger.migrateLedger(existing.savingsVault, Date.now());
    await chrome.storage.local.set({
      ...(existing.savingsVault ? {} : DEFAULT_STATE),
      savingsVault: migrated
    });
    applyToolbarIcon(existing.theme === "dark" ? "dark" : "light");
  });
  if (chrome.sidePanel && chrome.sidePanel.setPanelBehavior) {
    chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});
  }
});

chrome.runtime.onStartup.addListener(async () => {
  const { theme } = await chrome.storage.local.get("theme");
  applyToolbarIcon(theme === "dark" ? "dark" : "light");
});

chrome.tabs?.onRemoved?.addListener((tabId) => {
  withStorageLock(async () => {
    const { lastInterceptByTab } = await chrome.storage.local.get("lastInterceptByTab");
    if (lastInterceptByTab && lastInterceptByTab[tabId]) {
      const next = { ...lastInterceptByTab };
      delete next[tabId];
      await chrome.storage.local.set({ lastInterceptByTab: next });
    }
  });
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  (async () => {
    try {
      const state = await getState();
      const tabId = sender.tab?.id ?? message.tabId ?? null;

      if (message.type === "GET_STATE") {
        let activeTabIntercept = state.lastIntercept;
        if (typeof message.activeTabId === "number" && state.lastInterceptByTab[message.activeTabId]) {
          activeTabIntercept = state.lastInterceptByTab[message.activeTabId];
        } else if (chrome.tabs?.query) {
          const [tab] = await chrome.tabs.query({ active: true, currentWindow: true }).catch(() => []);
          if (tab?.id != null && state.lastInterceptByTab[tab.id]) {
            activeTabIntercept = state.lastInterceptByTab[tab.id];
          }
        }
        // Persist expired pause pruning cleanly
        await withStorageLock(async () => {
          const fresh = await getState();
          await chrome.storage.local.set({ savingsVault: fresh.savingsVault });
        });
        sendResponse({
          ok: true,
          state: { ...state, lastIntercept: activeTabIntercept },
          summary: summarizePassiveHistory(state.passiveHistory),
          totals: Ledger.getActiveTotals(state.savingsVault, Date.now())
        });
        return;
      }

      if (message.type === "SET_PREFS") {
        await withStorageLock(async () => {
          const next = {};
          if (message.languageCode) next.languageCode = message.languageCode;
          if (message.apiBase) next.apiBase = String(message.apiBase).trim().replace(/\/+$/, "");
          if (message.theme === "light" || message.theme === "dark") {
            next.theme = message.theme;
            applyToolbarIcon(message.theme);
          }
          if (typeof message.holidaySnow === "boolean") {
            next.holidaySnow = message.holidaySnow;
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

      if (message.type === "INTERCEPT_CHECKOUT") {
        const payload = { ...(message.payload || {}) };
        // Never forward full checkout URLs to the backend
        delete payload.url;
        const source = payload.source === "simulator" ? "simulator" : "merchant_dom";
        const passiveSummary = summarizePassiveHistory(state.passiveHistory);
        const body = {
          ...payload,
          source,
          language_code: message.languageCode || state.languageCode,
          hour_local: payload.hour_local ?? new Date().getHours(),
          passive_stats: {
            checkouts_this_week: passiveSummary.checkouts_this_week,
            late_night_checkouts: passiveSummary.late_night_checkouts
          },
          include_audio: true
        };

        const resp = await fetch(`${state.apiBase}/api/intercept`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body)
        });

        const data = await resp.json().catch(() => ({}));
        if (!resp.ok) {
          throw new Error(data.detail || `Backend returned HTTP ${resp.status}`);
        }

        const cartId = payload.cartId || Ledger.makeStableCartId({
          merchant: data.merchant,
          items: payload.items || [],
          source
        });

        const storedEntry = {
          ...stripHeavyAudioForStorage(data),
          cartId,
          source,
          tabId,
          capturedAt: Date.now()
        };

        const entry = {
          ts: Date.now(),
          cartId,
          merchant: data.merchant,
          total: data.total,
          subtotal: data.subtotal,
          junkTotal: data.junk_total,
          hour: data.hour_local,
          riskScore: data.analysis?.risk_score ?? 0,
          verdict: data.analysis?.verdict || "STRIP_FIRST",
          source
        };

        const resultState = await withStorageLock(async () => {
          const fresh = await getState();
          const nextHistory = [entry, ...fresh.passiveHistory].slice(0, 100);
          const nextVault = {
            ...fresh.savingsVault,
            interceptCount: (fresh.savingsVault.interceptCount || 0) + 1
          };
          const nextByTab = { ...fresh.lastInterceptByTab };
          if (tabId != null) nextByTab[tabId] = storedEntry;

          await chrome.storage.local.set({
            passiveHistory: nextHistory,
            savingsVault: nextVault,
            lastInterceptByTab: nextByTab,
            lastIntercept: storedEntry
          });
          return { nextHistory, nextVault };
        });

        if (tabId != null) {
          const score = entry.riskScore;
          const color = score >= 70 ? "#ef4444" : score >= 45 ? "#f59e0b" : "#10b981";
          chrome.action.setBadgeText({ text: String(score), tabId }).catch(() => {});
          chrome.action.setBadgeBackgroundColor({ color, tabId }).catch(() => {});
        }

        // Return full live audio to the immediate overlay caller, without persisting base64 in storage
        sendResponse({
          ok: true,
          data: { ...data, cartId, source },
          passiveSummary: summarizePassiveHistory(resultState.nextHistory),
          savingsVault: resultState.nextVault
        });
        return;
      }

      if (message.type === "TRANSLATE_TEXT") {
        const resp = await fetch(`${state.apiBase}/api/translate`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            text: String(message.text || "").slice(0, 2000),
            source_language_code: message.sourceLanguageCode || "en-IN",
            target_language_code: message.targetLanguageCode || state.languageCode,
            mode: message.mode || "formal"
          })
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
          const cartId = String(message.cartId || Ledger.makeStableCartId({
            merchant: message.merchant,
            items: message.items || [],
            source: message.source === "simulator" ? "simulator" : "live_merchant"
          }));
          const source = message.source === "simulator" ? "simulator" : "live_merchant";

          if (message.kind === "verified_saving") {
            const out = Ledger.recordVerifiedSaving(
              fresh.savingsVault,
              {
                actionId: message.actionId || `save:${cartId}:${amountPaise}`,
                cartId,
                amountPaise,
                merchant: message.merchant,
                source,
                note: message.note
              },
              now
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
                note: message.note
              },
              now
            );
            await chrome.storage.local.set({ savingsVault: out.vault });
            return { ok: true, ...out };
          }

          if (message.kind === "freeze") {
            const out = Ledger.startVoluntaryPause(
              fresh.savingsVault,
              {
                cartId,
                amountPaise,
                merchant: message.merchant,
                source,
                note: message.note || "Voluntary 2-hour pause"
              },
              now
            );
            await chrome.storage.local.set({ savingsVault: out.vault });
            return { ok: true, ...out };
          }

          if (message.kind === "resume") {
            const out = Ledger.resumeVoluntaryPause(fresh.savingsVault, cartId, now);
            await chrome.storage.local.set({ savingsVault: out.vault });
            return { ok: true, ...out };
          }

          return { ok: false, error: `Unsupported saving kind: ${message.kind}` };
        });

        sendResponse(result.ok
          ? { ok: true, savingsVault: result.vault, meta: result }
          : { ok: false, error: result.error });
        return;
      }

      if (message.type === "CLEAR_VAULT") {
        await withStorageLock(async () => {
          await chrome.storage.local.set({
            passiveHistory: [],
            savingsVault: Ledger.emptyLedger(),
            lastInterceptByTab: {},
            lastIntercept: null
          });
        });
        sendResponse({ ok: true });
        return;
      }

      sendResponse({ ok: false, error: `Unknown message type: ${message.type}` });
    } catch (err) {
      sendResponse({ ok: false, error: String(err.message || err) });
    }
  })();

  return true;
});
