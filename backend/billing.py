"""
RukPay deterministic billing engine (integer paise internally).

Single source of truth for:
  - Converting rupee inputs cleanly to integer paise
  - Classifying line items: required_charge, optional_addon, tax, discount, unclassified_difference
  - Tracking source, selection_state, and removability without guessing
  - Computing before/after totals and Budget Pause deltas
  - Formatting trusted money-bearing copy and validating LLM claims
"""

from __future__ import annotations

import re
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP
from typing import Any, Dict, List, Literal, Optional, Sequence, Tuple

ChargeCategory = Literal[
    "required_charge",
    "optional_addon",
    "tax",
    "discount",
    "unclassified_difference",
]

SelectionState = Literal[
    "required",
    "default_selected",
    "user_selected",
    "unselected",
    "unknown",
]

ItemSource = Literal["simulator", "merchant_dom", "api_client", "computed_diff"]

VALID_CATEGORIES = {
    "required_charge",
    "optional_addon",
    "tax",
    "discount",
    "unclassified_difference",
}
VALID_SELECTION_STATES = {
    "required",
    "default_selected",
    "user_selected",
    "unselected",
    "unknown",
}
VALID_SOURCES = {"simulator", "merchant_dom", "api_client", "computed_diff"}

_TAX_RE = re.compile(r"\b(gst|tax|cgst|sgst|igst|vat|cess)\b", re.IGNORECASE)
_DISCOUNT_RE = re.compile(r"\b(discount|coupon|promo|offer|cashback|savings?)\b", re.IGNORECASE)
_OPTIONAL_LABEL_RE = re.compile(
    r"\b(tip|donat(?:e|ion)|feeding\s+india|warranty|protection\s+plan|damage\s+(?:plan|protection)|"
    r"insurance|priority\s+.*shipping|gift\s+wrap|cover|add-?on)\b",
    re.IGNORECASE,
)


def to_paise(amount_rupees: Any) -> int:
    """Convert a rupee number/string to rounded integer paise. Raises ValueError on bad input."""
    if amount_rupees is None or amount_rupees == "":
        return 0
    try:
        dec = Decimal(str(amount_rupees))
    except (InvalidOperation, ValueError, TypeError) as exc:
        raise ValueError(f"Invalid currency amount: {amount_rupees!r}") from exc
    if not dec.is_finite():
        raise ValueError(f"Non-finite currency amount: {amount_rupees!r}")
    return int((dec * Decimal("100")).quantize(Decimal("1"), rounding=ROUND_HALF_UP))


def paise_to_rupees(paise: int) -> float:
    """Convert integer paise to rupee float rounded to 2 decimal places."""
    return float((Decimal(int(paise)) / Decimal("100")).quantize(Decimal("0.01")))


def format_inr(paise: int, *, include_symbol: bool = True) -> str:
    """Format integer paise as Indian-style rupee text (omits .00 for whole rupees)."""
    sign = "-" if paise < 0 else ""
    abs_p = abs(int(paise))
    rupees, rem = divmod(abs_p, 100)
    # Indian grouping: last 3 digits, then pairs of 2
    s = str(rupees)
    if len(s) > 3:
        head, tail = s[:-3], s[-3:]
        parts = []
        while len(head) > 2:
            parts.insert(0, head[-2:])
            head = head[:-2]
        if head:
            parts.insert(0, head)
        grouped = ",".join(parts) + "," + tail
    else:
        grouped = s
    prefix = f"{sign}₹" if include_symbol else f"{sign}Rs "
    if rem == 0:
        return f"{prefix}{grouped}"
    return f"{prefix}{grouped}.{rem:02d}"


def _infer_category(label: str, raw_category: Optional[str], amount_paise: int, removable_hint: Optional[bool]) -> ChargeCategory:
    if raw_category and raw_category in VALID_CATEGORIES:
        return raw_category  # type: ignore[return-value]
    if amount_paise < 0 or _DISCOUNT_RE.search(label):
        return "discount"
    if _TAX_RE.search(label):
        return "tax"
    if removable_hint is True:
        return "optional_addon"
    return "required_charge"


def _infer_selection_state(
    category: ChargeCategory,
    raw_state: Optional[str],
    selected_flag: Optional[bool],
    removable: bool,
) -> SelectionState:
    if raw_state and raw_state in VALID_SELECTION_STATES:
        return raw_state  # type: ignore[return-value]
    if category == "optional_addon":
        if selected_flag is False:
            return "unselected"
        if selected_flag is True:
            # Never assume default unless explicitly flagged
            return "unknown"
        return "unknown"
    if removable:
        return "unselected" if selected_flag is False else "unknown"
    return "required"


def _is_active_charge(selection_state: SelectionState, selected_flag: Optional[bool]) -> bool:
    if selection_state == "unselected":
        return False
    if selected_flag is False:
        return False
    return True


def compute_checkout_breakdown(
    *,
    merchant: str,
    items: Sequence[Dict[str, Any]],
    fees: Sequence[Dict[str, Any]],
    stated_subtotal_rupees: Optional[float] = None,
    stated_total_rupees: Optional[float] = None,
    stated_subtotal_paise: Optional[int] = None,
    stated_total_paise: Optional[int] = None,
    discounts_rupees: Optional[float] = None,
    discounts_paise: Optional[int] = None,
    default_source: ItemSource = "api_client",
    budget_limit_rupees: Optional[float] = None,
    budget_limit_paise: Optional[int] = None,
) -> Dict[str, Any]:
    """
    Build a complete, deterministic paise breakdown.
    Never guesses that a charge is removable: removability requires explicit
    `removable=True` or `category='optional_addon'` from a verified source.
    """
    src: ItemSource = default_source if default_source in VALID_SOURCES else "api_client"

    normalized_items: List[Dict[str, Any]] = []
    computed_items_paise = 0
    for idx, it in enumerate(items):
        name = str(it.get("name") or f"Item {idx + 1}").strip()[:120]
        qty = max(0, int(it.get("qty", 1) or 0))
        if it.get("price_paise") is not None:
            unit_paise = int(it["price_paise"])
        else:
            unit_paise = to_paise(it.get("price", 0))
        line_paise = max(0, unit_paise) * qty
        computed_items_paise += line_paise

        mrp_paise: Optional[int] = None
        if it.get("mrp_paise") is not None:
            mrp_paise = int(it["mrp_paise"])
        elif it.get("mrp") is not None and float(it.get("mrp") or 0) > 0:
            mrp_paise = to_paise(it["mrp"])

        normalized_items.append(
            {
                "id": str(it.get("id") or f"item-{idx + 1}"),
                "name": name,
                "qty": qty,
                "unit_price_paise": max(0, unit_paise),
                "line_total_paise": line_paise,
                "mrp_paise": mrp_paise,
                "source": str(it.get("source") if it.get("source") in VALID_SOURCES else src),
            }
        )

    items_subtotal_paise = computed_items_paise
    if items_subtotal_paise == 0:
        if stated_subtotal_paise is not None:
            items_subtotal_paise = max(0, int(stated_subtotal_paise))
        elif stated_subtotal_rupees is not None and stated_subtotal_rupees > 0:
            items_subtotal_paise = max(0, to_paise(stated_subtotal_rupees))

    rows: List[Dict[str, Any]] = []
    required_charges_paise = 0
    optional_default_selected_paise = 0
    optional_user_selected_paise = 0
    optional_unknown_selected_paise = 0
    optional_unselected_paise = 0
    taxes_paise = 0
    row_discounts_paise = 0
    ambiguous_rows: List[str] = []

    for idx, f in enumerate(fees):
        label = str(f.get("label") or f"Charge {idx + 1}").strip()[:120]
        if f.get("amount_paise") is not None:
            amount_paise = int(f["amount_paise"])
        else:
            amount_paise = to_paise(f.get("amount", 0))

        row_source = f.get("source") if f.get("source") in VALID_SOURCES else src
        raw_removable = f.get("removable")
        raw_selected = f.get("selected")
        category = _infer_category(label, f.get("category"), amount_paise, raw_removable)

        # Normalize discount amounts as negative internally for net math, track magnitude separately
        if category == "discount" and amount_paise > 0:
            signed_amount_paise = -amount_paise
        else:
            signed_amount_paise = amount_paise

        # Only mark removable when explicitly known as optional_addon (never guess!)
        explicit_removable = bool(raw_removable is True or category == "optional_addon")
        if raw_removable is False:
            explicit_removable = False

        # Flag ambiguous rows where label hints at optional but caller didn't confirm removability
        is_ambiguous = bool(
            category == "required_charge"
            and raw_removable is None
            and f.get("category") is None
            and _OPTIONAL_LABEL_RE.search(label)
        )
        if is_ambiguous:
            ambiguous_rows.append(label)

        selection_state = _infer_selection_state(
            category,
            f.get("selection_state"),
            raw_selected if isinstance(raw_selected, bool) else None,
            explicit_removable,
        )
        active = _is_active_charge(selection_state, raw_selected if isinstance(raw_selected, bool) else None)

        # Safe default-strip rule: only auto-suggest removing `default_selected` optional add-ons
        auto_removable = bool(
            explicit_removable
            and active
            and selection_state == "default_selected"
            and not is_ambiguous
            and signed_amount_paise > 0
        )

        # Accumulate classified buckets
        if category == "discount":
            if active:
                row_discounts_paise += abs(signed_amount_paise)
        elif category == "tax":
            if active and signed_amount_paise > 0:
                taxes_paise += signed_amount_paise
        elif category == "optional_addon":
            if not active:
                optional_unselected_paise += max(0, signed_amount_paise)
            elif selection_state == "default_selected":
                optional_default_selected_paise += max(0, signed_amount_paise)
            elif selection_state == "user_selected":
                optional_user_selected_paise += max(0, signed_amount_paise)
            else:
                optional_unknown_selected_paise += max(0, signed_amount_paise)
        elif category == "unclassified_difference":
            # Handled below if passed explicitly; keep in rows
            if active and signed_amount_paise > 0:
                pass
        else:  # required_charge
            if active and signed_amount_paise > 0:
                required_charges_paise += signed_amount_paise

        rows.append(
            {
                "id": str(f.get("id") or f"fee-{idx + 1}"),
                "label": label,
                "amount_paise": signed_amount_paise,
                "amount_rupees": paise_to_rupees(signed_amount_paise),
                "category": category,
                "source": str(row_source),
                "selection_state": selection_state,
                "active": active,
                "removable": explicit_removable and active and not is_ambiguous and signed_amount_paise > 0,
                "auto_suggest_remove": auto_removable,
                "ambiguous": is_ambiguous,
            }
        )

    # Extra cart-level discount (if supplied outside fee rows)
    extra_discount_paise = 0
    if discounts_paise is not None:
        extra_discount_paise = max(0, int(discounts_paise))
    elif discounts_rupees is not None and discounts_rupees > 0:
        extra_discount_paise = max(0, to_paise(discounts_rupees))
    total_discounts_paise = row_discounts_paise + extra_discount_paise

    # Sum explicit unclassified rows if caller supplied them
    explicit_unclassified_paise = sum(
        r["amount_paise"]
        for r in rows
        if r["category"] == "unclassified_difference" and r["active"]
    )

    optional_selected_paise = (
        optional_default_selected_paise
        + optional_user_selected_paise
        + optional_unknown_selected_paise
    )
    computed_total_paise = (
        items_subtotal_paise
        + required_charges_paise
        + optional_selected_paise
        + taxes_paise
        + explicit_unclassified_paise
        - total_discounts_paise
    )

    stated_total_p: Optional[int] = None
    if stated_total_paise is not None:
        stated_total_p = int(stated_total_paise)
    elif stated_total_rupees is not None and stated_total_rupees > 0:
        stated_total_p = to_paise(stated_total_rupees)

    unclassified_diff_paise = explicit_unclassified_paise
    total_before_paise = computed_total_paise
    total_missing = stated_total_p is None

    if stated_total_p is not None and stated_total_p >= 0:
        diff = stated_total_p - computed_total_paise
        if diff != 0:
            unclassified_diff_paise += diff
            total_before_paise = stated_total_p
            rows.append(
                {
                    "id": "computed-diff",
                    "label": (
                        "Unclassified charge difference"
                        if diff > 0
                        else "Unclassified discount/rounding difference"
                    ),
                    "amount_paise": diff,
                    "amount_rupees": paise_to_rupees(diff),
                    "category": "unclassified_difference",
                    "source": "computed_diff",
                    "selection_state": "unknown",
                    "active": True,
                    "removable": False,
                    "auto_suggest_remove": False,
                    "ambiguous": True,
                }
            )
    else:
        total_before_paise = max(0, computed_total_paise)

    # Default-selected optional add-ons are safe to suggest removing.
    # Deliberately user-selected add-ons are NOT auto-removed!
    removable_default_paise = optional_default_selected_paise
    total_after_paise = max(0, total_before_paise - removable_default_paise)

    # Remaining non-item charges after removing default-selected optional add-ons
    remaining_charges_paise = (
        required_charges_paise
        + taxes_paise
        + optional_user_selected_paise
        + optional_unknown_selected_paise
        + max(0, unclassified_diff_paise)
    )

    # Verified extra charges (non-item positive charges before removal)
    total_extra_before_paise = (
        required_charges_paise
        + optional_selected_paise
        + taxes_paise
        + max(0, unclassified_diff_paise)
    )

    budget_result: Optional[Dict[str, Any]] = None
    limit_p: Optional[int] = None
    if budget_limit_paise is not None and budget_limit_paise >= 0:
        limit_p = int(budget_limit_paise)
    elif budget_limit_rupees is not None and budget_limit_rupees >= 0:
        limit_p = to_paise(budget_limit_rupees)

    if limit_p is not None:
        delta_before = limit_p - total_before_paise  # + means under, - means over
        delta_after = limit_p - total_after_paise
        budget_result = {
            "limit_paise": limit_p,
            "limit_rupees": paise_to_rupees(limit_p),
            "before_delta_paise": delta_before,
            "after_delta_paise": delta_after,
            "under_before": delta_before >= 0,
            "under_after": delta_after >= 0,
            "removal_brings_under": (delta_before < 0 and delta_after >= 0),
        }

    # Build factual, evidence-only pattern tags (never accuse normal charges or unverified MRPs!)
    factual_signals: List[str] = []
    for r in rows:
        if r["category"] == "optional_addon" and r["active"]:
            if r["selection_state"] == "default_selected":
                factual_signals.append(f"Pre-selected optional add-on: {r['label']} (+{format_inr(r['amount_paise'])})")
            elif r["selection_state"] == "user_selected":
                factual_signals.append(f"User-selected optional add-on: {r['label']} (+{format_inr(r['amount_paise'])})")
            else:
                factual_signals.append(f"Optional add-on (origin unknown): {r['label']} (+{format_inr(r['amount_paise'])})")
        elif r["category"] == "unclassified_difference" and r["amount_paise"] > 0:
            factual_signals.append(f"Unclassified difference: +{format_inr(r['amount_paise'])}")

    return {
        "currency": "INR",
        "units": "paise",
        "merchant": str(merchant or "Checkout").strip()[:60],
        "items": normalized_items,
        "rows": rows,
        "items_subtotal_paise": items_subtotal_paise,
        "required_charges_paise": required_charges_paise,
        "taxes_paise": taxes_paise,
        "discounts_paise": total_discounts_paise,
        "optional_selected_paise": optional_selected_paise,
        "optional_default_selected_paise": optional_default_selected_paise,
        "optional_user_selected_paise": optional_user_selected_paise,
        "optional_unknown_selected_paise": optional_unknown_selected_paise,
        "optional_unselected_paise": optional_unselected_paise,
        "unclassified_diff_paise": unclassified_diff_paise,
        "total_extra_before_paise": total_extra_before_paise,
        "removable_paise": removable_default_paise,
        "remaining_charges_paise": remaining_charges_paise,
        "total_before_paise": total_before_paise,
        "total_after_paise": total_after_paise,
        "total_missing": total_missing,
        "ambiguous_rows": ambiguous_rows,
        "factual_signals": factual_signals,
        "budget": budget_result,
        # Rupee convenience mirrors (explicitly named)
        "items_subtotal_rupees": paise_to_rupees(items_subtotal_paise),
        "total_before_rupees": paise_to_rupees(total_before_paise),
        "removable_rupees": paise_to_rupees(removable_default_paise),
        "remaining_charges_rupees": paise_to_rupees(remaining_charges_paise),
        "total_after_rupees": paise_to_rupees(total_after_paise),
        "unclassified_diff_rupees": paise_to_rupees(unclassified_diff_paise),
    }


def build_trusted_summary_text(breakdown: Dict[str, Any]) -> str:
    """
    Generate trusted, exact rupee summary copy strictly from code-computed paise.
    Used for translation input and voice fallback copy.
    """
    merchant = breakdown["merchant"]
    before = format_inr(breakdown["total_before_paise"], include_symbol=False)
    items_sub = format_inr(breakdown["items_subtotal_paise"], include_symbol=False)
    removable = breakdown["removable_paise"]
    remaining = breakdown["remaining_charges_paise"]
    after = format_inr(breakdown["total_after_paise"], include_symbol=False)
    parts = [
        f"{merchant} checkout total is {before} (items {items_sub}).",
    ]
    if removable > 0:
        parts.append(
            f"Pre-selected optional add-ons: {format_inr(removable, include_symbol=False)}. "
            f"Remaining charges: {format_inr(remaining, include_symbol=False)}. "
            f"Total after removing pre-selected add-ons: {after}."
        )
    elif remaining > 0:
        parts.append(
            f"No pre-selected optional add-ons detected. Other charges total {format_inr(remaining, include_symbol=False)}."
        )
    else:
        parts.append("No extra charges detected beyond items.")

    if breakdown.get("discounts_paise", 0) > 0:
        parts.append(f"Discounts applied: -{format_inr(breakdown['discounts_paise'], include_symbol=False)}.")

    # Itemize active rows accurately preserving optional vs mandatory phrasing
    for r in breakdown["rows"]:
        if not r["active"] or r["amount_paise"] == 0:
            continue
        amt = format_inr(r["amount_paise"], include_symbol=False)
        if r["category"] == "optional_addon":
            origin = "pre-selected optional" if r["selection_state"] == "default_selected" else "optional"
            parts.append(f"{r['label']} ({origin}): {amt}.")
        elif r["category"] == "tax":
            parts.append(f"{r['label']} (tax): {amt}.")
        elif r["category"] == "discount":
            parts.append(f"{r['label']} (discount): {amt}.")
        elif r["category"] == "unclassified_difference":
            parts.append(f"{r['label']}: {amt}.")
        else:
            parts.append(f"{r['label']} (mandatory charge): {amt}.")

    return " ".join(parts)


_NUM_TOKEN_RE = re.compile(r"(?:₹|Rs\.?|INR)?\s*(\d[\d,]*(?:\.\d{1,2})?)", re.IGNORECASE)


def extract_number_tokens(text: str) -> List[str]:
    """Extract normalized numeric strings (without commas or trailing .00) from text."""
    out: List[str] = []
    for m in _NUM_TOKEN_RE.finditer(text or ""):
        raw = m.group(1).replace(",", "")
        try:
            d = Decimal(raw)
        except InvalidOperation:
            continue
        if d == int(d):
            out.append(str(int(d)))
        else:
            out.append(format(d.normalize(), "f"))
    return out


def verify_amounts_preserved(source_text: str, translated_text: str) -> Tuple[bool, List[str]]:
    """
    Check whether every money/number token in the English source appears in the
    translated output (ignoring currency symbol wording). Returns (ok, missing_tokens).
    """
    source = extract_number_tokens(source_text)
    target = extract_number_tokens(translated_text)
    # Summaries may elide repeated amounts and zero rows. The translation
    # endpoint additionally requires exact order, multiplicity and zeroes.
    different = sorted((set(source) - {"0"}) - set(target) | (set(target) - set(source)))
    return not different, different


def build_trusted_voice_script(breakdown: Dict[str, Any], hour_local: int = 12) -> str:
    """Trusted English voice script strictly derived from code-computed paise."""
    merchant = breakdown["merchant"]
    before = format_inr(breakdown["total_before_paise"], include_symbol=False)
    rem_opt = breakdown["removable_paise"]
    after = format_inr(breakdown["total_after_paise"], include_symbol=False)
    remaining = format_inr(breakdown["remaining_charges_paise"], include_symbol=False)
    if rem_opt > 0:
        return (
            f"Your {merchant} total is {before}. "
            f"Removing {format_inr(rem_opt, include_symbol=False)} in pre-selected optional add-ons brings it to {after}, "
            f"with {remaining} in remaining charges."
        )
    if hour_local >= 22 or hour_local <= 3:
        return (
            f"Your late-night {merchant} total is {before}. "
            f"No pre-selected optional add-ons were flagged; consider a voluntary two-hour pause before paying."
        )
    return (
        f"Your {merchant} total is {before}, with {remaining} in non-item charges. "
        f"No pre-selected optional add-ons were flagged."
    )


_RECEIPT_PRICE_RE = re.compile(r"([−–-])?\s*(?:₹|Rs\.?|INR)?\s*(\d{1,3}(?:,\d{2,3})*(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)\s*$")
_RECEIPT_CURRENCY_RE = re.compile(r"(?:₹|Rs\.?|INR)\s*\d", re.IGNORECASE)
_RECEIPT_TOTAL_RE = re.compile(
    r"\b(grand\s+total|total\s+payable|amount\s+payable|net\s+payable|order\s+total|to\s+pay|you\s+pay|"
    r"total\s+amount|final\s+total|bill\s+total|total)\b",
    re.IGNORECASE,
)
_RECEIPT_SUBTOTAL_RE = re.compile(
    r"\b(items?\s+sub\s*-?\s*total|items?\s+total|sub\s*-?\s*total|bag\s+total|cart\s+total|"
    r"selling\s+price|seller\s+price|product\s+price|merchandise\s+total|order\s+sub\s*-?\s*total|"
    r"price\s*\(\d+\s*items?\)|total\s+mrp)\b",
    re.IGNORECASE,
)
_RECEIPT_FEE_RE = re.compile(
    r"\b(platform\s+fee|protect\s+promise\s+fee|promise\s+fee|secured\s+packaging(?:\s+fee)?|"
    r"handling\s+(?:fee|charge)|delivery\s+(?:fee|charge|tip|partner\s+fee)|packaging(?:\s+(?:fee|charges?))?|"
    r"packing(?:\s+(?:fee|charges?))?|restaurant\s+charges?|other\s+charges?|extra\s+charges?|"
    r"surge(?:\s+fee|\s+charge)?|rain\s+fee|high\s+demand|late[- ]night|"
    r"convenience\s+fee|processing\s+fee|service\s+(?:charge|fee)|small\s+cart(?:\s+fee|\s+surcharge)?|"
    r"shipping(?:\s+fee)?|gst|cgst|sgst|igst|tax(?:es)?|cess|vat|tip|donat(?:e|ion)|feeding\s+india|"
    r"gift\s+wrap(?:ping)?|warranty|protection\s+plan|insurance|"
    r"(?:(?:total|coupon|extra|special|bank|instant|item|cart|bag|offer|promo)\s+)?discount(?:\s+on\s+mrp)?|"
    r"coupon|promo|cashback|round\s*off|rounding|surcharge|cod\s+fee|fees?)\b",
    re.IGNORECASE,
)
_RECEIPT_NON_ITEM_RE = re.compile(
    r"\b(gstin|phone|tel|mob|invoice\s*(?:no|#)|order\s*(?:id|#)|date|time|pin(?:\s*code)?|fssai|"
    r"flat\s*(?:no|#)?|sector|street|road|colony|society|deliver(?:y|ed)?\s+(?:to|by)|"
    r"you\s+sav(?:e|ed)|save[d]?\s+(?:₹|rs|inr|\d)|%\s*off|know\s+more|incl\.?\s*of|free\s+delivery|"
    r"size\s*:|qty\s*:|rating|reviews?|return\s+available|apply\s+coupon|offers?)\b",
    re.IGNORECASE,
)


_RECEIPT_STANDALONE_PRICE_RE = re.compile(
    r"^[−–-]?\s*(?:₹|Rs\.?|INR)?\s*(\d{1,3}(?:,\d{2,3})*(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)\s*$"
)
_MERCHANT_SKIP_RE = re.compile(
    r"\b(invoice|receipt|tax|bill|date|gstin|order|page|incl|all taxes|to pay|you pay|add tip|"
    r"delivery tip|item total|items total|sub\s*-?\s*total|bag total|grand total|total amount|"
    r"selling price|seller price|price details|total mrp|discount|fees?|"
    r"delivery fee|handling|platform fee|other charges?|charges?|deliver to|save for later)\b",
    re.IGNORECASE,
)


def _clean_ocr_line(ln: str) -> str:
    clean = re.sub(r"^\|\s*|\s*\|$", "", ln.strip())
    # Drop struck-out Markdown prices (e.g. ~~₹999~~) so real selling price parses cleanly
    clean = re.sub(r"~~[^~]+~~", " ", clean)
    clean = re.sub(r"^#+\s*", "", clean)
    clean = re.sub(r"\*{1,2}([^*]+)\*{1,2}", r"\1", clean)
    clean = re.sub(r"\s*\|+\s*", " · ", clean)
    clean = re.sub(r"\bknow\s+more\b", " ", clean, flags=re.I)
    clean = re.sub(r"\s{2,}", " ", clean).strip(" ·\t")
    return clean


def parse_bill_text_to_draft(raw_text: str) -> Dict[str, Any]:
    """
    Deterministically parse OCR / Document AI Markdown, HTML-table text, or plain text
    into a draft bill structure with integer paise arithmetic validation and uncertainty flags.
    Handles single-line ("Item Total ₹2185") and split-line ("Item Total\n₹2185") OCR layouts,
    plus MRP + Discount on MRP pairing (Myntra/Flipkart) without double-counting.
    """
    items: List[Dict[str, Any]] = []
    fees: List[Dict[str, Any]] = []
    detected_totals: List[int] = []
    detected_subtotals: List[int] = []
    detected_mrp_subtotals: List[int] = []
    has_mrp_discount = False
    merchant = "Scanned Bill"
    uncertainty: List[str] = []

    raw_lines = [
        _clean_ocr_line(ln)
        for ln in (raw_text or "").splitlines()
        if ln.strip() and not re.match(r"^[\|\s:\-]+$", ln.strip())
    ]
    raw_lines = [ln for ln in raw_lines if ln]

    # Check if receipt uses explicit currency symbols so bare numbers (pincodes, flat nos, ratings) aren't parsed as prices
    has_currency_symbols = sum(1 for ln in raw_lines if _RECEIPT_CURRENCY_RE.search(ln)) >= 1

    # Merge vertical two-line OCR rows: "Item Total" + "₹2185" -> "Item Total ₹2185"
    lines: List[str] = []
    i = 0
    while i < len(raw_lines):
        curr = raw_lines[i]
        nxt = raw_lines[i + 1] if i + 1 < len(raw_lines) else ""
        if (
            not _RECEIPT_PRICE_RE.search(curr)
            and nxt
            and _RECEIPT_STANDALONE_PRICE_RE.match(nxt)
            and not re.search(r"\b(add tip|incl|fairly goes|deliver to|flat\s*no)\b", curr, re.I)
            and (not has_currency_symbols or _RECEIPT_CURRENCY_RE.search(nxt) or _RECEIPT_SUBTOTAL_RE.search(curr) or _RECEIPT_TOTAL_RE.search(curr) or _RECEIPT_FEE_RE.search(curr))
        ):
            lines.append(f"{curr}  {nxt}")
            i += 2
            continue
        lines.append(curr)
        i += 1

    merchant_set = False
    for ln in lines:
        clean = re.sub(r"\s{2,}", " ", ln).strip()
        if not clean:
            continue

        # Treat "FREE" delivery/fee lines as ₹0 fee without crashing item parsing
        m = _RECEIPT_PRICE_RE.search(clean)
        if not m:
            if (
                not merchant_set
                and 2 <= len(clean) <= 48
                and "\ufffd" not in clean
                and sum(1 for ch in clean if ch.isalpha()) >= 2
                and not _MERCHANT_SKIP_RE.search(clean)
                and not _RECEIPT_NON_ITEM_RE.search(clean)
            ):
                merchant = clean
                merchant_set = True
            continue

        matched_text = m.group(0)
        line_has_currency = bool(_RECEIPT_CURRENCY_RE.search(matched_text))
        neg_sign = bool(m.group(1))
        num_raw = m.group(2).replace(",", "")
        try:
            amt_paise = to_paise(num_raw)
        except ValueError:
            continue
        if amt_paise < 0 or amt_paise > 500_000_000:
            continue

        label = clean[: m.start()].strip(" :-–—|•·\t")
        if not label or len(label) > 100:
            continue
        # Skip obvious metadata lines (phone, order id, gstin, date, address, ratings, save banners)
        if _RECEIPT_NON_ITEM_RE.search(label):
            continue
        # Skip bare non-currency numbers (e.g. "Flat 202", "Pin 412308", "4.3 (470)") when receipt has ₹ symbols
        if (
            has_currency_symbols
            and not line_has_currency
            and not _RECEIPT_SUBTOTAL_RE.search(label)
            and not _RECEIPT_TOTAL_RE.search(label)
            and not _RECEIPT_FEE_RE.search(label)
        ):
            continue
        # Reject huge bare integers that look like pincodes/order numbers without currency symbols
        if not line_has_currency and amt_paise >= 10_000_000:
            continue

        if _RECEIPT_SUBTOTAL_RE.search(label) and not re.search(r"\bqty\b", label, re.I):
            if re.search(r"\bmrp\b", label, re.I):
                detected_mrp_subtotals.append(amt_paise)
            else:
                detected_subtotals.append(amt_paise)
            continue
        if _RECEIPT_TOTAL_RE.search(label) and not re.search(r"\b(sub\s*-?\s*total|item\s+total|tax|gst|qty|quantity|mrp)\b", label, re.I):
            detected_totals.append(amt_paise)
            continue

        if _RECEIPT_FEE_RE.search(label) or neg_sign:
            if re.search(r"\bdiscount\s+on\s+mrp\b", label, re.I):
                has_mrp_discount = True
            is_discount = neg_sign or bool(_DISCOUNT_RE.search(label))
            if is_discount:
                category: ChargeCategory = "discount"
                signed = -abs(amt_paise)
            elif _TAX_RE.search(label):
                category = "tax"
                signed = amt_paise
            elif _OPTIONAL_LABEL_RE.search(label):
                category = "optional_addon"
                signed = amt_paise
            else:
                category = "required_charge"
                signed = amt_paise
            fees.append({
                "label": label,
                "amount_paise": signed,
                "amount": paise_to_rupees(signed),
                "category": category,
                "selection_state": "unknown" if category == "optional_addon" else "required",
                "selected": True,
                "removable": category == "optional_addon",
                "source": "api_client",
            })
        else:
            # Try extracting leading or trailing quantity like "2 x Item" or "Item x 2"
            qty = 1
            item_name = label
            qm = re.match(r"^(\d{1,2})\s*[x×]\s*(.+)$", label, re.I)
            if qm:
                qty = max(1, int(qm.group(1)))
                item_name = qm.group(2).strip()
            else:
                qm2 = re.match(r"^(.+?)\s*[x×]\s*(\d{1,2})$", label, re.I)
                if qm2:
                    item_name = qm2.group(1).strip()
                    qty = max(1, int(qm2.group(2)))
            unit_paise = amt_paise // qty if qty > 1 and amt_paise % qty == 0 else amt_paise
            items.append({
                "name": item_name[:120],
                "qty": qty if amt_paise % qty == 0 else 1,
                "price_paise": unit_paise if amt_paise % qty == 0 else amt_paise,
                "price": paise_to_rupees(unit_paise if amt_paise % qty == 0 else amt_paise),
                "source": "api_client",
            })

    # Avoid double-counting Discount on MRP when Selling Price / Item Total already reflects net price;
    # when only Total MRP + Discount on MRP exist (e.g. Myntra), pair them cleanly!
    use_mrp_basis = not detected_subtotals and bool(detected_mrp_subtotals) and has_mrp_discount
    if not use_mrp_basis:
        fees = [f for f in fees if not re.search(r"\bdiscount\s+on\s+mrp\b", f["label"], re.I)]

    stated_subtotal_paise = (
        detected_subtotals[-1]
        if detected_subtotals
        else (detected_mrp_subtotals[-1] if use_mrp_basis else None)
    )
    stated_total_paise = detected_totals[-1] if detected_totals else None

    # When an explicit stated subtotal exists and extracted "items" don't sum to it (noisy receipt),
    # trust stated_subtotal_paise for exact reconciliation instead of letting stray OCR lines pollute subtotal.
    if stated_subtotal_paise is not None and items:
        items_sum = sum(int(it["price_paise"]) * int(it["qty"]) for it in items)
        if items_sum != stated_subtotal_paise:
            items = []

    if not items and not fees and not detected_totals:
        uncertainty.append("No recognizable rupee amounts were extracted. Enter items manually or try a clearer image.")
    if len(set(detected_totals)) > 1:
        uncertainty.append("Multiple total-like lines were detected. Verify the final payable total before continuing.")
    if not detected_totals:
        uncertainty.append("Final payable total was not clearly labeled. Confirm the total below.")
    if not items and stated_subtotal_paise is None:
        uncertainty.append("Line items could not be separated cleanly. Add or review them below.")

    breakdown = compute_checkout_breakdown(
        merchant=merchant,
        items=items,
        fees=fees,
        stated_subtotal_paise=stated_subtotal_paise,
        stated_total_paise=stated_total_paise,
        default_source="api_client",
    )
    if breakdown["unclassified_diff_paise"] != 0:
        uncertainty.append(
            f"Extracted lines differ from stated total by {format_inr(breakdown['unclassified_diff_paise'])}. Please review and edit."
        )

    return {
        "merchant": merchant,
        "items": items,
        "fees": fees,
        "stated_subtotal_paise": stated_subtotal_paise,
        "stated_total_paise": stated_total_paise,
        "arithmetic_ok": breakdown["unclassified_diff_paise"] == 0 and bool(items or fees or stated_subtotal_paise is not None),
        "uncertainty": uncertainty,
        "breakdown": breakdown,
    }
