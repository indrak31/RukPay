# Sarvam AI Integrations (All 11 Products — RukPay v0.5.0)

> Last updated: **2026-12-26**  
> **Honest status rule:** Fallback models (e.g. `mayura:v1` behind `sarvam-translate:v1`, or `bulbul:v3` behind `bulbul:v4-flash`) are counted as **one product**. Mocked tests never count as live verification.

| # | Product | Official API / Model | Backend Module | User-Facing Feature | Env Vars | Status |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | **Sarvam 105B** | `POST /v2/chat/completions` (`sarvam-105b`) | `backend/sarvam_client.py` | Bill explanation, Defend Your Cart, Ask RukPay | `SARVAM_API_KEY` | `MOCK-TESTED` |
| 2 | **Saaras** | `POST /speech-to-text` (`saaras:v4`, `mode=codemix`) | `backend/sarvam_client.py` | Voice defense & Hinglish transcription (`NO_SPEECH` on silence) | `SARVAM_API_KEY` | `MOCK-TESTED` |
| 3 | **Bulbul** | `POST /text-to-speech` (`bulbul:v4-flash`, fallback `bulbul:v3`) | `backend/sarvam_client.py` | Spoken alerts & replies (Play / Replay / Stop / Mute) | `SARVAM_API_KEY` | `MOCK-TESTED` |
| 4 | **Mayura / Sarvam Translate** *(1 product)* | `POST /translate` (`sarvam-translate:v1`, fallback `mayura:v1`) | `backend/sarvam_client.py` | Number-locked bill translation across 10 Indian languages | `SARVAM_API_KEY` | `MOCK-TESTED` |
| 5 | **Document AI** | `POST /doc-ai/v1/job/parse` → `/status` → `/results` | `backend/sarvam_client.py`, `backend/billing.py` | **Scan Any Bill** (screenshots, receipts, PDFs; zero retention) | `SARVAM_API_KEY` | `MOCK-TESTED` |
| 6 | **Sarvam Prism** | `POST /v2/systemone` (`sarvam-prism`) | `backend/services/sarvam_prism.py` | **Decision Engine** (`noul`/`choice`/`score` probabilities + 105B explanation) | `SARVAM_API_KEY`, `SARVAM_PRISM_MODEL` | `MOCK-TESTED` |
| 7 | **Token Factory** | `POST /v2/chat/completions` (`gemma4` multimodal base64) | `backend/services/token_factory.py` | **Second Opinion** bill verification & Document AI field diff | `SARVAM_API_KEY`, `SARVAM_TOKEN_FACTORY_MODEL` | `MOCK-TESTED` |
| 8 | **Dictate** | `POST /v2/dictate` (uses `or-IN` for Odia) | `backend/services/dictate.py` | **Plan → Shopping List** voice planning & budget proposal (confirm-required) | `SARVAM_API_KEY`, `SARVAM_DICTATE_MODEL` | `MOCK-TESTED` |
| 9 | **Voice Agents (Samvaad)** | `https://apps.sarvam.ai/api/analytics/v1/...` + HTTPS tools | `backend/services/voice_agents.py` | **Voice → Talk to RukPay** isolated bearer session & 5 read-only HTTPS tools | `SAMVAAD_API_KEY`, `SAMVAAD_ORG_ID`, `SAMVAAD_WORKSPACE_ID`, `SAMVAAD_APP_ID` | `BLOCKED BY ACCESS` *(tools & session auth mock-tested)* |
| 10 | **Content Studio** | `POST /dubbing/jobs` → `PUT upload_url` → `/start` → `/live-status` → `/export-status` | `backend/services/content_studio.py` | **Insights → Weekly Recap** (preview free; opt-in paid dubbing, `voice_cloning=false`) | `SARVAM_API_KEY` | `MOCK-TESTED` |
| 11 | **Cowork (Managed Agents)** | `POST https://chat.sarvamclaw.sarvam.ai/v1/responses` (`X-Panja-Origin: managed_agents`) | `backend/services/cowork.py` | **Insights → Savings Analyst** aggregate weekly plan + cancel | `SARVAM_API_KEY`, `SARVAM_COWORK_AGENT_ID` | `BLOCKED BY ACCESS` *(consent, tool outputs & cancel mock-tested)* |

## Opt-In Verification CLI (Zero Spend by Default)

```bash
# Dry run (all 11 statuses)
backend/.venv/bin/python backend/verify_integrations.py

# Single product live check (requires authorization / consumes credits)
RUN_LIVE_SARVAM_TESTS=1 backend/.venv/bin/python backend/verify_integrations.py --product prism
```
