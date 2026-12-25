const DEFAULT_STATE = {
  apiBase: "http://localhost:8000",
  languageCode: "hi-IN",
  theme: "light",
  holidaySnow: true,
  passiveHistory: [],
  savingsVault: {
    junkSavedInr: 0,
    impulseFrozenInr: 0,
    interceptCount: 0,
    frozenCarts: []
  },
  lastIntercept: null
};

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
  return {
    apiBase: data.apiBase || DEFAULT_STATE.apiBase,
    languageCode: data.languageCode || DEFAULT_STATE.languageCode,
    theme: data.theme === "dark" ? "dark" : "light",
    holidaySnow: data.holidaySnow !== false,
    passiveHistory: Array.isArray(data.passiveHistory) ? data.passiveHistory : [],
    savingsVault: data.savingsVault || DEFAULT_STATE.savingsVault,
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

chrome.runtime.onInstalled.addListener(async () => {
  const existing = await chrome.storage.local.get(["savingsVault", "theme"]);
  if (!existing.savingsVault) {
    await chrome.storage.local.set(DEFAULT_STATE);
  }
  applyToolbarIcon(existing.theme === "dark" ? "dark" : "light");
  if (chrome.sidePanel && chrome.sidePanel.setPanelBehavior) {
    chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});
  }
});

chrome.runtime.onStartup.addListener(async () => {
  const { theme } = await chrome.storage.local.get("theme");
  applyToolbarIcon(theme === "dark" ? "dark" : "light");
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  (async () => {
    try {
      const state = await getState();

      if (message.type === "GET_STATE") {
        sendResponse({ ok: true, state, summary: summarizePassiveHistory(state.passiveHistory) });
        return;
      }

      if (message.type === "SET_PREFS") {
        const next = {};
        if (message.languageCode) next.languageCode = message.languageCode;
        if (message.apiBase) next.apiBase = message.apiBase.replace(/\/+$/, "");
        if (message.theme === "light" || message.theme === "dark") {
          next.theme = message.theme;
          applyToolbarIcon(message.theme);
        }
        if (typeof message.holidaySnow === "boolean") {
          next.holidaySnow = message.holidaySnow;
        }
        await chrome.storage.local.set(next);
        sendResponse({ ok: true, ...(await getState()) });
        return;
      }

      if (message.type === "OPEN_SIDE_PANEL") {
        if (sender.tab && sender.tab.id && chrome.sidePanel?.open) {
          await chrome.sidePanel.open({ tabId: sender.tab.id });
        }
        sendResponse({ ok: true });
        return;
      }

      if (message.type === "INTERCEPT_CHECKOUT") {
        const payload = message.payload || {};
        const passiveSummary = summarizePassiveHistory(state.passiveHistory);
        const body = {
          ...payload,
          language_code: message.languageCode || state.languageCode,
          hour_local: payload.hour_local ?? new Date().getHours(),
          passive_stats: passiveSummary,
          include_audio: true
        };

        const resp = await fetch(`${state.apiBase}/api/intercept`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body)
        });

        const data = await resp.json();
        if (!resp.ok) {
          throw new Error(data.detail || `Backend returned ${resp.status}`);
        }

        const entry = {
          ts: Date.now(),
          merchant: data.merchant,
          total: data.total,
          subtotal: data.subtotal,
          junkTotal: data.junk_total,
          hour: data.hour_local,
          riskScore: data.analysis?.risk_score ?? 0,
          verdict: data.analysis?.verdict || "STRIP_FIRST"
        };

        const nextHistory = [entry, ...state.passiveHistory].slice(0, 100);
        const nextVault = {
          ...state.savingsVault,
          interceptCount: (state.savingsVault.interceptCount || 0) + 1
        };

        await chrome.storage.local.set({
          passiveHistory: nextHistory,
          savingsVault: nextVault,
          lastIntercept: { ...data, capturedAt: Date.now() }
        });

        // Update toolbar badge with risk score
        if (sender.tab && sender.tab.id) {
          const score = entry.riskScore;
          const color = score >= 70 ? "#ef4444" : score >= 45 ? "#f59e0b" : "#10b981";
          chrome.action.setBadgeText({ text: String(score), tabId: sender.tab.id }).catch(() => {});
          chrome.action.setBadgeBackgroundColor({ color, tabId: sender.tab.id }).catch(() => {});
        }

        sendResponse({
          ok: true,
          data,
          passiveSummary: summarizePassiveHistory(nextHistory),
          savingsVault: nextVault
        });
        return;
      }

      if (message.type === "TRANSLATE_TEXT") {
        const resp = await fetch(`${state.apiBase}/api/translate`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            text: String(message.text || ""),
            source_language_code: message.sourceLanguageCode || "en-IN",
            target_language_code: message.targetLanguageCode || state.languageCode,
            mode: message.mode || "formal"
          })
        });
        const data = await resp.json();
        if (!resp.ok) {
          throw new Error(data.detail || `Backend returned ${resp.status}`);
        }
        sendResponse({ ok: true, data });
        return;
      }

      if (message.type === "RECORD_SAVING") {
        const { kind, amount, merchant, note } = message;
        const amt = Math.max(0, Math.round(Number(amount) || 0));
        const vault = { ...state.savingsVault };
        if (kind === "junk") {
          vault.junkSavedInr = (vault.junkSavedInr || 0) + amt;
        } else if (kind === "freeze") {
          vault.impulseFrozenInr = (vault.impulseFrozenInr || 0) + amt;
          vault.frozenCarts = [
            {
              merchant: merchant || "Checkout",
              amount: amt,
              note: note || "Frozen for 2 hours",
              unlockAt: Date.now() + 2 * 60 * 60 * 1000,
              createdAt: Date.now()
            },
            ...(vault.frozenCarts || [])
          ].slice(0, 20);
        }
        await chrome.storage.local.set({ savingsVault: vault });
        sendResponse({ ok: true, savingsVault: vault });
        return;
      }

      if (message.type === "CLEAR_VAULT") {
        await chrome.storage.local.set({
          passiveHistory: [],
          savingsVault: DEFAULT_STATE.savingsVault,
          lastIntercept: null
        });
        sendResponse({ ok: true });
        return;
      }

      sendResponse({ ok: false, error: `Unknown message type: ${message.type}` });
    } catch (err) {
      sendResponse({ ok: false, error: String(err.message || err) });
    }
  })();

  return true; // keep async channel open
});
