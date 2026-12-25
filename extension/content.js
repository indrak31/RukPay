(() => {
  if (window.__rukpayLoaded) return;
  window.__rukpayLoaded = true;

  const SUPPORTED_HOSTS = [
    { match: /swiggy\.com/i, name: "Swiggy" },
    { match: /zomato\.com/i, name: "Zomato" },
    { match: /amazon\.in/i, name: "Amazon" },
    { match: /flipkart\.com/i, name: "Flipkart" },
    { match: /blinkit\.com/i, name: "Blinkit" },
    { match: /zeptonow\.com/i, name: "Zepto" },
    { match: /myntra\.com/i, name: "Myntra" }
  ];

  const CHECKOUT_URL_RE = /(checkout|cart|bag|order|payment|buy|simulator)/i;
  const FEE_KEYWORDS = [
    "platform fee",
    "handling fee",
    "handling charge",
    "surge",
    "rain fee",
    "high demand",
    "packaging",
    "small cart",
    "convenience fee",
    "processing fee",
    "delivery fee",
    "delivery charge",
    "tip",
    "donation",
    "feeding india",
    "warranty",
    "protection plan",
    "damage protection"
  ];

  let currentOverlay = null;
  let lastSignature = "";
  let lastAudioUrl = null;
  let scanTimer = null;

  function isSimulatorPage() {
    return (
      document.documentElement.dataset.rukpaySimulator === "true" ||
      document.querySelector("[data-rukpay-merchant]") !== null
    );
  }

  function detectMerchant() {
    const simEl = document.querySelector("[data-rukpay-merchant]");
    if (simEl) return simEl.getAttribute("data-rukpay-merchant") || "Swiggy";
    const host = location.hostname;
    for (const s of SUPPORTED_HOSTS) {
      if (s.match.test(host)) return s.name;
    }
    return null;
  }

  function parseRupees(text) {
    if (!text) return 0;
    const m = String(text).replace(/,/g, "").match(/₹\s*(\d+(?:\.\d{1,2})?)|Rs\.?\s*(\d+(?:\.\d{1,2})?)/i);
    if (!m) return 0;
    return parseFloat(m[1] || m[2] || "0") || 0;
  }

  function extractFromSimulator() {
    const root = document.querySelector("[data-rukpay-merchant]");
    const merchant = root.getAttribute("data-rukpay-merchant") || "Swiggy";

    const items = [];
    document.querySelectorAll("[data-rukpay-item]").forEach((el) => {
      items.push({
        name: el.getAttribute("data-rukpay-item") || "Item",
        price: parseFloat(el.getAttribute("data-price") || "0") || 0,
        mrp: parseFloat(el.getAttribute("data-mrp") || "0") || null,
        qty: parseInt(el.getAttribute("data-qty") || "1", 10) || 1
      });
    });

    const fees = [];
    const darkPatterns = [];
    document.querySelectorAll("[data-rukpay-fee]").forEach((el) => {
      const label = el.getAttribute("data-rukpay-fee") || "Extra fee";
      const amount = parseFloat(el.getAttribute("data-amount") || "0") || 0;
      const checkbox = el.querySelector('input[type="checkbox"]');
      const active = checkbox ? checkbox.checked : true;
      if (active && amount > 0) {
        fees.push({ label, amount });
        if (checkbox) {
          darkPatterns.push(`Pre-ticked: ${label} (+₹${amount})`);
        } else if (/surge|rain|platform|handling|convenience/i.test(label)) {
          darkPatterns.push(`Hidden fee: ${label} (+₹${amount})`);
        }
      }
    });

    items.forEach((it) => {
      if (it.mrp && it.mrp > it.price * 1.35) {
        darkPatterns.push(`Inflated MRP on ${it.name} (₹${it.mrp} → ₹${it.price})`);
      }
    });

    const subtotal = items.reduce((sum, it) => sum + it.price * it.qty, 0);
    const feeTotal = fees.reduce((sum, f) => sum + f.amount, 0);
    const totalEl = document.querySelector("[data-rukpay-total]");
    const domTotal = totalEl ? parseRupees(totalEl.textContent) : 0;
    const total = domTotal > 0 ? domTotal : subtotal + feeTotal;

    return { merchant, url: location.href, items, subtotal, total, fees, dark_patterns: darkPatterns };
  }

  function extractFromLiveSite(merchant) {
    const items = [];
    const fees = [];
    const darkPatterns = [];
    const seenFees = new Set();

    // Scan visible text lines for Indian checkout fee patterns
    const candidates = document.querySelectorAll("div, li, tr, p, span, label");
    for (const el of candidates) {
      if (el.children.length > 3) continue;
      const txt = (el.innerText || "").trim();
      if (!txt || txt.length > 90) continue;
      const lower = txt.toLowerCase();
      if (!lower.includes("₹") && !lower.includes("rs")) continue;

      const matched = FEE_KEYWORDS.find((kw) => lower.includes(kw));
      if (!matched) continue;
      const amount = parseRupees(txt);
      if (amount <= 0 || amount > 5000) continue;

      const key = `${matched}:${amount}`;
      if (seenFees.has(key)) continue;
      seenFees.add(key);

      fees.push({ label: txt.slice(0, 40), amount });
      if (/tip|donation|warranty|protection/i.test(matched)) {
        darkPatterns.push(`Possible add-on: ${matched} (+₹${amount})`);
      }
    }

    // Look for pre-ticked junk checkboxes
    document.querySelectorAll('input[type="checkbox"]:checked').forEach((cb) => {
      const parentTxt = (cb.closest("label, div")?.innerText || "").trim().slice(0, 80);
      if (/(tip|donat|warranty|protect|insur|prime|plus|pass|cover|one)/i.test(parentTxt)) {
        darkPatterns.push(`Pre-ticked box: ${parentTxt.slice(0, 42)}`);
      }
    });

    // Find subtotal & grand total heuristics
    let subtotal = 0;
    let total = 0;
    for (const el of candidates) {
      if (el.children.length > 3) continue;
      const txt = (el.innerText || "").trim();
      if (!txt || txt.length > 80) continue;
      const amt = parseRupees(txt);
      if (amt <= 0 || amt > 500000) continue;
      if (/(to pay|grand total|order total|total payable|total amount)/i.test(txt)) {
        total = Math.max(total, amt);
      } else if (/(item total|subtotal|bag total)/i.test(txt)) {
        subtotal = Math.max(subtotal, amt);
      }
    }

    if (total === 0 && subtotal > 0) {
      total = subtotal + fees.reduce((s, f) => s + f.amount, 0);
    }
    if (subtotal === 0 && total > 0) {
      subtotal = Math.max(0, total - fees.reduce((s, f) => s + f.amount, 0));
    }

    return { merchant, url: location.href, items, subtotal, total, fees, dark_patterns: darkPatterns };
  }

  function collectCartData() {
    if (isSimulatorPage()) return extractFromSimulator();
    const merchant = detectMerchant();
    if (!merchant) return null;
    if (!CHECKOUT_URL_RE.test(location.href)) return null;
    const data = extractFromLiveSite(merchant);
    if (data.total <= 0 && data.fees.length === 0) return null;
    return data;
  }

  function stripJunkOnPage() {
    let unchecked = 0;
    let savedEstimate = 0;

    // 1. Simulator structured fees
    document.querySelectorAll('[data-rukpay-fee] input[type="checkbox"]:checked').forEach((cb) => {
      const wrap = cb.closest("[data-rukpay-fee]");
      const amt = parseFloat(wrap?.getAttribute("data-amount") || "0") || 0;
      cb.click();
      unchecked++;
      savedEstimate += amt;
    });

    // 2. Generic real-site pre-ticked junk boxes
    if (unchecked === 0) {
      document.querySelectorAll('input[type="checkbox"]:checked').forEach((cb) => {
        const parentTxt = (cb.closest("label, div")?.innerText || "").trim();
        if (/(tip|donat|warranty|protect|insur|cover|add-on)/i.test(parentTxt)) {
          savedEstimate += parseRupees(parentTxt);
          cb.click();
          unchecked++;
        }
      });
    }

    return { unchecked, savedEstimate };
  }

  function getOverlayLogoUrl(theme) {
    const file = theme === "dark" ? "icons/icon48-dark.png" : "icons/icon48-light.png";
    return chrome.runtime.getURL(file);
  }

  let currentTheme = "light";
  let holidaySnowEnabled = true;
  let overlaySnowRaf = null;
  let overlayFlakes = [];
  const HOLIDAY_START = new Date("2026-12-15T00:00:00").getTime();
  const HOLIDAY_END = new Date("2027-01-03T00:00:00").getTime();
  const inHolidayWindow = Date.now() >= HOLIDAY_START && Date.now() < HOLIDAY_END;
  const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;

  function syncOverlaySnow() {
    if (!currentOverlay) return;
    const active = inHolidayWindow && holidaySnowEnabled;
    currentOverlay.classList.toggle("rp-holiday", active);
    const canvas = currentOverlay.querySelector(".rp-snow-canvas");
    if (overlaySnowRaf) {
      cancelAnimationFrame(overlaySnowRaf);
      overlaySnowRaf = null;
    }
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    if (!active) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      return;
    }
    const draw = (ts = 0) => {
      if (!currentOverlay || !inHolidayWindow || !holidaySnowEnabled) return;
      const w = currentOverlay.clientWidth || 348;
      const h = currentOverlay.clientHeight || 360;
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      if (overlayFlakes.length === 0) {
        overlayFlakes = Array.from({ length: 16 }, () => ({
          x: Math.random() * w,
          y: Math.random() * h,
          r: 1.2 + Math.random() * 2.1,
          vy: 0.3 + Math.random() * 0.55,
          phase: Math.random() * Math.PI * 2,
          alpha: 0.4 + Math.random() * 0.35
        }));
      }
      ctx.clearRect(0, 0, w, h);
      const rgb = currentTheme === "dark" ? "255, 255, 255" : "126, 162, 200";
      const t = ts * 0.001;
      for (const f of overlayFlakes) {
        if (!reducedMotion) {
          f.y += f.vy;
          f.x += Math.sin(t * 0.9 + f.phase) * 0.3;
          if (f.y > h + 6) {
            f.y = -6;
            f.x = Math.random() * w;
          }
        }
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${rgb}, ${f.alpha})`;
        ctx.fill();
      }
      if (!reducedMotion) overlaySnowRaf = requestAnimationFrame(draw);
    };
    draw(0);
  }

  function applyOverlayTheme(theme) {
    currentTheme = theme === "dark" ? "dark" : "light";
    if (!currentOverlay) return;
    currentOverlay.classList.toggle("rp-dark", currentTheme === "dark");
    const logo = currentOverlay.querySelector(".rp-logo");
    if (logo) logo.src = getOverlayLogoUrl(currentTheme);
  }

  if (chrome.storage?.local) {
    chrome.storage.local.get(["theme", "holidaySnow"], (res) => {
      holidaySnowEnabled = res?.holidaySnow !== false;
      applyOverlayTheme(res?.theme === "dark" ? "dark" : "light");
      syncOverlaySnow();
    });
    chrome.storage.onChanged.addListener((changes) => {
      if (changes.theme) {
        applyOverlayTheme(changes.theme.newValue === "dark" ? "dark" : "light");
      }
      if (changes.holidaySnow) {
        holidaySnowEnabled = changes.holidaySnow.newValue !== false;
        syncOverlaySnow();
      }
    });
  }

  function ensureOverlay() {
    if (currentOverlay && document.body.contains(currentOverlay)) return currentOverlay;
    const logoUrl = getOverlayLogoUrl(currentTheme);
    const el = document.createElement("aside");
    el.id = "rukpay-overlay";
    if (currentTheme === "dark") el.classList.add("rp-dark");
    el.innerHTML = `
      <canvas class="rp-snow-canvas" aria-hidden="true"></canvas>
      <div class="rp-head">
        <div class="rp-brand">
          <img class="rp-logo" src="${logoUrl}" alt="RukPay" />
          <span>Ruk<span class="rp-pay">Pay</span></span>
          <span class="rp-pill">Checkout guard</span>
        </div>
        <button type="button" class="rp-close" id="rp-close-btn" title="Dismiss" aria-label="Dismiss">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round">
            <path d="M18 6 6 18M6 6l12 12" />
          </svg>
        </button>
      </div>
      <div id="rp-body" class="rp-body">
        <div class="rp-loading">
          <svg class="rp-spin" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round">
            <path d="M21 12a9 9 0 1 1-6.219-8.56" />
          </svg>
          <span>Scanning checkout with Sarvam 105B…</span>
        </div>
      </div>
    `;
    document.body.appendChild(el);
    el.querySelector("#rp-close-btn").addEventListener("click", () => {
      el.classList.add("rp-hidden");
    });
    currentOverlay = el;
    syncOverlaySnow();
    return el;
  }

  function playBase64Audio(base64, mimeType = "audio/wav") {
    try {
      if (lastAudioUrl) {
        URL.revokeObjectURL(lastAudioUrl);
        lastAudioUrl = null;
      }
      const audio = new Audio(`data:${mimeType};base64,${base64}`);
      audio.volume = 1.0;
      audio.play().catch(() => {
        // Browser autoplay policies may wait for a click — button still lets user replay
      });
      return audio;
    } catch {
      return null;
    }
  }

  function renderResult(data) {
    const el = ensureOverlay();
    el.classList.remove("rp-hidden");
    const body = el.querySelector("#rp-body");
    const a = data.analysis || {};
    const risk = Number(a.risk_score ?? 50);
    const level = String(a.risk_level || "MEDIUM").toUpperCase();
    const junk = Math.round(Number(data.junk_total || 0));
    const total = Math.round(Number(data.total || 0));
    const subtotal = Math.round(Number(data.subtotal || 0));

    const badgeClass =
      level === "CRITICAL" || level === "HIGH" ? "rp-risk-high" : level === "MEDIUM" ? "rp-risk-med" : "rp-risk-low";

    const tacticsHtml = (a.tactics_detected || data.dark_patterns || [])
      .slice(0, 4)
      .map((t) => `<span class="rp-tag">${escapeHtml(t)}</span>`)
      .join("");

    const feesHtml = (data.fees || [])
      .slice(0, 5)
      .map(
        (f) => `<div class="rp-fee-row"><span>${escapeHtml(f.label)}</span><strong>+₹${Math.round(f.amount)}</strong></div>`
      )
      .join("");

    const denom = Math.max(1, total, subtotal + junk);
    const basePct = Math.round((subtotal / denom) * 100);
    const extraPct = Math.max(junk > 0 ? 6 : 0, 100 - basePct);

    body.innerHTML = `
      <div class="rp-score-row">
        <div>
          <div class="rp-total-label">${escapeHtml(data.merchant)} true cost</div>
          <div class="rp-total-val-row">
            <span class="rp-total-val">₹${total}</span>
            ${junk > 0 ? `<span class="rp-junk">+₹${junk} extra</span>` : ""}
          </div>
          <div class="rp-sub">Items subtotal: ₹${subtotal}</div>
        </div>
        <div class="rp-risk-badge ${badgeClass}">
          <span class="rp-risk-num">${risk}</span>
          <span class="rp-risk-lvl">${level}</span>
        </div>
      </div>
      <div class="rp-cost-bar" aria-hidden="true">
        <span class="rp-cost-base" style="width:${basePct}%"></span>
        ${junk > 0 ? `<span class="rp-cost-extra" style="width:${extraPct}%"></span>` : ""}
      </div>

      <div class="rp-headline">${escapeHtml(a.headline || "Checkout audit complete")}</div>
      <div class="rp-voice-quote">“${escapeHtml(a.voice_script || a.smart_move || "")}”</div>

      ${feesHtml ? `<div class="rp-fees">${feesHtml}</div>` : ""}
      ${tacticsHtml ? `<div class="rp-tags">${tacticsHtml}</div>` : ""}

      <div class="rp-actions">
        <button type="button" id="rp-strip-btn" class="rp-btn rp-btn-ghost">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/></svg>
          <span>Strip</span>
        </button>
        <button type="button" id="rp-freeze-btn" class="rp-btn rp-btn-warn">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>
          <span>Freeze 2h</span>
        </button>
        <button type="button" id="rp-voice-btn" class="rp-btn rp-btn-primary">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/></svg>
          <span>Speak Back</span>
        </button>
      </div>
      <div class="rp-aux-row">
        ${
          data.audio?.audio_base64
            ? `<button type="button" id="rp-play-btn" class="rp-play">
                 <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/></svg>
                 <span>Play alert</span>
               </button>`
            : `<span></span>`
        }
        <button type="button" id="rp-translate-btn" class="rp-play rp-translate-btn">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 8 6 6"/><path d="m4 14 6-6 2-3"/><path d="M2 5h12"/><path d="M7 2h1"/><path d="m22 22-5-10-5 10"/><path d="M14 18h6"/></svg>
          <span>Translate breakdown</span>
        </button>
      </div>
      ${
        data.audio_error
          ? `<div class="rp-muted">Voice note unavailable: ${escapeHtml(data.audio_error.slice(0, 70))}</div>`
          : ""
      }
      <div id="rp-translated" class="rp-translated" style="display:none;"></div>
      <div id="rp-status" class="rp-status"></div>
    `;

    const translateBtn = body.querySelector("#rp-translate-btn");
    const translatedBox = body.querySelector("#rp-translated");
    if (translateBtn && translatedBox) {
      translateBtn.addEventListener("click", () => {
        const feeText = (data.fees || [])
          .slice(0, 6)
          .map((f) => `${f.label}: Rs ${Math.round(Number(f.amount || 0))}`)
          .join(". ");
        const dpText = (a.tactics_detected || data.dark_patterns || []).slice(0, 4).join(", ");
        const src = [
          `${data.merchant} total is Rs ${total}, including Rs ${junk} in extra fees.`,
          feeText ? `Fees: ${feeText}.` : "",
          dpText ? `Dark patterns: ${dpText}.` : ""
        ]
          .filter(Boolean)
          .join(" ");

        translateBtn.disabled = true;
        translateBtn.querySelector("span").textContent = "Translating…";
        chrome.runtime.sendMessage(
          {
            type: "TRANSLATE_TEXT",
            text: src,
            sourceLanguageCode: "en-IN",
            targetLanguageCode: data.language_code || "hi-IN"
          },
          (resp) => {
            translateBtn.disabled = false;
            translateBtn.querySelector("span").textContent = "Translate breakdown";
            if (chrome.runtime.lastError) {
              translatedBox.innerHTML = `<div class="rp-translated-meta">Extension reloaded</div><div>Refresh this tab and try again.</div>`;
            } else if (!resp?.ok || !resp.data?.translated_text) {
              translatedBox.innerHTML = `<div class="rp-translated-meta">Translation failed</div><div>${escapeHtml(resp?.error || "Could not reach backend.")}</div>`;
            } else {
              translatedBox.innerHTML = `<div class="rp-translated-meta">${escapeHtml(resp.data.model || "sarvam-translate")} · ${escapeHtml(resp.data.target_language_code || "")}</div><div>${escapeHtml(resp.data.translated_text)}</div>`;
            }
            translatedBox.style.display = "block";
          }
        );
      });
    }

    if (data.audio?.audio_base64) {
      playBase64Audio(data.audio.audio_base64, data.audio.mime_type);
      const playBtn = body.querySelector("#rp-play-btn");
      if (playBtn) {
        playBtn.addEventListener("click", () => {
          playBase64Audio(data.audio.audio_base64, data.audio.mime_type);
        });
      }
    }

    body.querySelector("#rp-strip-btn").addEventListener("click", () => {
      const res = stripJunkOnPage();
      const status = body.querySelector("#rp-status");
      if (res.unchecked > 0) {
        status.textContent = `Stripped ${res.unchecked} pre-ticked add-on(s) · Saved ₹${Math.round(res.savedEstimate)}`;
        chrome.runtime.sendMessage({
          type: "RECORD_SAVING",
          kind: "junk",
          amount: res.savedEstimate,
          merchant: data.merchant
        });
        lastSignature = "";
        setTimeout(runScan, 500);
      } else {
        status.textContent = "No pre-ticked junk checkboxes found on page.";
      }
    });

    body.querySelector("#rp-freeze-btn").addEventListener("click", () => {
      chrome.runtime.sendMessage({
        type: "RECORD_SAVING",
        kind: "freeze",
        amount: total,
        merchant: data.merchant,
        note: `Blocked ₹${total} (₹${junk} extra fees)`
      });
      body.querySelector("#rp-status").textContent = `Cart frozen for 2h · +₹${total} logged to your Savings Vault.`;
      body.querySelector("#rp-freeze-btn").disabled = true;
      body.querySelector("#rp-freeze-btn").textContent = "Frozen";
    });

    body.querySelector("#rp-voice-btn").addEventListener("click", () => {
      chrome.runtime.sendMessage({ type: "OPEN_SIDE_PANEL" });
    });
  }

  function renderError(errMsg) {
    const el = ensureOverlay();
    el.classList.remove("rp-hidden");
    const body = el.querySelector("#rp-body");
    body.innerHTML = `
      <div class="rp-err-title">Backend not ready</div>
      <div class="rp-err-msg">${escapeHtml(errMsg)}</div>
      <div class="rp-muted" style="margin-top:8px;">Start FastAPI at <code>localhost:8000</code> with your Sarvam API key in <code>backend/.env</code>.</div>
      <button type="button" id="rp-retry-btn" class="rp-btn rp-btn-ghost" style="margin-top:10px;width:100%;">Retry Scan</button>
    `;
    body.querySelector("#rp-retry-btn").addEventListener("click", () => {
      lastSignature = "";
      runScan();
    });
  }

  function escapeHtml(s) {
    return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }

  function runScan() {
    const cart = collectCartData();
    if (!cart) return;

    const simHourEl = document.querySelector("[data-rukpay-hour]");
    if (simHourEl) {
      cart.hour_local = parseInt(simHourEl.getAttribute("data-rukpay-hour") || "23", 10);
    }

    const sig = JSON.stringify({
      m: cart.merchant,
      t: cart.total,
      f: cart.fees.length,
      dp: cart.dark_patterns.length,
      h: cart.hour_local
    });
    if (sig === lastSignature) return;
    lastSignature = sig;

    const el = ensureOverlay();
    el.classList.remove("rp-hidden");
    el.querySelector("#rp-body").innerHTML = `
      <div class="rp-loading">
        <svg class="rp-spin" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true">
          <path d="M21 12a9 9 0 1 1-6.219-8.56" />
        </svg>
        <span>Auditing ${escapeHtml(cart.merchant)} (₹${Math.round(cart.total)}) with Sarvam 105B…</span>
      </div>`;

    chrome.runtime.sendMessage({ type: "INTERCEPT_CHECKOUT", payload: cart }, (resp) => {
      if (chrome.runtime.lastError) {
        renderError(chrome.runtime.lastError.message);
        return;
      }
      if (!resp || !resp.ok) {
        renderError(resp?.error || "Failed to reach backend.");
        return;
      }
      renderResult(resp.data);
    });
  }

  function scheduleScan() {
    clearTimeout(scanTimer);
    scanTimer = setTimeout(runScan, 600);
  }

  // Trigger scan immediately + whenever user toggles checkboxes / cart updates (SPAs)
  scheduleScan();
  document.addEventListener("change", (e) => {
    if (e.target && e.target.matches('input[type="checkbox"]')) {
      scheduleScan();
    }
  });
  // Allow simulator button to trigger instant re-scan
  window.addEventListener("rukpay:rescan", () => {
    lastSignature = "";
    runScan();
  });
})();
