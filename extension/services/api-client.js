/**
 * RukPay API client for backend communication with timeouts, cancellation,
 * and honest error reporting. Never stores or logs API keys.
 */
(function (root) {
  "use strict";

  async function fetchJson(url, opts = {}, timeoutMs = 20000) {
    const controller = new AbortController();
    const external = opts.signal;
    const onAbort = () => controller.abort();
    if (external) {
      if (external.aborted) controller.abort();
      else external.addEventListener("abort", onAbort, { once: true });
    }
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const resp = await fetch(url, { ...opts, signal: controller.signal });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        const err = new Error(data.detail || `Server returned HTTP ${resp.status}`);
        err.status = resp.status;
        throw err;
      }
      return data;
    } catch (err) {
      if (err?.name === "AbortError") {
        throw new Error(external?.aborted ? "Request cancelled." : "Request timed out. Please retry.");
      }
      throw err;
    } finally {
      clearTimeout(timer);
      external?.removeEventListener?.("abort", onAbort);
    }
  }

  function cleanBase(apiBase) {
    return String(apiBase || "https://rukpay.onrender.com").trim().replace(/\/+$/, "");
  }

  const api = {
    cleanBase,
    health(apiBase) {
      return fetchJson(`${cleanBase(apiBase)}/health`, {}, 4500);
    },
    intercept(apiBase, payload, signal) {
      return fetchJson(
        `${cleanBase(apiBase)}/api/intercept`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
          signal,
        },
        25000,
      );
    },
    ask(apiBase, payload, signal) {
      return fetchJson(
        `${cleanBase(apiBase)}/api/ask`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
          signal,
        },
        25000,
      );
    },
    translate(apiBase, payload, signal) {
      return fetchJson(
        `${cleanBase(apiBase)}/api/translate`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
          signal,
        },
        25000,
      );
    },
    tts(apiBase, payload, signal) {
      return fetchJson(
        `${cleanBase(apiBase)}/api/tts`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
          signal,
        },
        25000,
      );
    },
    rebuttalText(apiBase, payload, signal) {
      return fetchJson(
        `${cleanBase(apiBase)}/api/rebuttal/text`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
          signal,
        },
        30000,
      );
    },
    rebuttalAudio(apiBase, formData, signal) {
      return fetchJson(
        `${cleanBase(apiBase)}/api/rebuttal`,
        { method: "POST", body: formData, signal },
        35000,
      );
    },
    scanBill(apiBase, formData, signal) {
      return fetchJson(
        `${cleanBase(apiBase)}/api/bill/scan`,
        { method: "POST", body: formData, signal },
        60000,
      );
    },
    explainBill(apiBase, payload, signal) {
      return fetchJson(
        `${cleanBase(apiBase)}/api/bill/explain`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
          signal,
        },
        30000,
      );
    },
    capabilities(apiBase) {
      return fetchJson(`${cleanBase(apiBase)}/api/capabilities`, {}, 4500);
    },
    prismAssess(apiBase, payload, signal) {
      return fetchJson(
        `${cleanBase(apiBase)}/api/prism/assess`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
          signal,
        },
        25000,
      );
    },
    verifyBillSecondOpinion(apiBase, formData, signal) {
      return fetchJson(
        `${cleanBase(apiBase)}/api/token-factory/verify-bill`,
        { method: "POST", body: formData, signal },
        45000,
      );
    },
    dictateShoppingList(apiBase, formData, signal) {
      return fetchJson(
        `${cleanBase(apiBase)}/api/dictate/shopping-list`,
        { method: "POST", body: formData, signal },
        35000,
      );
    },
    createVoiceSession(apiBase, payload, signal) {
      return fetchJson(
        `${cleanBase(apiBase)}/api/voice-agents/session`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
          signal,
        },
        15000,
      );
    },
    endVoiceSession(apiBase, sessionId, token) {
      return fetchJson(
        `${cleanBase(apiBase)}/api/voice-agents/session/${encodeURIComponent(sessionId)}`,
        { method: "DELETE", headers: { Authorization: `Bearer ${token}` } },
        10000,
      );
    },
    callVoiceTool(apiBase, sessionId, toolName, token) {
      return fetchJson(
        `${cleanBase(apiBase)}/api/voice-agents/tools/${encodeURIComponent(sessionId)}/${encodeURIComponent(toolName)}`,
        { headers: { Authorization: `Bearer ${token}` } },
        10000,
      );
    },
    contentStudioRecap(apiBase, payload, signal) {
      return fetchJson(
        `${cleanBase(apiBase)}/api/content-studio/recap`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
          signal,
        },
        45000,
      );
    },
    contentStudioJobStatus(apiBase, jobId) {
      return fetchJson(`${cleanBase(apiBase)}/api/content-studio/jobs/${encodeURIComponent(jobId)}`, {}, 15000);
    },
    coworkWeeklyPlan(apiBase, payload, signal) {
      return fetchJson(
        `${cleanBase(apiBase)}/api/cowork/weekly-plan`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
          signal,
        },
        50000,
      );
    },
    coworkCancelJob(apiBase, jobId) {
      return fetchJson(
        `${cleanBase(apiBase)}/api/cowork/jobs/${encodeURIComponent(jobId)}/cancel`,
        { method: "POST" },
        10000,
      );
    },
  };

  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.RukPayApi = api;
})(typeof globalThis !== "undefined" ? globalThis : self);
