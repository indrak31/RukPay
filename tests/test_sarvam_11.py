"""Comprehensive mocked unit & API tests for the 6 new Sarvam AI products:
  6. Sarvam Prism (POST /v2/systemone)
  7. Token Factory (gemma4 multimodal bill second opinion)
  8. Dictate (POST /v2/dictate voice shopping planner)
  9. Voice Agents (Samvaad session isolation + 5 read-only HTTPS tools)
 10. Content Studio (Dubbing API preview + async 5-step flow)
 11. Cowork / Managed Agents (aggregate plan + consent + cancel)

Zero real network requests or paid API credits used.
"""

from __future__ import annotations

import asyncio
import base64
import json
import os
import sys
import unittest
from pathlib import Path
from unittest.mock import AsyncMock, patch

import httpx

BACKEND_DIR = Path(__file__).resolve().parent.parent / "backend"
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

import main as app_module
from billing import compute_checkout_breakdown
from core.errors import SarvamAccessError, SarvamInvalidOutputError, SarvamQuotaError, SarvamUpstreamError
from core.privacy import redact_sensitive_text
from services.content_studio import build_weekly_recap_script, create_and_start_dubbing_job, get_dubbing_job_status
from services.cowork import (
    _clean_deal_results,
    _extract_sse_text,
    _parse_cowork_plan,
    build_aggregate_tool_outputs,
    cancel_cowork_job,
    get_cowork_job,
)
from services.dictate import parse_shopping_list_text
from services.sarvam_prism import validate_prism_response
from services.token_factory import compare_extractions, validate_second_opinion
from services.voice_agents import voice_sessions

FAKE_WAV_BYTES = b"RIFF" + (44).to_bytes(4, "little") + b"WAVEfmt " + b"\x00" * 40
FAKE_WAV_B64 = base64.b64encode(FAKE_WAV_BYTES).decode("ascii")


def _req(method: str, path: str, **kwargs):
    async def _run():
        transport = httpx.ASGITransport(app=app_module.app)
        async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as client:
            return await client.request(method, path, **kwargs)
    return asyncio.run(_run())


class TestSarvamPrism(unittest.TestCase):
    def setUp(self):
        app_module._rate_buckets.clear()

    def test_validate_prism_response_valid_and_invalid(self):
        good = {
            "model": "sarvam-prism",
            "answers": {
                "decision": {
                    "type": "choice",
                    "choice": "review_optional",
                    "confidence": 0.72,
                    "probabilities": {
                        "proceed_after_review": 0.1,
                        "review_optional": 0.75,
                        "consider_pause": 0.12,
                        "insufficient_info": 0.03,
                    },
                },
                "needs_review": {"type": "noul", "noul": 0.88},
                "optional_attention": {"type": "noul", "noul": 0.91},
                "cooldown_helpful": {"type": "noul", "noul": 0.42},
                "review_priority": {"type": "score", "score": 2.6, "legend": {"0": "none", "4": "urgent"}},
            },
            "usage": {"input_tokens": 120, "output_tokens": 0},
        }
        out = validate_prism_response(good)
        self.assertEqual(out["decision"], "review_optional")
        self.assertEqual(out["confidence"], 0.72)

        with self.assertRaises(SarvamInvalidOutputError):
            validate_prism_response({"answers": {"decision": {"type": "choice", "choice": "bad_opt", "probabilities": {}}}})
        with self.assertRaises(SarvamInvalidOutputError):
            bad_prob = json.loads(json.dumps(good))
            bad_prob["answers"]["needs_review"]["noul"] = 1.5
            validate_prism_response(bad_prob)

    def test_prism_endpoint_success_and_error_modes(self):
        mock_res = {
            "model": "sarvam-prism",
            "decision": "review_optional",
            "decision_label": "Review optional expenses",
            "confidence": 0.78,
            "probabilities": {"review_optional": 0.8, "proceed_after_review": 0.1, "consider_pause": 0.08, "insufficient_info": 0.02},
            "needs_review_probability": 0.86,
            "optional_attention_probability": 0.92,
            "cooldown_helpful_probability": 0.45,
            "review_priority_score": 2.4,
            "note": "Model probabilities only.",
        }
        with patch.object(app_module, "assess_purchase_with_prism", AsyncMock(return_value=mock_res)):
            r = _req(
                "POST",
                "/api/prism/assess",
                json={
                    "merchant": "Swiggy",
                    "subtotal_paise": 46500,
                    "total_paise": 64600,
                    "fees": [
                        {"label": "Platform fee", "amount_paise": 1200, "category": "required_charge", "removable": False},
                        {"label": "Surge", "amount_paise": 4900, "category": "required_charge", "removable": False},
                        {"label": "Packaging", "amount_paise": 4500, "category": "required_charge", "removable": False},
                        {"label": "Tip", "amount_paise": 5000, "category": "optional_addon", "selection_state": "default_selected", "selected": True, "removable": True},
                        {"label": "Donation", "amount_paise": 2500, "category": "optional_addon", "selection_state": "default_selected", "selected": True, "removable": True},
                    ],
                    "budget_limit_paise": 60000,
                },
            )
            self.assertEqual(r.status_code, 200)
            self.assertEqual(r.json()["breakdown"]["total_before_paise"], 64600)
            self.assertEqual(r.json()["breakdown"]["total_after_paise"], 57100)
            self.assertEqual(r.json()["assessment"]["decision"], "review_optional")

        # Rate limit, access denied, timeout
        for exc, code in [(SarvamQuotaError("limit"), 429), (SarvamAccessError("denied"), 403), (SarvamUpstreamError("timeout"), 502)]:
            with patch.object(app_module, "assess_purchase_with_prism", AsyncMock(side_effect=exc)):
                er = _req("POST", "/api/prism/assess", json={"merchant": "Swiggy", "total_paise": 50000})
                self.assertEqual(er.status_code, code)


class TestTokenFactory(unittest.TestCase):
    def setUp(self):
        app_module._rate_buckets.clear()

    def test_compare_extractions_match_and_mismatch(self):
        doc_draft = {
            "merchant": "Swiggy",
            "items": [{"name": "Paneer", "qty": 1, "price_paise": 46500}],
            "fees": [{"label": "Platform fee", "amount_paise": 1200}],
            "breakdown": {"items_subtotal_paise": 46500, "discounts_paise": 0, "total_before_paise": 47700},
        }
        tf_match = validate_second_opinion({
            "merchant": "Swiggy",
            "items": [{"name": "Paneer", "qty": 1, "unit_price": 465}],
            "fees": [{"label": "Platform fee", "amount": 12}],
            "subtotal": 465,
            "discounts": 0,
            "total": 477,
        })
        res_ok = compare_extractions(doc_draft, tf_match)
        self.assertEqual(res_ok["overall_status"], "matches")
        self.assertEqual(res_ok["mismatch_count"], 0)

        tf_diff = validate_second_opinion({"merchant": "Swiggy", "subtotal": 465, "discounts": 0, "total": 527})
        res_diff = compare_extractions(doc_draft, tf_diff)
        self.assertEqual(res_diff["overall_status"], "review_required")
        self.assertGreaterEqual(res_diff["mismatch_count"], 1)

    def test_verify_bill_endpoint_guards_and_success(self):
        r_nc = _req("POST", "/api/token-factory/verify-bill", files={"file": ("b.png", b"\x89PNG", "image/png")}, data={"consent": "false"})
        self.assertEqual(r_nc.status_code, 400)

        r_bad = _req("POST", "/api/token-factory/verify-bill", files={"file": ("b.pdf", b"%PDF", "application/pdf")}, data={"consent": "true"})
        self.assertEqual(r_bad.status_code, 400)

        mock_tf = {"model": "gemma4", "extraction": {"merchant": "Swiggy", "items": [], "fees": [], "subtotal_paise": 46500, "discounts_paise": 0, "total_paise": 64600}}
        draft = {"merchant": "Swiggy", "items": [], "fees": [], "breakdown": {"items_subtotal_paise": 46500, "discounts_paise": 0, "total_before_paise": 64600}}
        with patch.object(app_module, "verify_bill_image_with_token_factory", AsyncMock(return_value=mock_tf)):
            r = _req(
                "POST",
                "/api/token-factory/verify-bill",
                files={"file": ("b.png", b"\x89PNGbytes", "image/png")},
                data={"consent": "true", "doc_ai_draft_json": json.dumps(draft)},
            )
            self.assertEqual(r.status_code, 200)
            self.assertEqual(r.json()["comparison"]["overall_status"], "matches")
            self.assertFalse(r.json()["retained"])


class TestDictateShoppingList(unittest.TestCase):
    def setUp(self):
        app_module._rate_buckets.clear()

    def test_hinglish_shopping_list_parser(self):
        res = parse_shopping_list_text("Mujhe doodh, bread, eggs aur rice lena hai. Budget 500 rupees hai.")
        names = [i["name"].lower() for i in res["items"]]
        self.assertIn("doodh", names)
        self.assertIn("bread", names)
        self.assertIn("eggs", names)
        self.assertIn("rice", names)
        self.assertEqual(res["proposed_budget_paise"], 50000)
        self.assertTrue(res["budget_requires_confirmation"])

    def test_dictate_endpoint_audio_and_typed_fallback(self):
        r_empty = _req("POST", "/api/dictate/shopping-list", data={})
        self.assertEqual(r_empty.status_code, 400)

        r_typed = _req("POST", "/api/dictate/shopping-list", data={"text_fallback": "Milk, apples and oats. Budget 350"})
        self.assertEqual(r_typed.status_code, 200)
        self.assertEqual(r_typed.json()["source"], "typed_fallback")
        self.assertEqual(r_typed.json()["shopping_list"]["proposed_budget_paise"], 35000)

        mock_dic = {"request_id": "d-1", "model": "dictate-v1", "transcript": "milk bread budget 500", "text": "Milk, bread. Budget 500 rupees.", "language_code": "hi-IN", "degraded": None, "corrections": []}
        with patch.object(app_module, "dictate_audio", AsyncMock(return_value=mock_dic)):
            r_aud = _req(
                "POST",
                "/api/dictate/shopping-list",
                files={"audio": ("list.webm", b"fake-audio", "audio/webm")},
                data={"language_code": "hi-IN"},
            )
            self.assertEqual(r_aud.status_code, 200)
            self.assertEqual(r_aud.json()["source"], "dictate_api")
            self.assertEqual(r_aud.json()["shopping_list"]["proposed_budget_paise"], 50000)


class TestVoiceAgentsIsolation(unittest.TestCase):
    def setUp(self):
        app_module._rate_buckets.clear()
        voice_sessions._sessions.clear()

    def test_session_isolation_and_read_only_tools(self):
        r_nc = _req("POST", "/api/voice-agents/session", json={"consent": False})
        self.assertEqual(r_nc.status_code, 400)

        r1 = _req(
            "POST",
            "/api/voice-agents/session",
            json={
                "consent": True,
                "merchant": "Swiggy",
                "subtotal_paise": 46500,
                "total_paise": 64600,
                "budget_limit_paise": 60000,
                "fees": [
                    {"label": "Platform fee", "amount_paise": 10600, "category": "required_charge", "removable": False},
                    {"label": "Tip", "amount_paise": 7500, "category": "optional_addon", "selection_state": "default_selected", "selected": True, "removable": True},
                ],
                "spending_summary": {"checkouts_this_week": 3, "live_verified_saved_paise": 5000},
            },
        )
        self.assertEqual(r1.status_code, 200)
        s1 = r1.json()
        sid, tok = s1["session_id"], s1["session_token"]

        # Create second user session
        s2 = _req("POST", "/api/voice-agents/session", json={"consent": True, "merchant": "Blinkit", "total_paise": 20000}).json()

        # Cross-session access must be rejected!
        r_cross = _req("GET", f"/api/voice-agents/tools/{sid}/get_current_cart", headers={"Authorization": f"Bearer {s2['session_token']}"})
        self.assertEqual(r_cross.status_code, 401)

        # Authorized reads succeed for all 5 tools
        for tool in ("get_current_cart", "get_shopping_budget", "get_fee_breakdown", "get_optional_expenses", "get_spending_summary"):
            rt = _req("GET", f"/api/voice-agents/tools/{sid}/{tool}", headers={"Authorization": f"Bearer {tok}"})
            self.assertEqual(rt.status_code, 200)
            self.assertTrue(rt.json()["read_only"])

        # Unauthorized tool rejected
        r_bad_tool = _req("GET", f"/api/voice-agents/tools/{sid}/place_order", headers={"Authorization": f"Bearer {tok}"})
        self.assertEqual(r_bad_tool.status_code, 400)

        # End session invalidates token
        self.assertEqual(_req("DELETE", f"/api/voice-agents/session/{sid}", headers={"Authorization": f"Bearer {tok}"}).status_code, 200)
        self.assertEqual(_req("GET", f"/api/voice-agents/tools/{sid}/get_current_cart", headers={"Authorization": f"Bearer {tok}"}).status_code, 401)


class TestContentStudioAndCowork(unittest.TestCase):
    def setUp(self):
        app_module._rate_buckets.clear()

    def test_content_studio_preview_and_opt_in_dubbing(self):
        summary = {"checkouts_this_week": 2, "total_reviewed_paise": 100000, "live_verified_saved_paise": 7500, "optional_expenses_paise": 7500, "platform_fees_paise": 2400, "delivery_fees_paise": 6000}
        # Preview spends zero credits
        rp = _req("POST", "/api/content-studio/recap", json={"summary": summary, "generate_media": False})
        self.assertEqual(rp.status_code, 200)
        self.assertEqual(rp.json()["mode"], "preview")
        self.assertIn("75", rp.json()["script"]["script"])

        # Missing consent rejected when generate_media=True
        r_nc = _req("POST", "/api/content-studio/recap", json={"summary": summary, "generate_media": True, "consent": False})
        self.assertEqual(r_nc.status_code, 400)

        with patch.object(app_module, "synthesize_speech_bulbul", AsyncMock(return_value={"audio_base64": FAKE_WAV_B64, "model": "bulbul:v4-flash"})), patch.object(
            app_module, "create_and_start_dubbing_job", AsyncMock(return_value={"job_id": "dub_123", "status": "queued"})
        ):
            r_go = _req("POST", "/api/content-studio/recap", json={"summary": summary, "target_language_codes": ["hi-IN"], "generate_media": True, "consent": True})
            self.assertEqual(r_go.status_code, 200)
            self.assertEqual(r_go.json()["job"]["job_id"], "dub_123")

        empty_script = build_weekly_recap_script({"checkouts_this_week": 0})
        self.assertFalse(empty_script["data_complete"])

    def test_cowork_consent_missing_agent_and_success(self):
        r_nc = _req("POST", "/api/cowork/weekly-plan", json={"summary": {}, "consent": False})
        self.assertEqual(r_nc.status_code, 400)

        with patch.dict(os.environ, {"SARVAM_COWORK_AGENT_ID": ""}):
            r_cfg = _req("POST", "/api/cowork/weekly-plan", json={"summary": {}, "consent": True})
            self.assertEqual(r_cfg.status_code, 503)

        mock_cw = {"job_id": "cw_1", "agent_id": "agent-abc", "status": "completed", "report": "Weekly plan ready."}
        with patch.object(app_module, "generate_weekly_plan_with_cowork", AsyncMock(return_value=mock_cw)):
            r_ok = _req("POST", "/api/cowork/weekly-plan", json={"summary": {"checkouts_this_week": 2}, "consent": True})
            self.assertEqual(r_ok.status_code, 200)
            self.assertEqual(r_ok.json()["status"], "completed")

    def test_cowork_sse_skips_reasoning_deltas(self):
        sample_sse = (
            ": open\n\n"
            'data: {"type": "reasoning-delta", "delta": "Internal thinking."}\n\n'
            'data: {"type": "text-delta", "delta": "Hello, "}\n\n'
            'data: {"type": "text-delta", "delta": "Rs 100."}\n\n'
            'data: {"type": "finish", "finishReason": "stop"}\n\n'
            "data: [DONE]\n"
        )
        self.assertEqual(_extract_sse_text(sample_sse), "Hello, Rs 100.")

    def test_cowork_parse_plan_json_and_trailing_meta(self):
        raw = (
            '{"headline":"Swiggy was 83% of spend.",'
            '"findings":["Fees were tiny at ₹44.98.","No weekly budget set."],'
            '"actions":["Set a weekly cap.","Trim Swiggy by 10%."],'
            '"next_goal":"Save ₹3,800 next week.",'
            '"data_note":"No prior week comparison."}'
            "The Hindi summary of your last 7 days has been delivered."
        )
        plan = _parse_cowork_plan(
            raw,
            {
                "checkouts_this_week": 27,
                "total_reviewed_paise": 4654138,
                "platform_fees_paise": 4498,
                "delivery_fees_paise": 0,
                "merchant_spend_paise": {"Swiggy": 3862100, "Zomato": 690338, "Zepto": 101700},
            },
        )
        self.assertEqual(plan["headline"], "Swiggy was 83% of spend.")
        self.assertEqual(len(plan["findings"]), 2)
        self.assertEqual(len(plan["actions"]), 2)
        self.assertEqual(plan["merchants"][0]["name"], "Swiggy")
        self.assertEqual(plan["merchants"][0]["pct"], 83)
        self.assertEqual(plan["stats"][0]["value"], "₹46,541.38")
        self.assertEqual(plan["stats"][3]["value"], "Not set")

    def test_deal_radar_citation_verification_and_sorting(self):
        raw_json = (
            '{"results":['
            '{"store":"Flipkart","title":"boAt 141","price_inr":900,"url":"https://www.flipkart.com/boat/p/abc"},'
            '{"store":"Amazon India","title":"boAt 141 Gen 2","price_inr":799,"url":"https://www.amazon.in/dp/B0F8BVSK21"},'
            '{"store":"Amazon India","title":"boAt 141 Old","price_inr":999,"url":"https://www.amazon.in/dp/B09N3ZNHTY"},'
            '{"store":"Croma","title":"Fake Uncited","price_inr":199,"url":"https://www.croma.com/fake-item/p/123"},'
            '{"store":"Evil","title":"Bad Host","price_inr":1,"url":"https://evil.example.com/p/1"}'
            ']}'
        )
        cited = {
            "https://www.flipkart.com/boat/p/abc",
            "https://www.amazon.in/dp/B0F8BVSK21",
            "https://www.amazon.in/dp/B09N3ZNHTY",
        }
        deals = _clean_deal_results(raw_json, cited, current_merchant="Flipkart", current_price_paise=115900)
        self.assertEqual(len(deals), 1)
        self.assertEqual(deals[0]["store"], "Amazon India")
        self.assertEqual(deals[0]["price_paise"], 79900)
        self.assertEqual(deals[0]["diff_paise"], 36000)
        self.assertTrue(deals[0]["cheaper"])
        self.assertTrue(deals[0]["url_verified"])

        mock_deals = {"query": "boAt 141", "deals": deals, "cheapest_saving_paise": 36000, "source": "sarvam_cowork_web_search"}
        with patch.object(app_module, "find_cheaper_deals_with_cowork", AsyncMock(return_value=mock_deals)):
            r = _req("POST", "/api/compare/find-cheaper", json={"query": "boAt 141", "current_merchant": "Flipkart", "current_price_paise": 115900})
            self.assertEqual(r.status_code, 200)
            self.assertEqual(r.json()["cheapest_saving_paise"], 36000)

    def test_all_11_products_listed_in_capabilities(self):
        with patch.dict(os.environ, {"SARVAM_API_KEY": "", "SARVAM_API_KEY_FALLBACK": "", "SARVAM_COWORK_AGENT_ID": "", "SAMVAAD_API_KEY": ""}):
            r = _req("GET", "/api/capabilities")
            self.assertEqual(r.status_code, 200)
            ids = {p["id"] for p in r.json()["products"]}
            self.assertEqual(len(ids), 11)
            for pid in ("sarvam_105b", "saaras", "bulbul", "translate", "document_ai", "prism", "token_factory", "dictate", "voice_agents", "content_studio", "cowork"):
                self.assertIn(pid, ids)

    def test_privacy_redaction(self):
        red = redact_sensitive_text("Call 9876543210 or mail user@example.com card 4111 1111 1111 1111 otp 123456")
        self.assertNotIn("9876543210", red)
        self.assertNotIn("user@example.com", red)
        self.assertNotIn("123456", red)


if __name__ == "__main__":
    unittest.main()
