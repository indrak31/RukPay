# Sarvam AI Integrations

> Last updated: **2026-12-26**  
> **Honest counting rule:** Fallback models (e.g. `mayura:v1` behind `sarvam-translate:v1`, or `bulbul:v3` behind `bulbul:v4-flash`) are counted as **one product**, never separately. All default CI/local tests run with mocked responses and blank keys to prevent unintended API spend.

| # | Product | Endpoint / Model | Source Location | User-Facing Feature | Error Handling & Guards | Verification Status |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | **Sarvam 105B** | `POST /v2/chat/completions` (`sarvam-105b`, `reasoning_effort: none`) | `backend/sarvam_client.py` (`analyze_checkout_with_105b`, `judge_rebuttal_with_105b`, `ask_rukpay_with_105b`) | Checkout explanation, Defend Your Cart verdict (`ALLOW` / `SUGGESTED PAUSE`), **Ask RukPay** grounded Q&A | Strict JSON schema validation, HTTP `402/429` backup key failover, invented/altered paise amounts replaced by deterministic code copy | Tested with mocks (`test_api.py`). Live re-run requires `RUN_LIVE_SARVAM_TESTS=1`. |
| 2 | **Bulbul TTS** | `POST /text-to-speech` (`bulbul:v4-flash`, fallback `bulbul:v3`) | `backend/sarvam_client.py` (`synthesize_speech_bulbul`) | Spoken checkout alerts & defense replies with Play / Replay / Stop / Mute controls (auto-play OFF by default) | RIFF/WAVE header verification, `fallback_used` reported honestly, graceful audio failure message | Tested with mocks across all 11 locales. Live audio check opt-in. |
| 3 | **Saaras STT** | `POST /speech-to-text` (`saaras:v4`, `mode=codemix`) | `backend/sarvam_client.py` (`transcribe_speech_saaras`) | Voice defense & Hinglish/multilingual speech recognition | 8 MB upload cap, MIME allow-list, silence returns neutral `NO_SPEECH / RETRY` (never fake `FREEZE`), mic tracks stopped immediately | Tested with mocks. Hardware mic & live STT require user verification. |
| 4 | **Sarvam Translate / Mayura** *(1 product)* | `POST /translate` (`sarvam-translate:v1`, `mode: formal`, fallback `mayura:v1`) | `backend/sarvam_client.py` (`translate_with_sarvam`) + `backend/main.py` (`/api/translate`) | Fee breakdown & summary translation across 10 Indian languages | Strict numeric token order/multiplicity check — rejects translations that drop, replace, add, or swap rupee amounts (`HTTP 502`) | Tested with mocks (including mutated amount rejection). Live check opt-in. |
| 5 | **Document AI (Sarvam Vision)** | `POST /doc-ai/v1/job/parse` → poll `/status` → fetch `/results` or `/download-url` | `backend/sarvam_client.py` (`parse_document_with_sarvam_doc_ai`) + `backend/billing.py` (`parse_bill_text_to_draft`) | **Scan Any Bill** (screenshots, receipts, grocery/restaurant bills, PDFs) with deterministic arithmetic validation & uncertainty notes | Explicit `consent=true` gate, PNG/JPEG/WEBP/PDF allow-list, 10 MB limit, zero disk retention, manual entry fallback | Tested with mocks (`test_api.py`, `test_billing.py`). Live Vision job requires API credits/verification. |
| 6 | **Voice Agents (Samvaad)** | `https://apps.sarvam.ai/api/analytics/v1/{org}/{workspace}/{app}` | `backend/sarvam_client.py` (`get_samvaad_status`) | Optional workspace-gated hook reported via `/api/capabilities` | Never fakes live access; requires `SAMVAAD_API_KEY`, `SAMVAAD_ORG_ID`, `SAMVAAD_WORKSPACE_ID`, `SAMVAAD_APP_ID` | Config-gated; requires Samvaad workspace credentials. **Ask RukPay** uses Saaras v4 + 105B + Bulbul directly in the meantime. |

## Opt-In Live Verification

```bash
# Single-fixture live check (Sarvam 105B, Bulbul, Saaras, Translate)
RUN_LIVE_SARVAM_TESTS=1 python backend/test_sarvam.py

# All 11 locales Translate + amount preservation + Bulbul WAV check
RUN_LIVE_SARVAM_TESTS=1 python backend/test_sarvam.py --languages
```
