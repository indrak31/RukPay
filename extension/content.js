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
    "gst",
    "tax",
    "tip",
    "donation",
    "feeding india",
    "warranty",
    "protection plan",
    "damage protection"
  ];
  const PAYMENT_CHOICE_RE = /\b(upi|card|wallet|cod|cash on delivery|netbanking|emi|pay later|gpay|phonepe|paytm)\b/i;

  let currentOverlay = null;
  let lastSignature = "";
  let scanSeq = 0;
  let scanTimer = null;
  let currentLanguage = "hi-IN";
  let currentTheme = "light";
  let holidaySnowEnabled = true;
  let overlaySnowRaf = null;
  let overlayFlakes = [];
  let pendingCandidates = [];
  let lastCartData = null;
  let lastAudioEl = null;

  const HOLIDAY_START = new Date("2026-12-15T00:00:00").getTime();
  const HOLIDAY_END = new Date("2027-01-03T00:00:00").getTime();
  const inHolidayWindow = Date.now() >= HOLIDAY_START && Date.now() < HOLIDAY_END;
  const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;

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

  function parseRupeesToPaise(text) {
    if (!text) return 0;
    const m = String(text).replace(/,/g, "").match(/₹\s*(\d+(?:\.\d{1,2})?)|Rs\.?\s*(\d+(?:\.\d{1,2})?)/i);
    if (!m) return 0;
    const n = parseFloat(m[1] || m[2] || "0");
    return Number.isFinite(n) ? Math.round(n * 100) : 0;
  }

  function formatInrPaise(paise) {
    const sign = paise < 0 ? "-" : "";
    const abs = Math.abs(Math.round(Number(paise) || 0));
    const r = Math.floor(abs / 100);
    const p = abs % 100;
    return p === 0 ? `${sign}₹${r.toLocaleString("en-IN")}` : `${sign}₹${r.toLocaleString("en-IN")}.${String(p).padStart(2, "0")}`;
  }

  function escapeHtml(s) {
    return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }

  function getStableCartId(merchant, items, source) {
    const sig = (items || [])
      .map((it) => `${String(it.name || "").toLowerCase()}:${Math.round((it.price || 0) * 100)}:${it.qty || 1}`)
      .sort()
      .join("|");
    const raw = `${source}::${String(merchant || "").toLowerCase()}::${sig}`;
    let h = 0x811c9dc5;
    for (let i = 0; i < raw.length; i++) {
      h ^= raw.charCodeAt(i);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    return `cart-${String(merchant || "checkout").toLowerCase().replace(/[^a-z0-9]/g, "")}-${h.toString(16).padStart(8, "0")}`;
  }

  function extractFromSimulator() {
    const root = document.querySelector("[data-rukpay-merchant]");
    const merchant = root.getAttribute("data-rukpay-merchant") || "Swiggy";

    const items = [];
    root.querySelectorAll("[data-rukpay-item]").forEach((el, idx) => {
      const price = parseFloat(el.getAttribute("data-price") || "0") || 0;
      const mrp = parseFloat(el.getAttribute("data-mrp") || "0") || 0;
      const qty = parseInt(el.getAttribute("data-qty") || "1", 10) || 1;
      items.push({
        id: `sim-item-${idx + 1}`,
        name: el.getAttribute("data-rukpay-item") || "Item",
        price,
        price_paise: Math.round(price * 100),
        mrp: mrp > 0 ? mrp : null,
        qty,
        source: "simulator"
      });
    });

    const fees = [];
    root.querySelectorAll("[data-rukpay-fee]").forEach((el, idx) => {
      const label = el.getAttribute("data-rukpay-fee") || "Charge";
      const amount = parseFloat(el.getAttribute("data-amount") || "0") || 0;
      const checkbox = el.querySelector('input[type="checkbox"]');
      const active = checkbox ? checkbox.checked : true;
      const explicitCategory = el.getAttribute("data-category") || (checkbox ? "optional_addon" : "required_charge");
      const originAttr = el.getAttribute("data-selection-origin");
      const removableAttr = el.getAttribute("data-removable");
      const selectionState = checkbox
        ? (checkbox.checked ? (originAttr || "unknown") : "unselected")
        : "required";
      const removable = removableAttr === "true" || (checkbox !== null && removableAttr !== "false");

      fees.push({
        id: `sim-fee-${idx + 1}`,
        label,
        amount,
        amount_paise: Math.round(amount * 100),
        category: explicitCategory,
        selection_state: selectionState,
        selected: active,
        removable: removable && active,
        source: "simulator",
        _el: el
      });
    });

    const subtotalPaise = items.reduce((sum, it) => sum + it.price_paise * it.qty, 0);
    const totalEl = root.querySelector("[data-rukpay-total]");
    const domTotalPaise = totalEl ? parseRupeesToPaise(totalEl.textContent) : 0;
    const activeFeesPaise = fees.filter((f) => f.selected).reduce((sum, f) => sum + f.amount_paise, 0);
    const totalPaise = domTotalPaise > 0 ? domTotalPaise : subtotalPaise + activeFeesPaise;

    const simHourEl = document.querySelector("[data-rukpay-hour]");
    const hourLocal = simHourEl ? parseInt(simHourEl.getAttribute("data-rukpay-hour") || "23", 10) : new Date().getHours();

    return {
      source: "simulator",
      merchant,
      cartId: getStableCartId(merchant, items, "simulator"),
      items,
      subtotal: subtotalPaise / 100,
      subtotal_paise: subtotalPaise,
      total: totalPaise / 100,
      total_paise: totalPaise,
      fees: fees.map(({ _el, ...rest }) => rest),
      _feeEls: fees.map((f) => ({ label: f.label, amountPaise: f.amount_paise, selectionState: f.selection_state, removable: f.removable, el: f._el })),
      hour_local: hourLocal,
      language_code: currentLanguage
    };
  }

  function extractFromLiveSite(merchant) {
    // Strictly scoped to main content and excludes RukPay's own overlay.
    // On unverified live DOMs, ambiguous rows are treated as read-only (removable: false).
    const items = [];
    const fees = [];
    const seenFees = new Set();

    const candidates = document.querySelectorAll("main div, main li, main tr, main p, main span, main label, div, li, tr");
    for (const el of candidates) {
      if (el.closest("#rukpay-overlay")) continue;
      if (el.children.length > 3) continue;
      const txt = (el.innerText || "").trim();
      if (!txt || txt.length > 90) continue;
      if (PAYMENT_CHOICE_RE.test(txt)) continue;
      const lower = txt.toLowerCase();
      if (!lower.includes("₹") && !lower.includes("rs")) continue;

      const matched = FEE_KEYWORDS.find((kw) => lower.includes(kw));
      if (!matched) continue;
      const paise = parseRupeesToPaise(txt);
      if (paise <= 0 || paise > 500000) continue;

      const key = `${matched}:${paise}`;
      if (seenFees.has(key)) continue;
      seenFees.add(key);

      const isTax = /\b(gst|tax)\b/i.test(matched);
      fees.push({
        id: `dom-fee-${fees.length + 1}`,
        label: txt.slice(0, 48),
        amount: paise / 100,
        amount_paise: paise,
        category: isTax ? "tax" : "required_charge",
        selection_state: isTax ? "required" : "unknown",
        selected: true,
        // Never guess removability on arbitrary unverified live DOM rows!
        removable: false,
        source: "merchant_dom"
      });
    }

    let subtotalPaise = 0;
    let totalPaise = 0;
    for (const el of candidates) {
      if (el.closest("#rukpay-overlay")) continue;
      if (el.children.length > 3) continue;
      const txt = (el.innerText || "").trim();
      if (!txt || txt.length > 80) continue;
      const paise = parseRupeesToPaise(txt);
      if (paise <= 0 || paise > 50000000) continue;
      if (/(to pay|grand total|order total|total payable|total amount)/i.test(txt)) {
        totalPaise = Math.max(totalPaise, paise);
      } else if (/(item total|subtotal|bag total)/i.test(txt)) {
        subtotalPaise = Math.max(subtotalPaise, paise);
      }
    }

    return {
      source: "merchant_dom",
      merchant,
      cartId: getStableCartId(merchant, items, "merchant_dom"),
      items,
      subtotal: subtotalPaise > 0 ? subtotalPaise / 100 : null,
      subtotal_paise: subtotalPaise > 0 ? subtotalPaise : null,
      total: totalPaise > 0 ? totalPaise / 100 : null,
      total_paise: totalPaise > 0 ? totalPaise : null,
      fees,
      _feeEls: [],
      hour_local: new Date().getHours(),
      language_code: currentLanguage
    };
  }

  function collectCartData() {
    if (isSimulatorPage()) return extractFromSimulator();
    const merchant = detectMerchant();
    if (!merchant) return null;
    if (!CHECKOUT_URL_RE.test(location.pathname)) return null;
    const data = extractFromLiveSite(merchant);
    if (!data.total_paise && data.fees.length === 0) return null;
    return data;
  }

  function buildScanSignature(cart) {
    return JSON.stringify({
      s: cart.source,
      p: location.pathname,
      m: cart.merchant,
      sub: cart.subtotal_paise,
      t: cart.total_paise,
      h: cart.hour_local,
      l: cart.language_code,
      items: (cart.items || []).map((it) => [it.name, it.price_paise, it.qty]),
      fees: (cart.fees || []).map((f) => [f.label, f.amount_paise, f.category, f.selection_state, f.selected])
    });
  }

  function readSettledDomTotalPaise(cartSource) {
    if (cartSource === "simulator") {
      const el = document.querySelector("[data-rukpay-total]");
      return el ? parseRupeesToPaise(el.textContent) : null;
    }
    let totalPaise = 0;
    const els = document.querySelectorAll("div, li, tr, p, span");
    for (const el of els) {
      if (el.closest("#rukpay-overlay") || el.children.length > 3) continue;
      const txt = (el.innerText || "").trim();
      if (!txt || txt.length > 80) continue;
      if (/(to pay|grand total|order total|total payable|total amount)/i.test(txt)) {
        totalPaise = Math.max(totalPaise, parseRupeesToPaise(txt));
      }
    }
    return totalPaise > 0 ? totalPaise : null;
  }

  function findConfirmedCandidates(cart) {
    // Only return verified `default_selected` optional add-ons inside scoped rows.
    // Deliberately user_selected add-ons and ambiguous live rows are NEVER auto-unchecked.
    if (!cart || !Array.isArray(cart._feeEls)) return [];
    return cart._feeEls
      .filter((entry) => entry.removable && entry.selectionState === "default_selected")
      .map((entry) => {
        const cb = entry.el?.querySelector('input[type="checkbox"]:checked');
        if (!cb) return null;
        return {
          label: entry.label,
          amountPaise: entry.amountPaise,
          checkbox: cb
        };
      })
      .filter(Boolean);
  }

  function getOverlayLogoUrl(theme) {
    const file = theme === "dark" ? "icons/icon48-dark.png" : "icons/icon48-light.png";
    return chrome.runtime.getURL(file);
  }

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
        overlayFlakes = Array.from({ length: 14 }, () => ({
          x: Math.random() * w,
          y: Math.random() * h,
          r: 1.2 + Math.random() * 2.0,
          vy: 0.3 + Math.random() * 0.5,
          phase: Math.random() * Math.PI * 2,
          alpha: 0.35 + Math.random() * 0.35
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
    chrome.storage.local.get(["theme", "holidaySnow", "languageCode"], (res) => {
      holidaySnowEnabled = res?.holidaySnow !== false;
      currentLanguage = res?.languageCode || "hi-IN";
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
      if (changes.languageCode && changes.languageCode.newValue) {
        currentLanguage = changes.languageCode.newValue;
        lastSignature = "";
        scheduleScan();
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
          <span>Reviewing checkout bill…</span>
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
      if (lastAudioEl) {
        lastAudioEl.pause();
        lastAudioEl = null;
      }
      const audio = new Audio(`data:${mimeType};base64,${base64}`);
      audio.volume = 1.0;
      audio.play().catch(() => {});
      lastAudioEl = audio;
      return audio;
    } catch {
      return null;
    }
  }

  function renderResult(data, cartSnapshot) {
    const el = ensureOverlay();
    el.classList.remove("rp-hidden");
    const body = el.querySelector("#rp-body");
    const bd = data.breakdown || {};
    const a = data.analysis || {};
    const risk = Number(a.risk_score ?? 0);
    const level = String(a.risk_level || "LOW").toUpperCase();
    const beforePaise = bd.total_before_paise ?? Math.round(Number(data.total || 0) * 100);
    const removablePaise = bd.removable_paise ?? 0;
    const remainingPaise = bd.remaining_charges_paise ?? 0;
    const afterPaise = bd.total_after_paise ?? beforePaise;
    const itemsPaise = bd.items_subtotal_paise ?? Math.round(Number(data.subtotal || 0) * 100);

    const badgeClass =
      level === "CRITICAL" || level === "HIGH" ? "rp-risk-high" : level === "MEDIUM" ? "rp-risk-med" : "rp-risk-low";

    const tacticsHtml = (a.tactics_detected || data.dark_patterns || [])
      .slice(0, 4)
      .map((t) => `<span class="rp-tag">${escapeHtml(t)}</span>`)
      .join("");

    pendingCandidates = findConfirmedCandidates(cartSnapshot);
    const denom = Math.max(1, beforePaise);
    const basePct = Math.round((itemsPaise / denom) * 100);
    const extraPct = Math.max(beforePaise > itemsPaise ? 5 : 0, 100 - basePct);

    body.innerHTML = `
      <div class="rp-score-row">
        <div>
          <div class="rp-total-label">${escapeHtml(data.merchant)} bill ${cartSnapshot?.source === "simulator" ? "· Demo" : "· Live"}</div>
          <div class="rp-total-val-row">
            <span class="rp-total-val">${formatInrPaise(beforePaise)}</span>
            ${removablePaise > 0 ? `<span class="rp-junk">−${formatInrPaise(removablePaise)} optional</span>` : ""}
          </div>
          <div class="rp-sub">Items ${formatInrPaise(itemsPaise)} · Other ${formatInrPaise(remainingPaise)}</div>
        </div>
        <div class="rp-risk-badge ${badgeClass}">
          <span class="rp-risk-num">${risk}</span>
          <span class="rp-risk-lvl">${escapeHtml(level)}</span>
        </div>
      </div>
      <div class="rp-cost-bar" aria-hidden="true">
        <span class="rp-cost-base" style="width:${basePct}%"></span>
        ${beforePaise > itemsPaise ? `<span class="rp-cost-extra" style="width:${extraPct}%"></span>` : ""}
      </div>

      ${removablePaise > 0 ? `
        <div class="rp-fees" aria-label="Before and after summary">
          <div class="rp-fee-row"><span>Original total</span><span>${formatInrPaise(beforePaise)}</span></div>
          <div class="rp-fee-row"><span>Pre-selected add-ons</span><strong>−${formatInrPaise(removablePaise)}</strong></div>
          <div class="rp-fee-row"><span>Remaining charges</span><span>${formatInrPaise(remainingPaise)}</span></div>
          <div class="rp-fee-row"><strong>Revised total</strong><strong>${formatInrPaise(afterPaise)}</strong></div>
        </div>` : ""}

      <div class="rp-headline">${escapeHtml(a.headline || "Checkout review ready")}</div>
      <div class="rp-voice-quote">“${escapeHtml(a.voice_script || a.smart_move || "")}”</div>
      ${tacticsHtml ? `<div class="rp-tags">${tacticsHtml}</div>` : ""}

      <div id="rp-confirm-box" class="rp-translated" style="display:none;"></div>

      <div class="rp-actions">
        <button type="button" id="rp-strip-btn" class="rp-btn rp-btn-ghost" ${pendingCandidates.length === 0 ? "disabled" : ""}>
          <span>${pendingCandidates.length > 0 ? `Review (${pendingCandidates.length})` : "Read-only"}</span>
        </button>
        <button type="button" id="rp-freeze-btn" class="rp-btn rp-btn-warn">
          <span>Pause 2h</span>
        </button>
        <button type="button" id="rp-voice-btn" class="rp-btn rp-btn-primary">
          <span>Side Panel</span>
        </button>
      </div>
      <div class="rp-aux-row">
        ${data.audio?.audio_base64
          ? `<button type="button" id="rp-play-btn" class="rp-play"><span>Play alert</span></button>`
          : `<span></span>`}
        <button type="button" id="rp-translate-btn" class="rp-play rp-translate-btn">
          <span>Translate</span>
        </button>
      </div>
      ${data.audio_error ? `<div class="rp-muted">Voice audio unavailable: ${escapeHtml(data.audio_error.slice(0, 70))}</div>` : ""}
      <div id="rp-translated" class="rp-translated" style="display:none;"></div>
      <div id="rp-status" class="rp-status" role="status"></div>
    `;

    const statusEl = body.querySelector("#rp-status");
    const confirmBox = body.querySelector("#rp-confirm-box");
    const stripBtn = body.querySelector("#rp-strip-btn");

    if (stripBtn && pendingCandidates.length > 0) {
      stripBtn.addEventListener("click", () => {
        const list = pendingCandidates
          .map((c) => `<li>${escapeHtml(c.label)} (${formatInrPaise(c.amountPaise)})</li>`)
          .join("");
        confirmBox.innerHTML = `
          <div class="rp-translated-meta">Confirm optional removals (no order submitted)</div>
          <ul style="margin:4px 0 8px 16px;">${list}</ul>
          <div style="display:flex;gap:6px;">
            <button type="button" id="rp-confirm-yes" class="rp-btn rp-btn-primary" style="flex:1;height:30px;">Uncheck selected</button>
            <button type="button" id="rp-confirm-no" class="rp-btn rp-btn-ghost" style="flex:1;height:30px;">Cancel</button>
          </div>
        `;
        confirmBox.style.display = "block";
        confirmBox.querySelector("#rp-confirm-no").addEventListener("click", () => {
          confirmBox.style.display = "none";
        });
        confirmBox.querySelector("#rp-confirm-yes").addEventListener("click", () => {
          confirmBox.style.display = "none";
          const expectedPaise = pendingCandidates.reduce((s, c) => s + c.amountPaise, 0);
          const beforeDomPaise = readSettledDomTotalPaise(cartSnapshot.source);
          const labels = pendingCandidates.map((c) => c.label);
          let unchecked = 0;
          for (const c of pendingCandidates) {
            if (c.checkbox.checked && document.contains(c.checkbox)) {
              c.checkbox.click();
              unchecked++;
            }
          }
          if (unchecked === 0) {
            statusEl.textContent = "No eligible pre-selected boxes remained checked.";
            return;
          }
          // Reread settled total after DOM updates before crediting savings
          setTimeout(() => {
            const afterDomPaise = readSettledDomTotalPaise(cartSnapshot.source);
            const verifiedDelta =
              beforeDomPaise != null && afterDomPaise != null ? beforeDomPaise - afterDomPaise : null;
            const actionId = `strip:${cartSnapshot.cartId}:${beforeDomPaise ?? 0}:${labels.sort().join("|")}`;

            if (verifiedDelta != null && verifiedDelta === expectedPaise) {
              statusEl.textContent = `Verified: removed ${unchecked} optional add-on(s), saved ${formatInrPaise(verifiedDelta)}.`;
              chrome.runtime.sendMessage({
                type: "RECORD_SAVING",
                kind: "verified_saving",
                actionId,
                cartId: cartSnapshot.cartId,
                amountPaise: verifiedDelta,
                merchant: data.merchant,
                source: cartSnapshot.source,
                note: labels.join(", ")
              });
            } else {
              statusEl.textContent = `Estimate only (${formatInrPaise(expectedPaise)}): merchant total could not be verified — ₹0 confirmed savings logged.`;
              chrome.runtime.sendMessage({
                type: "RECORD_SAVING",
                kind: "unverified_estimate",
                actionId: `est:${actionId}`,
                cartId: cartSnapshot.cartId,
                amountPaise: expectedPaise,
                merchant: data.merchant,
                source: cartSnapshot.source,
                note: `Unverified delta (expected ${formatInrPaise(expectedPaise)})`
              });
            }
            lastSignature = "";
            setTimeout(runScan, 350);
          }, 350);
        });
      });
    }

    const freezeBtn = body.querySelector("#rp-freeze-btn");
    freezeBtn.addEventListener("click", () => {
      confirmBox.innerHTML = `
        <div class="rp-translated-meta">Voluntary 2-hour pause (not counted as savings)</div>
        <div style="margin-bottom:8px;">Sets a local reminder for ${escapeHtml(data.merchant)} (${formatInrPaise(afterPaise || beforePaise)}). RukPay does not block the merchant.</div>
        <div style="display:flex;gap:6px;">
          <button type="button" id="rp-pause-yes" class="rp-btn rp-btn-warn" style="flex:1;height:30px;">Start 2h pause</button>
          <button type="button" id="rp-pause-no" class="rp-btn rp-btn-ghost" style="flex:1;height:30px;">Cancel</button>
        </div>
      `;
      confirmBox.style.display = "block";
      confirmBox.querySelector("#rp-pause-no").addEventListener("click", () => {
        confirmBox.style.display = "none";
      });
      confirmBox.querySelector("#rp-pause-yes").addEventListener("click", () => {
        confirmBox.style.display = "none";
        chrome.runtime.sendMessage({
          type: "RECORD_SAVING",
          kind: "freeze",
          cartId: cartSnapshot.cartId,
          amountPaise: beforePaise,
          merchant: data.merchant,
          source: cartSnapshot.source,
          note: `Voluntary 2h pause (${formatInrPaise(beforePaise)})`
        }, (resp) => {
          if (chrome.runtime.lastError || !resp?.ok) {
            statusEl.textContent = "Could not save pause — try reloading this tab.";
            return;
          }
          const already = resp.meta?.reason === "already_paused";
          statusEl.textContent = already
            ? "This cart already has an active 2-hour pause."
            : "Voluntary 2-hour pause started (tracked separately from savings).";
          freezeBtn.disabled = true;
          freezeBtn.textContent = "Paused 2h";
        });
      });
    });

    const translateBtn = body.querySelector("#rp-translate-btn");
    const translatedBox = body.querySelector("#rp-translated");
    if (translateBtn && translatedBox) {
      translateBtn.addEventListener("click", () => {
        const src = data.summary_text || `${data.merchant} total is ${formatInrPaise(beforePaise)}.`;
        translateBtn.disabled = true;
        translateBtn.querySelector("span").textContent = "Translating…";
        chrome.runtime.sendMessage(
          {
            type: "TRANSLATE_TEXT",
            text: src,
            sourceLanguageCode: "en-IN",
            targetLanguageCode: data.language_code || currentLanguage
          },
          (resp) => {
            translateBtn.disabled = false;
            translateBtn.querySelector("span").textContent = "Translate";
            if (chrome.runtime.lastError) {
              translatedBox.innerHTML = `<div class="rp-translated-meta">Extension reloaded</div><div>Refresh this tab and try again.</div>`;
            } else if (!resp?.ok || !resp.data?.translated_text) {
              translatedBox.innerHTML = `<div class="rp-translated-meta">Translation unavailable</div><div>${escapeHtml(resp?.error || "Could not reach backend.")}</div>`;
            } else {
              const fb = resp.data.fallback_used ? " · fallback model" : "";
              const amtWarn = resp.data.amounts_verified === false
                ? `<div style="margin-top:4px;color:var(--rp-warn);font-size:11px;">Double-check amounts above: some digits changed in translation.</div>`
                : "";
              translatedBox.innerHTML = `<div class="rp-translated-meta">${escapeHtml(resp.data.model || "sarvam-translate")}${fb} · ${escapeHtml(resp.data.target_language_code || "")}</div><div>${escapeHtml(resp.data.translated_text)}</div>${amtWarn}`;
            }
            translatedBox.style.display = "block";
          }
        );
      });
    }

    if (data.audio?.audio_base64) {
      const playBtn = body.querySelector("#rp-play-btn");
      if (playBtn) {
        playBtn.addEventListener("click", () => {
          playBase64Audio(data.audio.audio_base64, data.audio.mime_type);
        });
      }
    }

    body.querySelector("#rp-voice-btn").addEventListener("click", () => {
      chrome.runtime.sendMessage({ type: "OPEN_SIDE_PANEL" });
    });
  }

  function renderError(errMsg) {
    const el = ensureOverlay();
    el.classList.remove("rp-hidden");
    const body = el.querySelector("#rp-body");
    body.innerHTML = `
      <div class="rp-err-title">AI audit unavailable</div>
      <div class="rp-err-msg">${escapeHtml(errMsg)}</div>
      <div class="rp-muted" style="margin-top:8px;">Check your backend URL &amp; Sarvam key in Side Panel Settings. Local bill math still works on the demo page.</div>
      <button type="button" id="rp-retry-btn" class="rp-btn rp-btn-ghost" style="margin-top:10px;width:100%;">Retry Scan</button>
    `;
    body.querySelector("#rp-retry-btn").addEventListener("click", () => {
      lastSignature = "";
      runScan();
    });
  }

  function runScan() {
    const cart = collectCartData();
    if (!cart) return;
    lastCartData = cart;

    const sig = buildScanSignature(cart);
    if (sig === lastSignature) return;
    lastSignature = sig;
    const mySeq = ++scanSeq;

    const el = ensureOverlay();
    el.classList.remove("rp-hidden");
    el.querySelector("#rp-body").innerHTML = `
      <div class="rp-loading">
        <svg class="rp-spin" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true">
          <path d="M21 12a9 9 0 1 1-6.219-8.56" />
        </svg>
        <span>Auditing ${escapeHtml(cart.merchant)} with Sarvam 105B…</span>
      </div>`;

    const payload = {
      source: cart.source,
      merchant: cart.merchant,
      cartId: cart.cartId,
      items: cart.items,
      subtotal: cart.subtotal,
      subtotal_paise: cart.subtotal_paise,
      total: cart.total,
      total_paise: cart.total_paise,
      fees: cart.fees,
      hour_local: cart.hour_local,
      language_code: cart.language_code
    };

    chrome.runtime.sendMessage({ type: "INTERCEPT_CHECKOUT", payload }, (resp) => {
      // Drop out-of-order responses from earlier scans
      if (mySeq !== scanSeq) return;
      if (chrome.runtime.lastError) {
        renderError("Extension reloaded. Refresh this tab to reconnect.");
        return;
      }
      if (!resp || !resp.ok) {
        renderError(resp?.error || "Failed to reach backend.");
        return;
      }
      renderResult(resp.data, cart);
    });
  }

  function scheduleScan() {
    clearTimeout(scanTimer);
    scanTimer = setTimeout(runScan, 550);
  }

  // Watch SPA checkout updates while explicitly ignoring #rukpay-overlay mutations
  const observer = new MutationObserver((mutations) => {
    const relevant = mutations.some((m) => {
      const target = m.target instanceof Element ? m.target : m.target?.parentElement;
      return target && !target.closest("#rukpay-overlay");
    });
    if (relevant && (isSimulatorPage() || CHECKOUT_URL_RE.test(location.pathname))) {
      scheduleScan();
    }
  });
  observer.observe(document.body, { childList: true, subtree: true, attributes: false });

  document.addEventListener("change", (e) => {
    if (e.target && !e.target.closest("#rukpay-overlay") && e.target.matches('input[type="checkbox"]')) {
      scheduleScan();
    }
  });

  window.addEventListener("rukpay:rescan", () => {
    lastSignature = "";
    scheduleScan();
  });

  window.addEventListener("popstate", () => {
    lastSignature = "";
    scheduleScan();
  });

  scheduleScan();
})();
