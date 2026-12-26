"""Mocked FastAPI endpoint tests (no Sarvam credentials or network credits required)."""

from __future__ import annotations

import asyncio
import base64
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
from sarvam_client import SarvamInvalidOutputError, SarvamQuotaError

FAKE_WAV_BYTES = b"RIFF" + (44).to_bytes(4, "little") + b"WAVEfmt " + b"\x00" * 40
FAKE_WAV_B64 = base64.b64encode(FAKE_WAV_BYTES).decode("ascii")


def _request(method: str, path: str, **kwargs):
    async def _run():
        transport = httpx.ASGITransport(app=app_module.app)
        async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as client:
            return await client.request(method, path, **kwargs)

    return asyncio.run(_run())


class TestAPIEndpoints(unittest.TestCase):
    def setUp(self):
        app_module._rate_buckets.clear()

    def test_health_and_ready_without_key(self):
        with patch.dict(os.environ, {"SARVAM_API_KEY": "", "SARVAM_API_KEY_FALLBACK": ""}):
            r_health = _request("GET", "/health")
            self.assertEqual(r_health.status_code, 200)
            self.assertEqual(r_health.json()["status"], "ok")
            self.assertFalse(r_health.json()["ready"])

            r_ready = _request("GET", "/ready")
            self.assertEqual(r_ready.status_code, 503)
            self.assertFalse(r_ready.json()["ready"])

    def test_ready_with_key_configured(self):
        with patch.dict(os.environ, {"SARVAM_API_KEY": "sk-test-dummy-only"}):
            r_ready = _request("GET", "/ready")
            self.assertEqual(r_ready.status_code, 200)
            self.assertTrue(r_ready.json()["ready"])

    def test_breakdown_endpoint_exact_swiggy(self):
        r = _request(
            "POST",
            "/api/breakdown",
            json={
                "merchant": "Swiggy",
                "source": "simulator",
                "items": [
                    {"name": "Paneer", "price": 365, "qty": 1},
                    {"name": "Coffee", "price": 140, "qty": 1},
                ],
                "fees": [
                    {"label": "Platform fee", "amount": 12, "category": "required_charge", "removable": False},
                    {"label": "Surge", "amount": 49, "category": "required_charge", "removable": False},
                    {"label": "Packaging", "amount": 45, "category": "required_charge", "removable": False},
                    {"label": "Tip", "amount": 50, "category": "optional_addon", "selection_state": "default_selected", "selected": True, "removable": True},
                    {"label": "Donation", "amount": 25, "category": "optional_addon", "selection_state": "default_selected", "selected": True, "removable": True},
                ],
                "budget_limit": 620,
            },
        )
        self.assertEqual(r.status_code, 200)
        bd = r.json()["breakdown"]
        self.assertEqual(bd["total_before_paise"], 68600)
        self.assertEqual(bd["total_after_paise"], 61100)
        self.assertEqual(bd["removable_paise"], 7500)
        self.assertEqual(bd["remaining_charges_paise"], 10600)
        self.assertTrue(bd["budget"]["removal_brings_under"])

    def test_intercept_success_and_error_modes(self):
        mock_audit = AsyncMock(
            return_value={
                "risk_score": 68,
                "risk_level": "HIGH",
                "verdict": "STRIP_FIRST",
                "headline": "Remove optional add-ons first",
                "voice_script": "Your total is Rs 686. Remove Rs 75 to pay Rs 611.",
                "tactics_detected": ["Pre-selected optional add-on"],
                "smart_move": "Uncheck optional add-ons before paying.",
                "amounts_replaced_by_code": False,
                "model": "sarvam-105b",
            }
        )
        mock_tts = AsyncMock(
            return_value={
                "audio_base64": FAKE_WAV_B64,
                "mime_type": "audio/wav",
                "model": "bulbul:v4-flash",
                "speaker": "shubh_enhi_ads",
                "fallback_used": False,
            }
        )
        with patch.object(app_module, "analyze_checkout_with_105b", mock_audit), patch.object(
            app_module, "synthesize_speech_bulbul", mock_tts
        ):
            r = _request(
                "POST",
                "/api/intercept",
                json={
                    "merchant": "Swiggy",
                    "url": "https://example.com/checkout?token=secret123",
                    "items": [{"name": "Meal", "price": 505, "qty": 1}],
                    "fees": [
                        {"label": "Platform fee", "amount": 106, "category": "required_charge", "removable": False},
                        {"label": "Tip", "amount": 75, "category": "optional_addon", "selection_state": "default_selected", "selected": True, "removable": True},
                    ],
                    "language_code": "hi-IN",
                },
            )
            self.assertEqual(r.status_code, 200)
            body = r.json()
            self.assertNotIn("url", body)
            self.assertEqual(body["breakdown"]["total_before_paise"], 68600)
            self.assertEqual(body["analysis"]["verdict"], "STRIP_FIRST")

        # Malformed LLM output returns 502 (never a fake keyword verdict!)
        with patch.object(
            app_module, "analyze_checkout_with_105b", AsyncMock(side_effect=SarvamInvalidOutputError("bad json"))
        ):
            r_bad = _request(
                "POST",
                "/api/intercept",
                json={"merchant": "Swiggy", "items": [{"name": "Meal", "price": 505, "qty": 1}], "language_code": "hi-IN"},
            )
            self.assertEqual(r_bad.status_code, 502)

        # Quota 429 mapped honestly
        with patch.object(
            app_module, "analyze_checkout_with_105b", AsyncMock(side_effect=SarvamQuotaError("Quota exceeded"))
        ):
            r_quota = _request(
                "POST",
                "/api/intercept",
                json={"merchant": "Swiggy", "items": [{"name": "Meal", "price": 505, "qty": 1}], "language_code": "hi-IN"},
            )
            self.assertEqual(r_quota.status_code, 429)

    def test_voice_rebuttal_no_speech_and_guards(self):
        # Empty speech returns neutral NO_SPEECH / RETRY, never FREEZE
        with patch.object(
            app_module,
            "transcribe_speech_saaras",
            AsyncMock(return_value={"transcript": "", "language_code": "en-IN", "model": "saaras:v4"}),
        ):
            r = _request(
                "POST",
                "/api/rebuttal",
                files={"audio": ("silence.webm", b"fake-audio-bytes", "audio/webm")},
                data={"merchant": "Swiggy", "total": "686", "junk_total": "181", "language_code": "hi-IN"},
            )
            self.assertEqual(r.status_code, 200)
            self.assertEqual(r.json()["status"], "NO_SPEECH")
            self.assertEqual(r.json()["decision"], "RETRY")
            self.assertIsNone(r.json()["verdict"])

        # Bad MIME rejected with 400
        r_bad_mime = _request(
            "POST",
            "/api/rebuttal",
            files={"audio": ("evil.txt", b"hello", "text/plain")},
            data={"merchant": "Swiggy", "total": "686", "junk_total": "181", "language_code": "en-IN"},
        )
        self.assertEqual(r_bad_mime.status_code, 400)

        # Oversized audio rejected with 413
        with patch.object(app_module, "MAX_AUDIO_BYTES", 10):
            r_big = _request(
                "POST",
                "/api/rebuttal",
                files={"audio": ("big.webm", b"0" * 20, "audio/webm")},
                data={"merchant": "Swiggy", "total": "686", "junk_total": "181", "language_code": "en-IN"},
            )
            self.assertEqual(r_big.status_code, 413)

    def test_typed_rebuttal_shares_validated_path(self):
        mock_judge = AsyncMock(
            return_value={
                "decision": "ALLOW",
                "confidence": 85,
                "verdict_title": "Necessary meal",
                "voice_reply": "Fair reason — go ahead after reviewing optional add-ons.",
                "reason": "Work shift dinner.",
                "model": "sarvam-105b",
            }
        )
        mock_tts = AsyncMock(return_value={"audio_base64": FAKE_WAV_B64, "mime_type": "audio/wav", "fallback_used": False})
        with patch.object(app_module, "judge_rebuttal_with_105b", mock_judge), patch.object(
            app_module, "synthesize_speech_bulbul", mock_tts
        ):
            r = _request(
                "POST",
                "/api/rebuttal/text",
                json={
                    "explanation": "I just got home from a late hospital shift and have no food.",
                    "merchant": "Swiggy",
                    "items": [{"name": "Meal", "price": 505, "qty": 1}],
                    "total": 611,
                    "language_code": "en-IN",
                },
            )
            self.assertEqual(r.status_code, 200)
            self.assertEqual(r.json()["status"], "OK")
            self.assertEqual(r.json()["verdict"]["decision"], "ALLOW")

    def test_mocked_bulbul_audio_for_each_locale(self):
        import sarvam_client as client
        with patch.object(client, "_post_with_key_fallback", AsyncMock(
                return_value=(httpx.Response(200, json={"audios": [FAKE_WAV_B64]}), False))) as post:
            for locale in client.LANGUAGE_CONFIG:
                with self.subTest(locale=locale):
                    result = asyncio.run(client.synthesize_speech_bulbul("Total 611", locale))
                    self.assertEqual(result["audio_base64"], FAKE_WAV_B64)
                    self.assertEqual(post.call_args.kwargs["json_payload"]["target_language_code"], locale)

    def test_invalid_bulbul_audio(self):
        import sarvam_client as client
        with patch.object(client, "_post_with_key_fallback", AsyncMock(
                return_value=(httpx.Response(200, json={"audios": ["YWJj"]}), False))):
            with self.assertRaises(SarvamInvalidOutputError):
                asyncio.run(client.synthesize_speech_bulbul("Total 611", "hi-IN"))

    def test_mocked_saaras(self):
        import sarvam_client as client
        with patch.object(client, "_post_with_key_fallback", AsyncMock(
                return_value=(httpx.Response(200, json={"transcript": "  Test reason  ", "language_code": "en-IN"}), False))) as post:
            data = asyncio.run(client.transcribe_speech_saaras(b"fixture"))
            self.assertEqual(data["transcript"], "Test reason")
            self.assertEqual(post.call_args.kwargs["data"]["mode"], "codemix")

    def test_translation_rejects_replaced_added_and_swapped_numbers(self):
        for bad in ("₹10.51 and ₹20", "₹10.50 and ₹20 plus ₹99", "₹20 and ₹10.50"):
            with self.subTest(bad=bad), patch.object(app_module, "translate_with_sarvam",
                AsyncMock(return_value={"translated_text": bad, "amounts_verified": True})):
                response = _request("POST", "/api/translate", json={
                    "text": "₹10.50 and ₹20", "target_language_code": "hi-IN"})
                self.assertEqual(response.status_code, 502)

    def test_ai_does_not_invent_paise(self):
        import sarvam_client
        from billing import compute_checkout_breakdown
        bill = compute_checkout_breakdown(merchant="Demo", items=[], fees=[], stated_subtotal_paise=120075)
        answer = '{"risk_score":20,"risk_level":"LOW","headline":"Total ₹1200.76","voice_script":"Pay ₹1200.76","verdict":"ALLOW"}'
        with patch.object(sarvam_client, "chat_completion", AsyncMock(return_value=(answer, "mock", False))):
            result = asyncio.run(sarvam_client.analyze_checkout_with_105b(
                breakdown=bill, hour_local=12, passive_stats={}))
        self.assertTrue(result["amounts_replaced_by_code"])
        self.assertNotIn("1200.76", result["headline"] + result["voice_script"])

    def test_translate_and_unsupported_locale(self):
        mock_tr = AsyncMock(
            return_value={
                "translated_text": "Swiggy total 686, optional 75, revised 611.",
                "source_language_code": "en-IN",
                "target_language_code": "ta-IN",
                "model": "mayura:v1",
                "fallback_used": True,
                "amounts_verified": True,
                "missing_amounts": [],
            }
        )
        with patch.object(app_module, "translate_with_sarvam", mock_tr):
            r = _request(
                "POST",
                "/api/translate",
                json={"text": "Swiggy total 686, optional 75, revised 611.", "target_language_code": "ta-IN"},
            )
            self.assertEqual(r.status_code, 200)
            self.assertTrue(r.json()["fallback_used"])

        r_bad = _request(
            "POST",
            "/api/translate",
            json={"text": "Hello", "target_language_code": "xx-ZZ"},
        )
        self.assertEqual(r_bad.status_code, 400)

    def test_capabilities_endpoint(self):
        with patch.dict(os.environ, {"SARVAM_API_KEY": "", "SARVAM_API_KEY_FALLBACK": "", "SAMVAAD_API_KEY": ""}):
            r = _request("GET", "/api/capabilities")
            self.assertEqual(r.status_code, 200)
            body = r.json()
            self.assertFalse(body["sarvam_configured"])
            names = [p["name"] for p in body["products"]]
            self.assertIn("Document AI (Sarvam Vision)", names)
            self.assertIn("Voice Agents (Samvaad)", names)

    def test_ask_rukpay_without_and_with_cart(self):
        mock_ask = AsyncMock(
            return_value={
                "answer": "No cart is open right now. Platform fees are small charges added by apps.",
                "grounded_in_cart": False,
                "model": "sarvam-105b",
                "language_code": "en-IN",
                "backup_key_used": False,
            }
        )
        with patch.object(app_module, "ask_rukpay_with_105b", mock_ask):
            r = _request("POST", "/api/ask", json={"question": "What is a platform fee?", "language_code": "en-IN"})
            self.assertEqual(r.status_code, 200)
            self.assertFalse(r.json()["grounded_in_cart"])
            self.assertIsNone(mock_ask.call_args.kwargs["breakdown"])

            r2 = _request(
                "POST",
                "/api/ask",
                json={
                    "question": "Why is my bill high?",
                    "merchant": "Swiggy",
                    "subtotal_paise": 50500,
                    "total_paise": 68600,
                    "fees": [{"label": "Tip", "amount_paise": 7500, "category": "optional_addon", "selection_state": "default_selected", "selected": True, "removable": True}],
                    "budget_limit_paise": 62000,
                    "language_code": "en-IN",
                },
            )
            self.assertEqual(r2.status_code, 200)
            self.assertEqual(mock_ask.call_args.kwargs["breakdown"]["total_before_paise"], 68600)

    def test_bill_scan_consent_mime_and_mocked_doc_ai(self):
        # Missing consent rejected
        r_no_consent = _request(
            "POST",
            "/api/bill/scan",
            files={"file": ("bill.png", b"\x89PNGfake", "image/png")},
            data={"consent": "false", "language_code": "en-IN"},
        )
        self.assertEqual(r_no_consent.status_code, 400)

        # Bad MIME rejected
        r_bad_mime = _request(
            "POST",
            "/api/bill/scan",
            files={"file": ("bill.txt", b"hello", "text/plain")},
            data={"consent": "true", "language_code": "en-IN"},
        )
        self.assertEqual(r_bad_mime.status_code, 400)

        # Mocked Document AI parse returns draft with exact paise math
        sample_md = "Swiggy\nPaneer Tikka  465.00\nPlatform fee  12.00\nSurge  49.00\nPackaging  45.00\nTip  50.00\nDonation  25.00\nGrand Total  646.00"
        mock_doc = AsyncMock(
            return_value={
                "job_id": "job-123",
                "status": "completed",
                "raw_text": sample_md,
                "model": "sarvam-vision (doc-ai/v1)",
                "backup_key_used": False,
            }
        )
        with patch.object(app_module, "parse_document_with_sarvam_doc_ai", mock_doc):
            r_ok = _request(
                "POST",
                "/api/bill/scan",
                files={"file": ("receipt.png", b"\x89PNGfakebytes", "image/png")},
                data={"consent": "true", "language_code": "en-IN"},
            )
            self.assertEqual(r_ok.status_code, 200)
            body = r_ok.json()
            self.assertFalse(body["retained"])
            self.assertTrue(body["draft"]["arithmetic_ok"])
            self.assertEqual(body["draft"]["breakdown"]["total_before_paise"], 64600)
            self.assertEqual(body["draft"]["breakdown"]["items_subtotal_paise"], 46500)

    def test_bill_explain_endpoint(self):
        mock_audit = AsyncMock(
            return_value={
                "risk_score": 40,
                "risk_level": "MEDIUM",
                "verdict": "STRIP_FIRST",
                "headline": "Review optional extras",
                "voice_script": "Total is Rs 646.",
                "tactics_detected": [],
                "smart_move": "Check tip and donation.",
                "model": "sarvam-105b",
            }
        )
        with patch.object(app_module, "analyze_checkout_with_105b", mock_audit):
            r = _request(
                "POST",
                "/api/bill/explain",
                json={
                    "merchant": "Swiggy",
                    "subtotal_paise": 46500,
                    "total_paise": 64600,
                    "fees": [{"label": "Platform fee", "amount_paise": 1200, "category": "required_charge", "removable": False}],
                    "language_code": "en-IN",
                },
            )
            self.assertEqual(r.status_code, 200)
            self.assertEqual(r.json()["breakdown"]["total_before_paise"], 64600)
            self.assertEqual(r.json()["analysis"]["headline"], "Review optional extras")

    def test_judge_rebuttal_allows_budget_numbers(self):
        import sarvam_client as sc
        from billing import compute_checkout_breakdown
        bill = compute_checkout_breakdown(
            merchant="Swiggy",
            items=[{"name": "Meal", "price": 505, "qty": 1}],
            fees=[
                {"label": "Charges", "amount": 106, "category": "required_charge", "removable": False},
                {"label": "Tip", "amount": 75, "category": "optional_addon", "selection_state": "default_selected", "selected": True, "removable": True},
            ],
            budget_limit_rupees=620,
        )
        reply_json = '{"decision":"ALLOW","confidence":90,"verdict_title":"Fits after review","voice_reply":"Removing 75 puts 611 at 9 under your 620 budget.","reason":"Within budget after optional removal."}'
        with patch.object(sc, "chat_completion", AsyncMock(return_value=(reply_json, "mock", False))):
            out = asyncio.run(sc.judge_rebuttal_with_105b(breakdown=bill, transcript="I need dinner", hour_local=21))
            self.assertEqual(out["decision"], "ALLOW")

    def test_doc_ai_zip_extraction_and_swiggy_bill_parse(self):
        import io
        import zipfile
        import sarvam_client as sc
        from billing import parse_bill_text_to_draft

        buf = io.BytesIO()
        with zipfile.ZipFile(buf, "w", compression=zipfile.ZIP_DEFLATED) as zf:
            zf.writestr("manifest.json", '{"files":["bill.md"]}')
            zf.writestr(
                "bill/bill.md",
                "Incl. all taxes & charges\n| Item Total | ₹2185 |\n| Delivery Fee with GST | 7.1 kms | ₹103.95 |\n| Delivery Tip | Add tip |\n| GST & Other Charges | ₹152.23 |\n| To Pay | ₹2441 |\n",
            )
        zip_bytes = buf.getvalue()

        extracted = sc._extract_text_from_doc_ai_blob(zip_bytes, "application/zip")
        self.assertIn("Item Total", extracted)
        self.assertNotIn("manifest", extracted)

        draft = parse_bill_text_to_draft(extracted)
        self.assertEqual(draft["merchant"], "Scanned Bill")
        self.assertEqual(draft["stated_subtotal_paise"], 218500)
        self.assertEqual(draft["stated_total_paise"], 244100)
        self.assertEqual(draft["breakdown"]["items_subtotal_paise"], 218500)
        self.assertEqual(draft["breakdown"]["total_before_paise"], 244100)
        self.assertEqual(sum(f["amount_paise"] for f in draft["fees"]), 25618)

        # Split-line vertical OCR layout ("Item Total\n₹2185") must merge cleanly
        split_md = (
            "To Pay ₹2441\nIncl. all taxes & charges\nItem Total\n₹2185\n"
            "Delivery Fee with GST | 7.1 kms\n₹103.95\n"
            "Delivery Tip\nAdd tip\nGST & Other Charges\n₹152.23\nTo Pay\n₹2441\n"
        )
        split_draft = parse_bill_text_to_draft(split_md)
        self.assertEqual(split_draft["merchant"], "Scanned Bill")
        self.assertEqual(split_draft["stated_subtotal_paise"], 218500)
        self.assertEqual(split_draft["stated_total_paise"], 244100)
        self.assertEqual(sum(f["amount_paise"] for f in split_draft["fees"]), 25618)

        # Raw non-ZIP binary garbage must be rejected cleanly (never become merchant name)
        self.assertEqual(sc._extract_text_from_doc_ai_blob(b"\x89\x00\xff\xfe\x01\x02garbage", "application/octet-stream"), "")

    def test_voice_chat_live_loop_and_guards(self):
        # Empty audio speech -> neutral NO_SPEECH / RETRY
        with patch.object(
            app_module,
            "transcribe_speech_saaras",
            AsyncMock(return_value={"transcript": "   ", "language_code": "en-IN", "model": "saaras:v4"}),
        ):
            r_empty = _request(
                "POST",
                "/api/voice/chat",
                files={"audio": ("quiet.webm", b"fake-audio", "audio/webm")},
                data={"merchant": "Swiggy", "total_paise": "68600", "language_code": "hi-IN"},
            )
            self.assertEqual(r_empty.status_code, 200)
            self.assertEqual(r_empty.json()["status"], "NO_SPEECH")
            self.assertEqual(r_empty.json()["decision"], "RETRY")

        # Full grounded round trip: Saaras -> 105B -> Bulbul
        mock_stt = AsyncMock(return_value={"transcript": "Is tip removable?", "language_code": "en-IN", "model": "saaras:v4"})
        mock_ask = AsyncMock(
            return_value={
                "answer": "Yes, the Rs 50 tip is optional and can be unchecked before paying.",
                "grounded_in_cart": True,
                "model": "sarvam-105b",
                "language_code": "hi-IN",
                "backup_key_used": False,
            }
        )
        mock_tts = AsyncMock(
            return_value={
                "audio_base64": FAKE_WAV_B64,
                "mime_type": "audio/wav",
                "model": "bulbul:v4-flash",
                "speaker": "shubh_enhi_ads",
                "fallback_used": False,
            }
        )
        with patch.object(app_module, "transcribe_speech_saaras", mock_stt), patch.object(
            app_module, "ask_rukpay_with_105b", mock_ask
        ), patch.object(app_module, "synthesize_speech_bulbul", mock_tts):
            r_ok = _request(
                "POST",
                "/api/voice/chat",
                files={"audio": ("turn.webm", b"fake-audio-bytes", "audio/webm")},
                data={
                    "merchant": "Swiggy",
                    "subtotal_paise": "50500",
                    "total_paise": "68600",
                    "fees_json": '[{"label":"Tip","amount_paise":5000,"category":"optional_addon","selection_state":"default_selected","selected":true,"removable":true}]',
                    "history_json": '[{"role":"user","content":"Hi"},{"role":"assistant","content":"Hello"}]',
                    "language_code": "hi-IN",
                    "include_audio": "true",
                },
            )
            self.assertEqual(r_ok.status_code, 200)
            body = r_ok.json()
            self.assertEqual(body["status"], "OK")
            self.assertEqual(body["transcript"], "Is tip removable?")
            self.assertTrue(body["grounded_in_cart"])
            self.assertEqual(body["audio"]["audio_base64"], FAKE_WAV_B64)
            self.assertIn("timings_ms", body)
            self.assertEqual(mock_ask.call_args.kwargs["breakdown"]["total_before_paise"], 68600)
            self.assertEqual(len(mock_ask.call_args.kwargs["history"]), 2)

        # Invalid MIME rejected with 400
        r_mime = _request(
            "POST",
            "/api/voice/chat",
            files={"audio": ("bad.txt", b"hello", "text/plain")},
            data={"language_code": "en-IN"},
        )
        self.assertEqual(r_mime.status_code, 400)

        # Invalid fees_json rejected with 400
        r_json = _request(
            "POST",
            "/api/voice/chat",
            files={"audio": ("turn.webm", b"fake-audio", "audio/webm")},
            data={"fees_json": "{broken", "language_code": "en-IN"},
        )
        self.assertEqual(r_json.status_code, 400)

        # Null price/qty/amount from merchant DOM (e.g. Myntra) normalize cleanly instead of 400
        with patch.object(app_module, "transcribe_speech_saaras", mock_stt), patch.object(
            app_module, "ask_rukpay_with_105b", mock_ask
        ), patch.object(app_module, "synthesize_speech_bulbul", mock_tts):
            r_null = _request(
                "POST",
                "/api/voice/chat",
                files={"audio": ("turn.webm", b"fake-audio", "audio/webm")},
                data={
                    "merchant": "Myntra",
                    "total_paise": "326900",
                    "items_json": '[{"name":"Watch","price":null,"qty":null}]',
                    "fees_json": '[{"label":"Platform Fee","amount":null,"amount_paise":0}]',
                    "language_code": "en-IN",
                },
            )
            self.assertEqual(r_null.status_code, 200)

    def test_voice_auto_lang_actions_tone_and_stream(self):
        import json as _json
        import sarvam_client as sc
        from billing import compute_checkout_breakdown

        # 1. Language normalization
        self.assertEqual(sc.resolve_detected_language("or-IN", "hi-IN"), "od-IN")
        self.assertEqual(sc.resolve_detected_language("mr", "hi-IN"), "mr-IN")
        self.assertEqual(sc.resolve_detected_language("unknown", "ta-IN"), "ta-IN")

        # 2. Safe confirm-gated action detection
        bd = compute_checkout_breakdown(
            merchant="Swiggy",
            items=[{"name": "Meal", "price": 2185, "qty": 1}],
            fees=[
                {"label": "Rain surge fee", "amount": 103.95, "category": "required_charge", "removable": False},
                {"label": "GST & Other Charges", "amount": 152.23, "category": "tax", "removable": False},
            ],
            stated_total_paise=244100,
        )
        self.assertEqual(sc.detect_voice_action("Marathi madhe sang", bd)["target_language_code"], "mr-IN")
        self.assertEqual(sc.detect_voice_action("मराठीमध्ये सांग", bd)["target_language_code"], "mr-IN")
        self.assertEqual(sc.detect_voice_action("Pause this for 30 min", bd)["duration_ms"], 1800000)
        self.assertEqual(sc.detect_voice_action("थांबवा", bd)["type"], "PAUSE_CART")
        self.assertEqual(sc.detect_voice_action("रुको 2 घंटे", bd)["duration_ms"], 7200000)
        self.assertEqual(sc.detect_voice_action("Show me the surge fee", bd)["type"], "SHOW_FEE_ROW")
        self.assertEqual(sc.detect_voice_action("Surge fee dikhao", bd)["type"], "SHOW_FEE_ROW")
        bud_act = sc.detect_voice_action("Is this under my budget 1500?", bd)
        self.assertEqual(bud_act["type"], "CHECK_BUDGET")
        self.assertFalse(bud_act["fits"])
        self.assertEqual(bud_act["delta_paise"], -94100)
        self.assertEqual(sc.detect_voice_action("1500 ka budget hai", bd)["delta_paise"], -94100)
        self.assertEqual(sc.detect_voice_action("बजेट १५००", bd)["delta_paise"], -94100)

        # 3. Progressive NDJSON stream emits stt -> answer -> audio with auto language + confess tone
        mock_stt = AsyncMock(return_value={"transcript": "Marathi madhe fees sang", "language_code": "mr-IN", "model": "saaras:v4"})
        mock_ask = AsyncMock(
            return_value={
                "answer": "Tumche ekun bill Rs 2,441 aahe.",
                "grounded_in_cart": True,
                "model": "sarvam-105b",
                "language_code": "mr-IN",
                "tone": "confess",
                "action": {"type": "TRANSLATE_BREAKDOWN", "target_language_code": "mr-IN", "label": "Switch to Marathi"},
                "backup_key_used": False,
            }
        )
        mock_tts = AsyncMock(
            return_value={
                "audio_base64": FAKE_WAV_B64,
                "mime_type": "audio/wav",
                "model": "bulbul:v4-flash",
                "speaker": "nilesh_mr_conversation",
                "fallback_used": False,
            }
        )
        with patch.object(app_module, "transcribe_speech_saaras", mock_stt), patch.object(
            app_module, "ask_rukpay_with_105b", mock_ask
        ), patch.object(app_module, "synthesize_speech_bulbul", mock_tts):
            r = _request(
                "POST",
                "/api/voice/chat/stream",
                files={"audio": ("turn.webm", b"fake-audio-bytes", "audio/webm")},
                data={
                    "merchant": "Swiggy",
                    "total_paise": "244100",
                    "language_code": "auto",
                    "auto_language": "true",
                    "tone": "confess",
                    "include_audio": "true",
                },
            )
            self.assertEqual(r.status_code, 200)
            events = [_json.loads(line) for line in r.text.strip().splitlines() if line.strip()]
            self.assertEqual([e["event"] for e in events], ["stt", "answer", "audio"])
            self.assertEqual(events[0]["detected_language"], "mr-IN")
            self.assertTrue(events[0]["auto_switched"])
            self.assertEqual(mock_ask.call_args.kwargs["language_code"], "mr-IN")
            self.assertEqual(mock_ask.call_args.kwargs["tone"], "confess")
            self.assertEqual(mock_tts.call_args.kwargs["language_code"], "mr-IN")
            self.assertEqual(events[1]["action"]["type"], "TRANSLATE_BREAKDOWN")
            self.assertEqual(events[2]["audio"]["audio_base64"], FAKE_WAV_B64)

        # 4. Empty speech emits no_speech event and stops
        with patch.object(
            app_module,
            "transcribe_speech_saaras",
            AsyncMock(return_value={"transcript": "", "language_code": "en-IN", "model": "saaras:v4"}),
        ):
            r_ns = _request(
                "POST",
                "/api/voice/chat/stream",
                files={"audio": ("quiet.webm", b"fake-audio", "audio/webm")},
                data={"language_code": "auto"},
            )
            self.assertEqual(r_ns.status_code, 200)
            evs = [_json.loads(line) for line in r_ns.text.strip().splitlines() if line.strip()]
            self.assertEqual(len(evs), 1)
            self.assertEqual(evs[0]["event"], "no_speech")

    def test_doc_ai_html_flipkart_and_myntra_bills(self):
        from billing import parse_bill_text_to_draft
        from sarvam_client import _strip_html_tags

        html = "<table><tr><td>Item Total</td><td>₹465</td></tr><tr><td>Platform Fee</td><td>₹12</td></tr><tr><td>To Pay</td><td>₹477</td></tr></table>"
        d1 = parse_bill_text_to_draft(_strip_html_tags(html))
        self.assertEqual(d1["stated_subtotal_paise"], 46500)
        self.assertEqual(d1["stated_total_paise"], 47700)
        self.assertTrue(d1["arithmetic_ok"])
        self.assertEqual(d1["breakdown"]["unclassified_diff_paise"], 0)

        fk = (
            "Deliver to: Flat no. 202, Pune\n412308\n4.3 (470)\n"
            "Sportzone Thermal Set\nSize: 85\n~~₹999~~ ₹632\n"
            "Selling price\n₹632\nFees\n₹10\nTotal Amount\n₹642"
        )
        d2 = parse_bill_text_to_draft(fk)
        self.assertEqual(d2["stated_subtotal_paise"], 63200)
        self.assertEqual(d2["stated_total_paise"], 64200)
        self.assertEqual(d2["fees"][0]["amount_paise"], 1000)
        self.assertTrue(d2["arithmetic_ok"])

        my = "Total MRP | ₹9,090\nDiscount on MRP | -₹5,821\nPlatform Fee Know More | ₹0\nTotal Amount | ₹3,269"
        d3 = parse_bill_text_to_draft(my)
        self.assertEqual(d3["stated_subtotal_paise"], 909000)
        self.assertEqual(d3["stated_total_paise"], 326900)
        self.assertEqual(d3["breakdown"]["discounts_paise"], 582100)
        self.assertTrue(d3["arithmetic_ok"])

    def test_download_extension_zip(self):
        import io
        import zipfile

        r = _request("GET", "/download/extension")
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.headers.get("content-type"), "application/zip")
        with zipfile.ZipFile(io.BytesIO(r.content)) as zf:
            names = zf.namelist()
            self.assertIn("RukPay-Extension/manifest.json", names)
            self.assertIn("RukPay-Extension/sidepanel.html", names)
            self.assertFalse(any(".env" in n for n in names))
            self.assertNotIn("RukPay-Extension/icons/wordmark-dark.png", names)


if __name__ == "__main__":
    unittest.main()
