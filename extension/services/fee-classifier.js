/**
 * RukPay fee classifier (shared across extension & tests, integer paise).
 * Never guesses that a charge is removable without explicit evidence.
 */
(function (root) {
  "use strict";

  const FEE_LINE_RE =
    /^(?:(?:restaurant |food |order |item |high demand |rain & high-demand |rain and high demand |delivery partner |small cart |rider |late[- ]night |cash[- ]on[- ]delivery |cod |pay on delivery |pod |express |priority |secured |protect promise )?(?:fees?|platform fee|marketplace fee|handling (?:fee|charge)|promise fee|surge(?: fee| charge)?|rain fee|packaging(?: (?:fee|charges?))?|small cart (?:fee|surcharge)|delivery (?:fee|charge|tip)|convenience fee|processing fee|gst|tax(?:es)?|cgst|sgst|igst|tip|donat(?:e|ion)|feeding india(?: donation)?|gift wrap(?:ping)?|(?:(?:total|coupon|extra|special|seller|price|bank|instant|item|cart|bag|offer|promo) )?discounts?(?: on mrp)?|(?:total )?savings?|coupon|promo|surcharge|shipping(?: fee)?|other charges?|packing charges?|service fee|protection plan|extended warranty|damage (?:plan|protection)|insurance))$/i;

  const TAX_RE = /\b(gst|cgst|sgst|igst|tax(?:es)?|cess|vat)\b/i;
  const DISCOUNT_RE = /\b(discount|coupon|promo|offer|cashback|savings?)\b/i;
  const OPTIONAL_RE =
    /\b(tip|donat(?:e|ion)|feeding india|gift wrap(?:ping)?|protection plan|extended warranty|damage (?:plan|protection)|insurance|priority (?:next[- ]day )?shipping|add-?on)\b/i;
  const DELIVERY_RE = /\b(delivery|shipping|rain|surge|late[- ]night|small cart)\b/i;
  const PLATFORM_RE = /\b(platform|handling|convenience|processing|service|cod|packaging|packing)\b/i;

  function classifyFee(label, amountPaise, opts = {}) {
    const clean = String(label || "").trim();
    const raw = String(opts.rawText || "");
    const amt = Math.round(Number(amountPaise) || 0);
    const isDiscount =
      opts.category === "discount" ||
      amt < 0 ||
      DISCOUNT_RE.test(clean) ||
      /[−–-]\s*(?:₹|Rs\.?|INR)/i.test(raw);

    let category = opts.category || "required_charge";
    let bucket = "mandatory";

    if (isDiscount) {
      category = "discount";
      bucket = "discount";
    } else if (TAX_RE.test(clean)) {
      category = "tax";
      bucket = "tax";
    } else if (OPTIONAL_RE.test(clean)) {
      category = "optional_addon";
      bucket = opts.selectionState === "user_selected" ? "user_extra" : "optional";
    } else if (opts.category === "unclassified_difference") {
      category = "unclassified_difference";
      bucket = "unclassified";
    } else {
      category = "required_charge";
      bucket = "mandatory";
    }

    let insightType = "other";
    if (category === "discount") insightType = "discount";
    else if (category === "tax") insightType = "tax";
    else if (category === "optional_addon") insightType = "optional";
    else if (DELIVERY_RE.test(clean)) insightType = "delivery";
    else if (PLATFORM_RE.test(clean)) insightType = "platform";

    return {
      category,
      bucket,
      insightType,
      signedPaise: isDiscount ? -Math.abs(amt) : amt,
      removable: Boolean(opts.removable === true && category === "optional_addon"),
      selectionState: opts.selectionState || (category === "optional_addon" ? "unknown" : "required"),
    };
  }

  function summarizeBreakdown(bill) {
    const fees = Array.isArray(bill?.fees) ? bill.fees : [];
    let mandatoryPaise = 0;
    let taxesPaise = 0;
    let optionalPaise = 0;
    let userExtraPaise = 0;
    let discountsPaise = 0;
    let platformPaise = 0;
    let deliveryPaise = 0;
    let confirmedRemovablePaise = 0;

    for (const f of fees) {
      const c = classifyFee(f.label, f.amount_paise, {
        category: f.category,
        selectionState: f.selection_state,
        removable: f.removable,
      });
      if (c.category === "discount") {
        discountsPaise += Math.abs(c.signedPaise);
      } else if (c.category === "tax") {
        taxesPaise += Math.max(0, c.signedPaise);
      } else if (c.category === "optional_addon") {
        const val = Math.max(0, c.signedPaise);
        optionalPaise += val;
        if (c.selectionState === "user_selected") userExtraPaise += val;
        if (f.removable === true || f.selection_state === "default_selected") {
          confirmedRemovablePaise += val;
        }
      } else if (c.category === "required_charge") {
        mandatoryPaise += Math.max(0, c.signedPaise);
      }
      if (c.insightType === "platform") platformPaise += Math.max(0, c.signedPaise);
      if (c.insightType === "delivery") deliveryPaise += Math.max(0, c.signedPaise);
    }

    const subtotalPaise = bill?.subtotal ?? bill?.computed ?? null;
    const totalPaise = Math.max(0, Math.round(Number(bill?.total) || 0));
    const sumFeesPaise = fees.reduce((n, f) => n + Math.round(Number(f.amount_paise) || 0), 0);
    const unclassifiedPaise =
      subtotalPaise == null ? null : totalPaise - subtotalPaise - sumFeesPaise;
    const revisedPaise = Math.max(0, totalPaise - confirmedRemovablePaise);

    return {
      subtotalPaise,
      mandatoryPaise,
      taxesPaise,
      optionalPaise,
      userExtraPaise,
      discountsPaise,
      platformPaise,
      deliveryPaise,
      confirmedRemovablePaise,
      unclassifiedPaise,
      totalPaise,
      revisedPaise,
    };
  }

  const api = {
    FEE_LINE_RE,
    TAX_RE,
    DISCOUNT_RE,
    OPTIONAL_RE,
    DELIVERY_RE,
    PLATFORM_RE,
    classifyFee,
    summarizeBreakdown,
  };

  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.RukPayFeeClassifier = api;
})(typeof globalThis !== "undefined" ? globalThis : self);
