const connBadge = document.getElementById("conn-badge");
const junkSavedEl = document.getElementById("junk-saved");
const frozenSavedEl = document.getElementById("frozen-saved");
const interceptCountEl = document.getElementById("intercept-count");
const langSelect = document.getElementById("lang-select");
const apiBaseInput = document.getElementById("api-base");
const activeCartEl = document.getElementById("active-cart");
const replayBtn = document.getElementById("replay-alert-btn");
const micBtn = document.getElementById("mic-btn");
const micLabel = document.getElementById("mic-label");
const rebuttalEl = document.getElementById("rebuttal-result");
const radarEl = document.getElementById("radar-stats");
const resetBtn = document.getElementById("reset-btn");

let currentState = null;
let mediaRecorder = null;
let recordedChunks = [];
let isRecording = false;

function playBase64Audio(base64, mimeType = "audio/wav") {
  if (!base64) return;
  const audio = new Audio(`data:${mimeType};base64,${base64}`);
  audio.play().catch(() => {});
}

async function checkBackendHealth(apiBase) {
  try {
    const resp = await fetch(`${apiBase}/health`);
    const data = await resp.json();
    if (resp.ok && data.sarvam_key_configured) {
      connBadge.textContent = "Sarvam Live";
      connBadge.className = "badge badge-ok";
    } else if (resp.ok) {
      connBadge.textContent = "No API Key";
      connBadge.className = "badge badge-warn";
    } else {
      connBadge.textContent = "Error";
      connBadge.className = "badge badge-warn";
    }
  } catch {
    connBadge.textContent = "Offline";
    connBadge.className = "badge badge-warn";
  }
}

function renderState(state, summary) {
  currentState = state;
  langSelect.value = state.languageCode || "hi-IN";
  apiBaseInput.value = state.apiBase || "http://localhost:8000";

  const v = state.savingsVault || {};
  junkSavedEl.textContent = `₹${Math.round(v.junkSavedInr || 0)}`;
  frozenSavedEl.textContent = `₹${Math.round(v.impulseFrozenInr || 0)}`;
  interceptCountEl.textContent = String(v.interceptCount || 0);

  const last = state.lastIntercept;
  if (last) {
    const a = last.analysis || {};
    activeCartEl.innerHTML = `
      <div><strong>${escapeHtml(last.merchant)}</strong> · Risk ${a.risk_score ?? 0}/100 (${escapeHtml(a.risk_level || "—")})</div>
      <div class="cart-total">₹${Math.round(last.total || 0)} <span class="cart-junk">+₹${Math.round(last.junk_total || 0)} extra</span></div>
      <div class="muted">“${escapeHtml(a.voice_script || a.headline || "")}”</div>
    `;
    if (last.audio?.audio_base64) {
      replayBtn.classList.remove("hidden");
    } else {
      replayBtn.classList.add("hidden");
    }
  } else {
    activeCartEl.textContent =
      "Open any Swiggy, Zomato, Amazon, Flipkart checkout — or the included Simulator — to intercept live.";
    replayBtn.classList.add("hidden");
  }

  if (summary && summary.checkouts_this_week > 0) {
    const topMerchants = Object.entries(summary.merchant_counts || {})
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([m, c]) => `${m} (${c})`)
      .join(", ");
    radarEl.innerHTML = `
      This week: <strong>${summary.checkouts_this_week}</strong> checkouts ·
      <strong>${summary.late_night_checkouts}</strong> late-night (10 PM–3 AM) ·
      <strong>₹${summary.total_junk_exposed_inr}</strong> extra fees spotted.<br/>
      Top merchants: ${escapeHtml(topMerchants || "—")}
    `;
  } else {
    radarEl.textContent = "Zero uploads. Builds automatically from your live checkouts.";
  }

  checkBackendHealth(apiBaseInput.value);
}

function escapeHtml(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

function refresh() {
  chrome.runtime.sendMessage({ type: "GET_STATE" }, (resp) => {
    if (resp?.ok) renderState(resp.state, resp.summary);
  });
}

langSelect.addEventListener("change", () => {
  chrome.runtime.sendMessage({ type: "SET_PREFS", languageCode: langSelect.value }, refresh);
});

apiBaseInput.addEventListener("change", () => {
  chrome.runtime.sendMessage({ type: "SET_PREFS", apiBase: apiBaseInput.value.trim() }, refresh);
});

replayBtn.addEventListener("click", () => {
  const a = currentState?.lastIntercept?.audio;
  if (a?.audio_base64) playBase64Audio(a.audio_base64, a.mime_type);
});

resetBtn.addEventListener("click", () => {
  chrome.runtime.sendMessage({ type: "CLEAR_VAULT" }, refresh);
});

async function submitAudioBlob(blob) {
  micLabel.textContent = "Saaras + 105B judging…";
  micBtn.disabled = true;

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
    rebuttalEl.className = `rebuttal ${isAllow ? "allow" : "freeze"}`;
    rebuttalEl.innerHTML = `
      <div><strong>${isAllow ? "ALLOW" : "FREEZE"} · ${escapeHtml(v.verdict_title || "")}</strong></div>
      <div class="muted" style="margin:4px 0;">You said: “${escapeHtml(data.transcript || "(silent)")}”</div>
      <div>${escapeHtml(v.voice_reply || v.reason || "")}</div>
    `;
    rebuttalEl.classList.remove("hidden");

    if (data.audio?.audio_base64) {
      playBase64Audio(data.audio.audio_base64, data.audio.mime_type);
    }
  } catch (err) {
    rebuttalEl.className = "rebuttal freeze";
    rebuttalEl.textContent = `Error: ${err.message}`;
    rebuttalEl.classList.remove("hidden");
  } finally {
    micBtn.disabled = false;
    micLabel.textContent = "Hold or Click to Speak";
  }
}

async function toggleRecording() {
  if (isRecording && mediaRecorder) {
    mediaRecorder.stop();
    isRecording = false;
    micBtn.classList.remove("recording");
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
    micLabel.textContent = "Listening… Click to Stop & Judge";

    // Auto-stop after 10 seconds
    setTimeout(() => {
      if (isRecording && mediaRecorder && mediaRecorder.state === "recording") {
        mediaRecorder.stop();
        isRecording = false;
        micBtn.classList.remove("recording");
      }
    }, 10000);
  } catch (err) {
    rebuttalEl.className = "rebuttal freeze";
    rebuttalEl.textContent = `Mic permission needed: ${err.message}`;
    rebuttalEl.classList.remove("hidden");
  }
}

micBtn.addEventListener("click", toggleRecording);

chrome.storage.onChanged.addListener(() => refresh());
refresh();
