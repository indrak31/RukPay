// Extension-origin offscreen document for one-time microphone capture.
// Uses the single permanent chrome-extension://<id> permission grant so Chrome
// never re-prompts on Swiggy, Zomato, Blinkit, Amazon, Flipkart, Zepto, Myntra,
// or localhost:8000. All mic tracks stop immediately on STOP, disconnect, or idle.
(() => {
  const SPEECH_RMS_THRESHOLD = 0.018;
  const SILENCE_SEND_MS = 1350;
  const NO_SPEECH_TIMEOUT_MS = 6500;
  const MAX_TURN_MS = 12000;
  const MIN_RECORD_MS = 380;

  let active = false;
  let sessionSeq = 0;
  let noSpeechCount = 0;
  let stream = null;
  let recorder = null;
  let chunks = [];
  let audioCtx = null;
  let analyser = null;
  let vadTimer = null;
  let speechDetected = false;
  let speechStartedAt = 0;
  let silenceStartedAt = 0;
  let turnStartedAt = 0;
  let discardTurn = false;
  let lastLevelSentAt = 0;
  let streamAbort = null;
  let currentCfg = {};
  let replyAudio = null;
  let playCtx = null;
  let playAnalyser = null;
  let playTimer = null;

  function emit(msg) {
    chrome.runtime.sendMessage({ target: "voice-relay", ...msg }).catch(() => {});
  }

  function pickMime() {
    if (typeof MediaRecorder?.isTypeSupported !== "function") return "";
    return ["audio/webm;codecs=opus", "audio/webm", "audio/ogg;codecs=opus", "audio/mp4"].find((t) =>
      MediaRecorder.isTypeSupported(t),
    ) || "";
  }

  function stopStreamRequest() {
    if (streamAbort) {
      try { streamAbort.abort(); } catch {}
      streamAbort = null;
    }
  }

  function stopVadAndRecorder(discard = true) {
    discardTurn = discard;
    if (vadTimer) {
      clearInterval(vadTimer);
      vadTimer = null;
    }
    if (recorder) {
      try {
        if (recorder.state !== "inactive") recorder.stop();
      } catch {}
      recorder = null;
    }
  }

  function stopPlayback() {
    if (playTimer) {
      clearInterval(playTimer);
      playTimer = null;
    }
    if (replyAudio) {
      try { replyAudio.pause(); } catch {}
      replyAudio = null;
    }
  }

  async function playAudioInOffscreen(audioBase64, mimeType = "audio/wav", mySeq = sessionSeq, { resumeAfter = true } = {}) {
    stopPlayback();
    if (!audioBase64) return false;
    try {
      const audio = new Audio(`data:${mimeType};base64,${audioBase64}`);
      audio.volume = 1.0;
      replyAudio = audio;

      let freqBuf = null;
      try {
        const Ctx = window.AudioContext || window.webkitAudioContext;
        if (Ctx) {
          if (!playCtx) playCtx = new Ctx();
          if (playCtx.state === "suspended") await playCtx.resume().catch(() => {});
          const src = playCtx.createMediaElementSource(audio);
          playAnalyser = playCtx.createAnalyser();
          playAnalyser.fftSize = 64;
          src.connect(playAnalyser);
          playAnalyser.connect(playCtx.destination);
          freqBuf = new Uint8Array(playAnalyser.frequencyBinCount);
        }
      } catch {
        freqBuf = null;
      }

      emit({ event: "speaking_start" });
      playTimer = setInterval(() => {
        if (!replyAudio || replyAudio.paused || replyAudio.ended) {
          clearInterval(playTimer);
          playTimer = null;
          return;
        }
        if (playAnalyser && freqBuf) {
          playAnalyser.getByteFrequencyData(freqBuf);
          const levels = Array.from({ length: 16 }, (_, i) => {
            const dist = Math.round(Math.abs(i - 7.5));
            return 5 + Math.round(((freqBuf[Math.min(freqBuf.length - 1, dist)] || 0) / 255) * 22);
          });
          emit({ event: "output_levels", levels });
        }
      }, 80);

      const finish = () => {
        stopPlayback();
        emit({ event: "speaking_end" });
        if (resumeAfter && active && mySeq === sessionSeq && stream) {
          startListenTurn(mySeq);
        }
      };
      audio.addEventListener("ended", finish, { once: true });
      audio.addEventListener("error", () => {
        stopPlayback();
        emit({ event: "playback_error", message: "Audio playback failed in extension." });
        if (resumeAfter && active && mySeq === sessionSeq && stream) startListenTurn(mySeq);
      }, { once: true });

      await audio.play();
      return true;
    } catch (err) {
      stopPlayback();
      emit({ event: "playback_error", message: String(err?.message || "Audio playback blocked.") });
      if (resumeAfter && active && mySeq === sessionSeq && stream) startListenTurn(mySeq);
      return false;
    }
  }

  function releaseAll() {
    active = false;
    sessionSeq++;
    stopStreamRequest();
    stopPlayback();
    stopVadAndRecorder(true);
    if (stream) {
      stream.getTracks().forEach((t) => {
        try { t.stop(); } catch {}
      });
      stream = null;
    }
    if (audioCtx) {
      try { audioCtx.close(); } catch {}
      audioCtx = null;
    }
    analyser = null;
  }

  async function ensureMicGrantedAndOpen() {
    if (stream && stream.active) return true;
    try {
      if (navigator.permissions?.query) {
        const status = await navigator.permissions.query({ name: "microphone" });
        if (status.state !== "granted") {
          emit({
            event: "mic_needed",
            state: status.state,
            message:
              status.state === "denied"
                ? "Microphone is blocked for RukPay. Open Chrome site settings for the extension and set Microphone to Allow."
                : "Grant microphone access once (choose “Allow while visiting”) so RukPay never asks again on any store.",
          });
          return false;
        }
      }
    } catch {
      // Fallback to trying getUserMedia directly
    }

    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (Ctx) {
        audioCtx = new Ctx();
        if (audioCtx.state === "suspended") {
          await audioCtx.resume().catch(() => {});
        }
        const src = audioCtx.createMediaStreamSource(stream);
        analyser = audioCtx.createAnalyser();
        analyser.fftSize = 256;
        analyser.smoothingTimeConstant = 0.65;
        src.connect(analyser);
      }
      return true;
    } catch (err) {
      const denied =
        err?.name === "NotAllowedError" ||
        err?.name === "PermissionDeniedError" ||
        /permission|denied|dismissed/i.test(String(err?.message || ""));
      emit({
        event: denied ? "mic_needed" : "error",
        state: denied ? "denied" : "error",
        message: denied
          ? "Click Enable mic once (choose “Allow while visiting”) — Chrome will remember it across all stores."
          : `Could not access microphone: ${err?.message || err}`,
      });
      return false;
    }
  }

  function startListenTurn(mySeq) {
    if (!active || mySeq !== sessionSeq || !stream) return;
    stopStreamRequest();
    discardTurn = false;
    speechDetected = false;
    speechStartedAt = 0;
    silenceStartedAt = 0;
    turnStartedAt = performance.now();
    chunks = [];

    const mimeType = pickMime();
    try {
      recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
    } catch {
      emit({ event: "error", message: "Could not start recording in Chrome." });
      releaseAll();
      return;
    }

    recorder.addEventListener("dataavailable", (e) => {
      if (e.data && e.data.size > 0) chunks.push(e.data);
    });

    recorder.addEventListener("stop", async () => {
      if (vadTimer) {
        clearInterval(vadTimer);
        vadTimer = null;
      }
      const elapsed = performance.now() - turnStartedAt;
      const saved = chunks;
      chunks = [];
      if (discardTurn || !active || mySeq !== sessionSeq) return;
      const recMime = (recorder?.mimeType || mimeType || "audio/webm").split(";")[0];
      const blob = new Blob(saved, { type: recMime });
      if (elapsed < MIN_RECORD_MS || blob.size < 800 || (!speechDetected && elapsed >= NO_SPEECH_TIMEOUT_MS - 200)) {
        handleQuietTurn(mySeq);
        return;
      }
      await sendTurnToBackend(blob, recMime, mySeq);
    });

    recorder.start(200);
    emit({ event: "listening" });
    monitorEnergy(mySeq);
  }

  function monitorEnergy(mySeq) {
    if (vadTimer) {
      clearInterval(vadTimer);
      vadTimer = null;
    }
    const buf = analyser ? new Uint8Array(analyser.fftSize) : null;
    const freqBuf = analyser ? new Uint8Array(analyser.frequencyBinCount) : null;
    // Use setInterval (not requestAnimationFrame), which Chrome throttles/pauses in hidden offscreen docs.
    vadTimer = setInterval(() => {
      if (!active || mySeq !== sessionSeq || !recorder || recorder.state !== "recording") {
        clearInterval(vadTimer);
        vadTimer = null;
        return;
      }
      const now = performance.now();
      const elapsed = now - turnStartedAt;

      if (analyser && buf && freqBuf) {
        if (audioCtx?.state === "suspended") audioCtx.resume().catch(() => {});
        analyser.getByteTimeDomainData(buf);
        let sumSq = 0;
        for (let i = 0; i < buf.length; i++) {
          const v = (buf[i] - 128) / 128;
          sumSq += v * v;
        }
        const rms = Math.sqrt(sumSq / buf.length);

        analyser.getByteFrequencyData(freqBuf);
        const levels = Array.from({ length: 16 }, (_, i) => {
          const dist = Math.round(Math.abs(i - 7.5));
          return 5 + Math.round(((freqBuf[Math.min(freqBuf.length - 1, dist * 2 + 2)] || 0) / 255) * 22);
        });
        emit({ event: "levels", levels });

        if (rms >= SPEECH_RMS_THRESHOLD) {
          if (!speechDetected) {
            speechDetected = true;
            speechStartedAt = now;
            emit({ event: "speech" });
          }
          silenceStartedAt = 0;
        } else if (speechDetected) {
          if (!silenceStartedAt) silenceStartedAt = now;
          if (now - silenceStartedAt >= SILENCE_SEND_MS && now - speechStartedAt >= MIN_RECORD_MS) {
            discardTurn = false;
            clearInterval(vadTimer);
            vadTimer = null;
            try { recorder?.stop(); } catch {}
            return;
          }
        }
      }

      if ((!speechDetected && elapsed >= NO_SPEECH_TIMEOUT_MS) || elapsed >= MAX_TURN_MS) {
        discardTurn = false;
        clearInterval(vadTimer);
        vadTimer = null;
        try { recorder?.stop(); } catch {}
      }
    }, 80);
  }

  function handleQuietTurn(mySeq) {
    if (!active || mySeq !== sessionSeq) return;
    noSpeechCount++;
    if (noSpeechCount >= 2) {
      releaseAll();
      emit({ event: "quiet_stop", message: "Paused live voice after quiet moment. Tap Talk live to resume." });
      return;
    }
    startListenTurn(mySeq);
  }

  async function sendTurnToBackend(blob, mimeType, mySeq) {
    emit({ event: "transcribing" });
    const apiBase = String(currentCfg.apiBase || "https://rukpay.onrender.com").trim().replace(/\/+$/, "");
    const ext = mimeType.includes("ogg") ? "ogg" : mimeType.includes("mp4") ? "mp4" : "webm";
    const fd = new FormData();
    fd.append("audio", blob, `turn.${ext}`);
    fd.append("language_code", currentCfg.autoLanguage ? "auto" : (currentCfg.languageCode || "hi-IN"));
    fd.append("auto_language", currentCfg.autoLanguage ? "true" : "false");
    fd.append("tone", currentCfg.tone || "direct");
    fd.append("include_audio", "true");
    if (currentCfg.merchant) fd.append("merchant", String(currentCfg.merchant).slice(0, 60));
    if (currentCfg.subtotal_paise != null) fd.append("subtotal_paise", String(Math.round(Number(currentCfg.subtotal_paise) || 0)));
    if (currentCfg.total_paise != null) fd.append("total_paise", String(Math.round(Number(currentCfg.total_paise) || 0)));
    fd.append("fees_json", JSON.stringify(Array.isArray(currentCfg.fees) ? currentCfg.fees.slice(0, 50) : []));
    fd.append("items_json", JSON.stringify(Array.isArray(currentCfg.items) ? currentCfg.items.slice(0, 50) : []));
    fd.append("history_json", JSON.stringify(Array.isArray(currentCfg.history) ? currentCfg.history.slice(-8) : []));

    streamAbort = new AbortController();
    try {
      let resp = await fetch(`${apiBase}/api/voice/chat/stream`, {
        method: "POST",
        signal: streamAbort.signal,
        body: fd,
      });
      if (resp.status === 404) {
        const fb = new FormData();
        fb.append("audio", blob, `turn.${ext}`);
        fb.append("language_code", currentCfg.languageCode || "hi-IN");
        fb.append("include_audio", "true");
        if (currentCfg.merchant) fb.append("merchant", String(currentCfg.merchant).slice(0, 60));
        if (currentCfg.subtotal_paise != null) fb.append("subtotal_paise", String(Math.round(Number(currentCfg.subtotal_paise) || 0)));
        if (currentCfg.total_paise != null) fb.append("total_paise", String(Math.round(Number(currentCfg.total_paise) || 0)));
        fb.append("fees_json", JSON.stringify(Array.isArray(currentCfg.fees) ? currentCfg.fees.slice(0, 50) : []));
        fb.append("items_json", JSON.stringify(Array.isArray(currentCfg.items) ? currentCfg.items.slice(0, 50) : []));
        fb.append("history_json", JSON.stringify(Array.isArray(currentCfg.history) ? currentCfg.history.slice(-8) : []));
        resp = await fetch(`${apiBase}/api/voice/chat`, { method: "POST", signal: streamAbort.signal, body: fb });
        const d = await resp.json().catch(() => ({}));
        if (!active || mySeq !== sessionSeq) return;
        if (!resp.ok) throw new Error(d.detail || `Server returned HTTP ${resp.status}`);
        if (d.status === "NO_SPEECH" || !d.transcript) return handleQuietTurn(mySeq);
        noSpeechCount = 0;
        emit({ event: "stt", transcript: d.transcript, detected_language: d.stt?.language_code, effective_language: d.language_code, stt_ms: d.timings_ms?.stt || 0 });
        emit({ event: "answer", answer: d.answer, model: d.model, llm_ms: d.timings_ms?.llm || 0 });
        emit({ event: "audio", audio: d.audio, audio_error: d.audio_error, timings_ms: d.timings_ms });
        return;
      }
      if (!resp.ok || !resp.body) {
        const err = await resp.json().catch(() => ({}));
        throw new Error(err.detail || `Server returned HTTP ${resp.status}`);
      }
      const reader = resp.body.getReader();
      const decoder = new TextDecoder();
      let buf = "";
      while (active && mySeq === sessionSeq) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        let nl;
        while ((nl = buf.indexOf("\n")) >= 0) {
          const line = buf.slice(0, nl).trim();
          buf = buf.slice(nl + 1);
          if (!line) continue;
          const ev = JSON.parse(line);
          if (ev.event === "no_speech") {
            return handleQuietTurn(mySeq);
          }
          if (ev.event === "stt") noSpeechCount = 0;
          if (ev.event === "audio") {
            emit({ ...ev, handled_in_offscreen: Boolean(ev.audio?.audio_base64) });
            if (ev.audio?.audio_base64) {
              await playAudioInOffscreen(ev.audio.audio_base64, ev.audio.mime_type || "audio/wav", mySeq, { resumeAfter: true });
            } else if (active && mySeq === sessionSeq) {
              startListenTurn(mySeq);
            }
            continue;
          }
          emit(ev);
        }
      }
      if (active && mySeq === sessionSeq && buf.trim()) {
        const ev = JSON.parse(buf.trim());
        if (ev.event === "no_speech") return handleQuietTurn(mySeq);
        if (ev.event === "audio") {
          emit({ ...ev, handled_in_offscreen: Boolean(ev.audio?.audio_base64) });
          if (ev.audio?.audio_base64) {
            await playAudioInOffscreen(ev.audio.audio_base64, ev.audio.mime_type || "audio/wav", mySeq, { resumeAfter: true });
          } else if (active && mySeq === sessionSeq) {
            startListenTurn(mySeq);
          }
          return;
        }
        emit(ev);
      }
    } catch (err) {
      if (err?.name === "AbortError" || !active || mySeq !== sessionSeq) return;
      emit({ event: "error", message: String(err?.message || err) });
      releaseAll();
    } finally {
      streamAbort = null;
    }
  }

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg?.target !== "offscreen") return;

    if (msg.cmd === "START") {
      (async () => {
        currentCfg = { ...(msg.config || {}) };
        noSpeechCount = 0;
        const ok = await ensureMicGrantedAndOpen();
        if (!ok) {
          sendResponse({ ok: false });
          return;
        }
        active = true;
        const mySeq = ++sessionSeq;
        startListenTurn(mySeq);
        sendResponse({ ok: true });
      })();
      return true;
    }

    if (msg.cmd === "SET_CONFIG") {
      currentCfg = { ...currentCfg, ...(msg.config || {}) };
      sendResponse({ ok: true });
      return;
    }

    if (msg.cmd === "SEND_NOW") {
      if (recorder && recorder.state === "recording") {
        speechDetected = true;
        discardTurn = false;
        try { recorder.stop(); } catch {}
      }
      sendResponse({ ok: true });
      return;
    }

    if (msg.cmd === "LISTEN_AGAIN") {
      if (msg.config) currentCfg = { ...currentCfg, ...msg.config };
      if (active && stream) {
        const mySeq = ++sessionSeq;
        startListenTurn(mySeq);
      }
      sendResponse({ ok: true });
      return;
    }

    if (msg.cmd === "INTERRUPT") {
      stopPlayback();
      if (active && stream) {
        const mySeq = ++sessionSeq;
        startListenTurn(mySeq);
      }
      sendResponse({ ok: true });
      return;
    }

    if (msg.cmd === "REPLAY_AUDIO") {
      (async () => {
        await playAudioInOffscreen(msg.audioBase64, msg.mimeType || "audio/wav", sessionSeq, { resumeAfter: false });
        sendResponse({ ok: true });
      })();
      return true;
    }

    if (msg.cmd === "STOP") {
      releaseAll();
      sendResponse({ ok: true });
    }
  });
})();
