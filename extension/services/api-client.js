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
    return String(apiBase || "http://localhost:8000").trim().replace(/\/+$/, "");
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
  };

  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.RukPayApi = api;
})(typeof globalThis !== "undefined" ? globalThis : self);
