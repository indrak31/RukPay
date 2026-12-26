"""Unit tests for RukPay deterministic paise billing engine & LLM output validators."""

from __future__ import annotations

import sys
import unittest
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parent.parent / "backend"
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from billing import (
    build_trusted_summary_text,
    compute_checkout_breakdown,
    format_inr,
    parse_bill_text_to_draft,
    to_paise,
    verify_amounts_preserved,
)
from sarvam_client import (
    SarvamInvalidOutputError,
    is_valid_wav,
    validate_audit_output,
    validate_rebuttal_output,
)


class TestBillingFixtures(unittest.TestCase):
    def test_swiggy_fixture(self):
        bd = compute_checkout_breakdown(
            merchant="Swiggy",
            items=[
                {"name": "Paneer Butter Masala + 2 Garlic Naan", "price": 365, "qty": 1},
                {"name": "Cold Coffee (Large)", "price": 140, "qty": 1},
            ],
            fees=[
                {"label": "Platform fee", "amount": 12, "category": "required_charge", "removable": False},
                {"label": "Rain & high-demand surge", "amount": 49, "category": "required_charge", "removable": False},
                {"label": "Restaurant packaging charges", "amount": 45, "category": "required_charge", "removable": False},
                {"label": "Delivery partner tip", "amount": 50, "category": "optional_addon", "selection_state": "default_selected", "selected": True, "removable": True},
                {"label": "Feeding India donation", "amount": 25, "category": "optional_addon", "selection_state": "default_selected", "selected": True, "removable": True},
            ],
            default_source="simulator",
        )
        self.assertEqual(bd["items_subtotal_paise"], 50500)
        self.assertEqual(bd["total_before_paise"], 68600)
        self.assertEqual(bd["removable_paise"], 7500)
        self.assertEqual(bd["total_after_paise"], 61100)
        self.assertEqual(bd["remaining_charges_paise"], 10600)

    def test_amazon_fixture(self):
        bd = compute_checkout_breakdown(
            merchant="Amazon",
            items=[{"name": "Wireless Noise-Cancelling Earbuds", "price": 2499, "mrp": 6999, "qty": 1}],
            fees=[
                {"label": "1-Year Accidental Damage Plan", "amount": 399, "category": "optional_addon", "selection_state": "default_selected", "selected": True, "removable": True},
                {"label": "Priority Next-Day Shipping", "amount": 99, "category": "optional_addon", "selection_state": "default_selected", "selected": True, "removable": True},
                {"label": "Cash-on-Delivery handling fee", "amount": 15, "category": "required_charge", "removable": False},
            ],
            default_source="simulator",
        )
        self.assertEqual(bd["items_subtotal_paise"], 249900)
        self.assertEqual(bd["total_before_paise"], 301200)
        self.assertEqual(bd["removable_paise"], 49800)
        self.assertEqual(bd["total_after_paise"], 251400)
        self.assertEqual(bd["remaining_charges_paise"], 1500)

    def test_blinkit_fixture(self):
        bd = compute_checkout_breakdown(
            merchant="Blinkit",
            items=[{"name": "Kettle Chips + Dark Chocolate", "price": 185, "qty": 1}],
            fees=[
                {"label": "Small cart surcharge", "amount": 35, "category": "required_charge", "removable": False},
                {"label": "Handling charge", "amount": 14, "category": "required_charge", "removable": False},
                {"label": "Late-night delivery fee", "amount": 30, "category": "required_charge", "removable": False},
                {"label": "Rider tip", "amount": 30, "category": "optional_addon", "selection_state": "default_selected", "selected": True, "removable": True},
            ],
            default_source="simulator",
        )
        self.assertEqual(bd["items_subtotal_paise"], 18500)
        self.assertEqual(bd["total_before_paise"], 29400)
        self.assertEqual(bd["removable_paise"], 3000)
        self.assertEqual(bd["total_after_paise"], 26400)
        self.assertEqual(bd["remaining_charges_paise"], 7900)

    def test_launch_smoke_465_fixture(self):
        bd = compute_checkout_breakdown(
            merchant="Swiggy",
            items=[{"name": "Paneer Butter Masala + Garlic Naan", "price": 465, "qty": 1}],
            fees=[
                {"label": "Platform fee", "amount": 12, "category": "required_charge", "removable": False},
                {"label": "Rain & high-demand surge", "amount": 49, "category": "required_charge", "removable": False},
                {"label": "Packaging charges", "amount": 45, "category": "required_charge", "removable": False},
                {"label": "Delivery partner tip", "amount": 50, "category": "optional_addon", "selection_state": "default_selected", "selected": True, "removable": True},
                {"label": "Feeding India donation", "amount": 25, "category": "optional_addon", "selection_state": "default_selected", "selected": True, "removable": True},
            ],
            default_source="simulator",
        )
        self.assertEqual(bd["items_subtotal_paise"], 46500)
        self.assertEqual(bd["total_before_paise"], 64600)
        self.assertEqual(bd["removable_paise"], 7500)
        self.assertEqual(bd["total_after_paise"], 57100)
        self.assertEqual(bd["remaining_charges_paise"], 10600)

    def test_budget_pause_620_and_600(self):
        fees = [
            {"label": "Platform fee", "amount": 12, "category": "required_charge", "removable": False},
            {"label": "Surge", "amount": 49, "category": "required_charge", "removable": False},
            {"label": "Packaging", "amount": 45, "category": "required_charge", "removable": False},
            {"label": "Tip", "amount": 50, "category": "optional_addon", "selection_state": "default_selected", "selected": True, "removable": True},
            {"label": "Donation", "amount": 25, "category": "optional_addon", "selection_state": "default_selected", "selected": True, "removable": True},
        ]
        bd620 = compute_checkout_breakdown(
            merchant="Swiggy",
            items=[{"name": "Meal", "price": 505, "qty": 1}],
            fees=fees,
            budget_limit_rupees=620,
        )
        self.assertTrue(bd620["budget"]["removal_brings_under"])
        self.assertEqual(bd620["budget"]["before_delta_paise"], -6600)
        self.assertEqual(bd620["budget"]["after_delta_paise"], 900)  # ₹9 under

        bd600 = compute_checkout_breakdown(
            merchant="Swiggy",
            items=[{"name": "Meal", "price": 505, "qty": 1}],
            fees=fees,
            budget_limit_rupees=600,
        )
        self.assertFalse(bd600["budget"]["under_after"])
        self.assertEqual(bd600["budget"]["after_delta_paise"], -1100)  # ₹11 over


class TestBillingEdgeCases(unittest.TestCase):
    def test_zero_fees(self):
        bd = compute_checkout_breakdown(
            merchant="Test",
            items=[{"name": "Book", "price": 250, "qty": 1}],
            fees=[],
        )
        self.assertEqual(bd["total_before_paise"], 25000)
        self.assertEqual(bd["total_after_paise"], 25000)
        self.assertEqual(bd["removable_paise"], 0)
        self.assertEqual(bd["remaining_charges_paise"], 0)

    def test_decimals_and_paise_precision(self):
        self.assertEqual(to_paise("19.99"), 1999)
        self.assertEqual(to_paise(0.1) + to_paise(0.2), 30)
        bd = compute_checkout_breakdown(
            merchant="Mart",
            items=[{"name": "Tea", "price": 99.75, "qty": 2}],
            fees=[{"label": "GST", "amount": 9.98, "category": "tax"}],
        )
        self.assertEqual(bd["items_subtotal_paise"], 19950)
        self.assertEqual(bd["taxes_paise"], 998)
        self.assertEqual(bd["total_before_paise"], 20948)
        self.assertEqual(format_inr(20948), "₹209.48")

    def test_discounts_and_missing_total(self):
        bd = compute_checkout_breakdown(
            merchant="Shop",
            items=[{"name": "Shirt", "price": 1000, "qty": 1}],
            fees=[{"label": "Coupon SAVE100", "amount": 100, "category": "discount"}],
        )
        self.assertTrue(bd["total_missing"])
        self.assertEqual(bd["discounts_paise"], 10000)
        self.assertEqual(bd["total_before_paise"], 90000)

    def test_1200_75_minus_10_50_equals_1190_25(self):
        bd = compute_checkout_breakdown(
            merchant="Swiggy",
            items=[],
            fees=[{"label": "Coupon", "amount_paise": -1050, "category": "discount"}],
            stated_subtotal_paise=120075,
        )
        self.assertEqual(bd["items_subtotal_paise"], 120075)
        self.assertEqual(bd["discounts_paise"], 1050)
        self.assertEqual(bd["total_before_paise"], 119025)
        self.assertEqual(format_inr(bd["total_before_paise"]), "₹1,190.25")

    def test_unclassified_difference_never_guessed_removable(self):
        bd = compute_checkout_breakdown(
            merchant="LiveSite",
            items=[{"name": "Meal", "price": 300, "qty": 1}],
            fees=[{"label": "Delivery tip maybe", "amount": 40}],  # no removable flag!
            stated_total_rupees=365,
            default_source="merchant_dom",
        )
        self.assertEqual(bd["unclassified_diff_paise"], 2500)
        self.assertEqual(bd["removable_paise"], 0)
        self.assertIn("Delivery tip maybe", bd["ambiguous_rows"])
        self.assertEqual(bd["total_before_paise"], 36500)

    def test_deliberate_user_selected_addon_not_auto_removed(self):
        bd = compute_checkout_breakdown(
            merchant="Swiggy",
            items=[{"name": "Meal", "price": 505, "qty": 1}],
            fees=[
                {"label": "Delivery partner tip", "amount": 50, "category": "optional_addon", "selection_state": "user_selected", "selected": True, "removable": True},
                {"label": "Donation", "amount": 25, "category": "optional_addon", "selection_state": "default_selected", "selected": True, "removable": True},
            ],
        )
        self.assertEqual(bd["optional_user_selected_paise"], 5000)
        self.assertEqual(bd["optional_default_selected_paise"], 2500)
        self.assertEqual(bd["removable_paise"], 2500)
        self.assertEqual(bd["total_after_paise"], 55500)

    def test_amount_verification_and_summary(self):
        bd = compute_checkout_breakdown(
            merchant="Swiggy",
            items=[{"name": "Meal", "price": 505, "qty": 1}],
            fees=[{"label": "Tip", "amount": 50, "category": "optional_addon", "selection_state": "default_selected", "selected": True, "removable": True}],
        )
        src = build_trusted_summary_text(bd)
        ok, missing = verify_amounts_preserved(src, "Swiggy कुल 555 रुपये (आइटम 505). टिप 50. कुल 505.")
        self.assertTrue(ok, missing)
        ok2, missing2 = verify_amounts_preserved(src, "Swiggy कुल 999 रुपये.")
        self.assertFalse(ok2)
        self.assertIn("555", missing2)

    def test_validators_reject_malformed_model_output(self):
        with self.assertRaises(SarvamInvalidOutputError):
            validate_audit_output(None)
        with self.assertRaises(SarvamInvalidOutputError):
            validate_audit_output({"risk_score": 150, "risk_level": "HIGH", "verdict": "FREEZE", "headline": "Hi", "voice_script": "Test"})
        with self.assertRaises(SarvamInvalidOutputError):
            validate_rebuttal_output({"decision": "MAYBE", "confidence": 80, "verdict_title": "X", "voice_reply": "Y"})
        self.assertFalse(is_valid_wav(b"not-a-wav"))
        fake_wav = b"RIFF" + (36).to_bytes(4, "little") + b"WAVE" + b"\x00" * 40
        self.assertTrue(is_valid_wav(fake_wav))

    def test_parse_bill_text_to_draft(self):
        md = "| Item | Amount |\n|---|---|\n| Masala Dosa x 2 | 240.00 |\n| GST | 12.00 |\n| Coupon SAVE10 | -10.50 |\n| Grand Total | 241.50 |"
        draft = parse_bill_text_to_draft(md)
        self.assertTrue(draft["arithmetic_ok"])
        self.assertEqual(draft["breakdown"]["items_subtotal_paise"], 24000)
        self.assertEqual(draft["breakdown"]["taxes_paise"], 1200)
        self.assertEqual(draft["breakdown"]["discounts_paise"], 1050)
        self.assertEqual(draft["breakdown"]["total_before_paise"], 24150)

        empty = parse_bill_text_to_draft("")
        self.assertFalse(empty["arithmetic_ok"])
        self.assertTrue(len(empty["uncertainty"]) >= 1)


if __name__ == "__main__":
    unittest.main()
