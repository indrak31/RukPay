importScripts("ledger.js", "services/storage.js");

const Ledger = self.RukPayLedger;
const StoreHelpers = self.RukPayStorage;

const DEFAULT_STATE = {
  apiBase: "https://rukpay.onrender.com",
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

// Privacy-first anonymous install hash (random UUID -> SHA-256 hex, zero personal/cart/URL data)
let cachedClientHash = null;
async function getAnonClientHash() {
  if (cachedClientHash) return cachedClientHash;
  try {
    const { anonInstallId } = await chrome.storage.local.get("anonInstallId");
    let rawId = anonInstallId;
    if (!rawId) {
      rawId = crypto.randomUUID();
      await chrome.storage.local.set({ anonInstallId: rawId });
    }
    const buf = new TextEncoder().encode(`rukpay-v1:${rawId}`);
    const digest = await crypto.subtle.digest("SHA-256", buf);
    cachedClientHash = [...new Uint8Array(digest)]
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
    return cachedClientHash;
  } catch {
    return null;
  }
}

async function pingAnonActive() {
  try {
    const hash = await getAnonClientHash();
    if (!hash) return;
    const todayIst = new Date(Date.now() + 5.5 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const { lastPingDay, apiBase } = await chrome.storage.local.get(["lastPingDay", "apiBase"]);
    if (lastPingDay === todayIst) return;
    const base = String(apiBase || DEFAULT_STATE.apiBase).replace(/\/+$/, "");
    const resp = await fetch(`${base}/api/stats/ping`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-RukPay-Client": hash },
      body: JSON.stringify({ client_hash: hash }),
      signal: AbortSignal.timeout(5000),
    });
    if (resp.ok) {
      await chrome.storage.local.set({ lastPingDay: todayIst });
    }
  } catch {}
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
  pingAnonActive();
});

chrome.runtime.onStartup.addListener(async () => {
  const { theme } = await chrome.storage.local.get("theme");
  applyToolbarIcon(theme === "dark" ? "dark" : "light");
  pingAnonActive();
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
let activeVoicePort = null;
let creatingOffscreen = null;

async function ensureOffscreenDocument() {
  if (!chrome.offscreen?.createDocument) {
    throw new Error("Offscreen audio unavailable — reload RukPay at chrome://extensions.");
  }
  const existing = await chrome.runtime.getContexts?.({
    contextTypes: ["OFFSCREEN_DOCUMENT"],
  });
  if (existing && existing.length > 0) return;
  if (!creatingOffscreen) {
    creatingOffscreen = chrome.offscreen
      .createDocument({
        url: "offscreen.html",
        reasons: ["USER_MEDIA", "AUDIO_PLAYBACK"],
        justification: "One-time extension-origin microphone capture and Bulbul audio playback for RukPay live voice mode.",
      })
      .catch((err) => {
        if (!/single offscreen/i.test(String(err?.message || err))) throw err;
      })
      .finally(() => {
        creatingOffscreen = null;
      });
  }
  await creatingOffscreen;
}

async function sendToOffscreen(payload) {
  await ensureOffscreenDocument();
  try {
    return await chrome.runtime.sendMessage({ target: "offscreen", ...payload });
  } catch (err) {
    // Freshly created offscreen doc can take a moment to register onMessage
    await new Promise((r) => setTimeout(r, 180));
    return await chrome.runtime.sendMessage({ target: "offscreen", ...payload });
  }
}

// Relay events from extension-origin offscreen.js to the active floating agent port
chrome.runtime.onMessage.addListener((msg) => {
  if (msg?.target === "voice-relay" && activeVoicePort) {
    try { activeVoicePort.postMessage(msg); } catch { activeVoicePort = null; }
  }
});

// One-time mic voice port for floating overlays (Swiggy/Zomato/Blinkit/Amazon/etc. + localhost)
chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== "rukpay-offscreen-voice") return;
  if (activeVoicePort && activeVoicePort !== port) {
    try { chrome.runtime.sendMessage({ target: "offscreen", cmd: "STOP" }).catch(() => {}); } catch {}
  }
  activeVoicePort = port;
  port.onDisconnect.addListener(() => {
    if (activeVoicePort === port) {
      activeVoicePort = null;
      chrome.runtime.sendMessage({ target: "offscreen", cmd: "STOP" }).catch(() => {});
    }
  });
  port.onMessage.addListener(async (msg) => {
    try {
      const state = await getState();
      if (msg?.cmd === "START") {
        await sendToOffscreen({
          cmd: "START",
          config: { ...(msg.config || {}), apiBase: state.apiBase },
        });
      } else if (["SET_CONFIG", "SEND_NOW", "LISTEN_AGAIN", "INTERRUPT", "REPLAY_AUDIO", "STOP"].includes(msg?.cmd)) {
        await sendToOffscreen({
          cmd: msg.cmd,
          audioBase64: msg.audioBase64,
          mimeType: msg.mimeType,
          config: msg.config ? { ...msg.config, apiBase: state.apiBase } : undefined,
        });
      }
    } catch (err) {
      try { port.postMessage({ event: "error", message: String(err?.message || err) }); } catch {}
    }
  });
});

// Streaming MV3 port for progressive voice chat (Saaras -> 105B -> Bulbul)
chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== "rukpay-voice-stream") return;
  let aborted = false;
  let ctrl = null;
  port.onDisconnect.addListener(() => {
    aborted = true;
    try { ctrl?.abort(); } catch {}
  });
  port.onMessage.addListener(async (msg) => {
    if (msg?.type !== "VOICE_TURN") return;
    ctrl = new AbortController();
    try {
      const state = await getState();
      const b64 = String(msg.audioBase64 || "");
      if (!b64 || b64.length > 11_600_000) throw new Error("Invalid or oversized recording.");
      const bin = atob(b64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      const mimeType = String(msg.mimeType || "audio/webm").split(";")[0].trim().toLowerCase();
      const ext = mimeType.includes("ogg") ? "ogg" : mimeType.includes("mp4") ? "mp4" : mimeType.includes("wav") ? "wav" : "webm";
      const form = new FormData();
      form.append("audio", new Blob([bytes], { type: mimeType }), `turn.${ext}`);
      form.append("language_code", msg.autoLanguage ? "auto" : (msg.languageCode || state.languageCode));
      form.append("auto_language", msg.autoLanguage ? "true" : "false");
      form.append("tone", msg.tone || "direct");
      form.append("include_audio", msg.includeAudio === false ? "false" : "true");
      if (msg.merchant) form.append("merchant", String(msg.merchant).slice(0, 60));
      if (msg.subtotal_paise != null) form.append("subtotal_paise", String(Math.round(Number(msg.subtotal_paise) || 0)));
      if (msg.total_paise != null) form.append("total_paise", String(Math.round(Number(msg.total_paise) || 0)));
      form.append("fees_json", JSON.stringify(Array.isArray(msg.fees) ? msg.fees.slice(0, 50) : []));
      form.append("items_json", JSON.stringify(Array.isArray(msg.items) ? msg.items.slice(0, 50) : []));
      form.append("history_json", JSON.stringify(Array.isArray(msg.history) ? msg.history.slice(-8) : []));

      let resp = await fetch(`${state.apiBase}/api/voice/chat/stream`, {
        method: "POST",
        signal: ctrl.signal,
        body: form,
      });
      if (resp.status === 404) {
        const fbForm = new FormData();
        fbForm.append("audio", new Blob([bytes], { type: mimeType }), `turn.${ext}`);
        fbForm.append("language_code", state.languageCode || "hi-IN");
        fbForm.append("include_audio", msg.includeAudio === false ? "false" : "true");
        if (msg.merchant) fbForm.append("merchant", String(msg.merchant).slice(0, 60));
        if (msg.subtotal_paise != null) fbForm.append("subtotal_paise", String(Math.round(Number(msg.subtotal_paise) || 0)));
        if (msg.total_paise != null) fbForm.append("total_paise", String(Math.round(Number(msg.total_paise) || 0)));
        fbForm.append("fees_json", JSON.stringify(Array.isArray(msg.fees) ? msg.fees.slice(0, 50) : []));
        fbForm.append("items_json", JSON.stringify(Array.isArray(msg.items) ? msg.items.slice(0, 50) : []));
        fbForm.append("history_json", JSON.stringify(Array.isArray(msg.history) ? msg.history.slice(-8) : []));
        const fbResp = await fetch(`${state.apiBase}/api/voice/chat`, { method: "POST", signal: ctrl.signal, body: fbForm });
        const d = await fbResp.json().catch(() => ({}));
        if (!fbResp.ok) throw new Error(d.detail || `Backend returned HTTP ${fbResp.status}`);
        if (!aborted) {
          if (d.status === "NO_SPEECH" || !d.transcript) {
            port.postMessage({ event: "no_speech", stt_ms: d.timings_ms?.stt || 0 });
          } else {
            port.postMessage({ event: "stt", transcript: d.transcript, detected_language: d.stt?.language_code, effective_language: d.language_code, stt_ms: d.timings_ms?.stt || 0 });
            port.postMessage({ event: "answer", answer: d.answer, model: d.model, llm_ms: d.timings_ms?.llm || 0 });
            port.postMessage({ event: "audio", audio: d.audio, audio_error: d.audio_error, timings_ms: d.timings_ms });
          }
          port.postMessage({ event: "done" });
        }
        return;
      }
      if (!resp.ok || !resp.body) {
        const err = await resp.json().catch(() => ({}));
        throw new Error(err.detail || `Backend returned HTTP ${resp.status}`);
      }
      const reader = resp.body.getReader();
      const decoder = new TextDecoder();
      let buf = "";
      while (!aborted) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        let nl;
        while ((nl = buf.indexOf("\n")) >= 0) {
          const line = buf.slice(0, nl).trim();
          buf = buf.slice(nl + 1);
          if (!line) continue;
          try {
            const ev = JSON.parse(line);
            if (!aborted) port.postMessage(ev);
          } catch {}
        }
      }
      if (!aborted && buf.trim()) {
        try { port.postMessage(JSON.parse(buf.trim())); } catch {}
      }
      if (!aborted) port.postMessage({ event: "done" });
    } catch (err) {
      if (!aborted) {
        try { port.postMessage({ event: "error", detail: String(err.message || err) }); } catch {}
      }
    }
  });
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.target) return;
  // Handle user-gesture-gated APIs synchronously BEFORE any await (preserves Chrome's gesture token!)
  if (message?.type === "OPEN_SIDE_PANEL") {
    const targetTabId = sender.tab?.id ?? message.tabId ?? null;
    if (targetTabId != null && chrome.sidePanel?.open) {
      chrome.sidePanel
        .open({ tabId: targetTabId })
        .then(() => sendResponse({ ok: true }))
        .catch((err) => sendResponse({ ok: false, error: String(err?.message || err) }));
      return true;
    }
    sendResponse({ ok: false, error: "Side panel unavailable." });
    return;
  }
  if (message?.type === "OPEN_MIC_PERMISSION") {
    const url = chrome.runtime.getURL("mic-permission.html");
    if (chrome.tabs?.create) {
      chrome.tabs
        .create({ url })
        .then(() => sendResponse({ ok: true, url }))
        .catch((err) => sendResponse({ ok: false, error: String(err?.message || err) }));
      return true;
    }
    sendResponse({ ok: false, error: "Could not open mic setup tab." });
    return;
  }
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
        const peerIntercepts = Object.entries(state.lastInterceptByTab || {})
          .filter(([id, data]) => String(id) !== String(activeId) && data && data.merchant)
          .map(([id, data]) => {
            const itemNames = (data.items || [])
              .map((it) => String(it?.name || "").trim())
              .filter(Boolean)
              .slice(0, 8);
            return {
              tabId: Number(id),
              merchant: data.merchant,
              total_paise:
                data.total_paise ??
                (data.total != null ? Math.round(Number(data.total) * 100) : null),
              capturedAt: data.capturedAt || 0,
              firstItem: itemNames[0] || "",
              itemNames,
            };
          })
          .filter((p) => Number.isFinite(p.total_paise) && p.total_paise > 0);
        sendResponse({
          ok: true,
          state: {
            ...state,
            lastInterceptByTab: {},
            lastIntercept: activeTabIntercept,
            peerIntercepts,
          },
          summary: summarizePassiveHistory(state.passiveHistory),
          totals: Ledger.getActiveTotals(state.savingsVault, Date.now()),
        });
        return;
      }

      if (message.type === "GET_COMPARE_FOR_TAB") {
        const activeId = tabId ?? message.activeTabId;
        const peerIntercepts = Object.entries(state.lastInterceptByTab || {})
          .filter(([id, data]) => String(id) !== String(activeId) && data && data.merchant)
          .map(([id, data]) => {
            const itemNames = (data.items || [])
              .map((it) => String(it?.name || "").trim())
              .filter(Boolean)
              .slice(0, 8);
            return {
              tabId: Number(id),
              merchant: data.merchant,
              total_paise:
                data.total_paise ??
                (data.total != null ? Math.round(Number(data.total) * 100) : null),
              capturedAt: data.capturedAt || 0,
              firstItem: itemNames[0] || "",
              itemNames,
            };
          })
          .filter((p) => Number.isFinite(p.total_paise) && p.total_paise > 0);
        const merchant = message.merchant || "";
        const firstItem = message.firstItem || "";
        const currentPaise = Number(message.currentPaise) || 0;
        const matches = StoreHelpers?.findBestPeerComparisons
          ? StoreHelpers.findBestPeerComparisons(
              { merchant, items: message.items || (firstItem ? [{ name: firstItem }] : []) },
              peerIntercepts,
              currentPaise,
              1,
            )
          : [];
        const deepLinks = StoreHelpers?.getComparePeers
          ? StoreHelpers.getComparePeers(merchant, firstItem, 3)
          : [];
        sendResponse({ ok: true, matches, deepLinks });
        return;
      }

      if (message.type === "SWITCH_TO_TAB") {
        const targetId = Number(message.tabId);
        if (Number.isFinite(targetId) && chrome.tabs?.update) {
          const tab = await chrome.tabs.update(targetId, { active: true });
          if (tab?.windowId && chrome.windows?.update) {
            await chrome.windows.update(tab.windowId, { focused: true }).catch(() => {});
          }
          sendResponse({ ok: true });
        } else {
          sendResponse({ ok: false, error: "Invalid tab ID" });
        }
        return;
      }

      if (message.type === "FIND_CHEAPER_DEALS") {
        const apiBase = (state.apiBase || DEFAULT_STATE.apiBase).replace(/\/+$/, "");
        const clientHash = await getAnonClientHash();
        const reqHeaders = { "Content-Type": "application/json" };
        if (clientHash) reqHeaders["X-RukPay-Client"] = clientHash;
        const resp = await fetch(`${apiBase}/api/compare/find-cheaper`, {
          method: "POST",
          headers: reqHeaders,
          body: JSON.stringify({
            query: String(message.query || "").slice(0, 140),
            current_merchant: String(message.current_merchant || "").slice(0, 60),
            current_price_paise:
              Number.isFinite(Number(message.current_price_paise)) && Number(message.current_price_paise) > 0
                ? Math.round(Number(message.current_price_paise))
                : null,
            max_results: 5,
          }),
          signal: AbortSignal.timeout(55000),
        });
        const data = await resp.json().catch(() => ({}));
        if (!resp.ok) {
          sendResponse({ ok: false, error: data.detail || `Server returned HTTP ${resp.status}.` });
        } else {
          sendResponse({ ok: true, data });
        }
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

      if (message.type === "LOCAL_REVIEW") {
        const merchant = message.merchant;
        const allowedMerchant = Boolean(StoreHelpers?.STORE_CATEGORIES?.[merchant]);
        if (sender.tab || !allowedMerchant) {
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

        const clientHash = await getAnonClientHash();
        const interceptHeaders = { "Content-Type": "application/json" };
        if (clientHash) interceptHeaders["X-RukPay-Client"] = clientHash;
        const resp = await fetch(`${state.apiBase}/api/intercept`, {
          method: "POST",
          signal: AbortSignal.timeout(25000),
          headers: interceptHeaders,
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
            tone: message.tone || "direct",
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
