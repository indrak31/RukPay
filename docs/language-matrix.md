# RukPay Language Verification Matrix

> Last updated: **2026-12-26**  
> Note: **Sarvam Translate (`sarvam-translate:v1`)** and **Mayura (`mayura:v1`)** are treated as **one product** (translation) in the hackathon submission.  
> Default CI and local automated tests run without API credentials and do **not** establish live provider quality. Live verification and native-speaker human review are tracked separately below.

The local 0.3.1 run exercised mocked Bulbul request routing and WAV handling for all 11 locales. English transcription, Hindi audit and Tamil translation used separate mocked responses. See the [review](review.md).

## Configured Locales (11 total)

| Locale | Language | Primary Bulbul Persona (`bulbul:v4-flash`) | Fallback Persona (`bulbul:v3`) | Mocked Backend Test | Live API Verification (Current Branch) | Native Human Review |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `en-IN` | English (India) | `shubh_en_ads` | `shubh` | Automated (`test_api.py` / `test_billing.py`) | Pending re-run on v0.3.1 | Pending |
| `hi-IN` | Hindi / Hinglish | `shubh_enhi_ads` | `shubh` | Automated (`test_api.py` / `test_billing.py`) | Pending re-run on v0.3.1 | Pending |
| `ta-IN` | Tamil | `arun_ta_customer` | `kavya` | Automated (`test_api.py` fallback check) | Pending re-run on v0.3.1 | Pending |
| `mr-IN` | Marathi | `nilesh_mr_conversation` | `shubh` | Mock Bulbul request and WAV | Pending re-run on v0.3.1 | Pending |
| `bn-IN` | Bengali | `roopa_bn_conversational` | `roopa` | Mock Bulbul request and WAV | Pending re-run on v0.3.1 | Pending |
| `te-IN` | Telugu | `pooja_te_conversation` | `pooja` | Mock Bulbul request and WAV | Pending re-run on v0.3.1 | Pending |
| `gu-IN` | Gujarati | `pooja_gu_conversational` | `ratan` | Mock Bulbul request and WAV | Pending re-run on v0.3.1 | Pending |
| `kn-IN` | Kannada | `chaitra_kn_conversation` | `shubh` | Mock Bulbul request and WAV | Pending re-run on v0.3.1 | Pending |
| `ml-IN` | Malayalam | `anagha_ml_companion` | `pooja` | Mock Bulbul request and WAV | Pending re-run on v0.3.1 | Pending |
| `pa-IN` | Punjabi | `anand_pa_conversation` | `mani` | Mock Bulbul request and WAV | Pending re-run on v0.3.1 | Pending |
| `od-IN` | Odia | `subhashree_or_customer` | `ritu` | Mock Bulbul request and WAV | Pending re-run on v0.3.1 | Pending |

## Prior Notes From Earlier Commits (Not Re-Verified Here)

- The repository README prior to v0.3.1 reported `sarvam-translate:v1` (`mode: formal`) as preferred over `mayura:v1` because earlier testing noted mistranslations of *"Pre-ticked tip"* in `kn-IN`, `ml-IN`, `pa-IN`, and `od-IN`.
- Re-verification of all 11 locales on v0.3.1 requires server-side `SARVAM_API_KEY` approval and is **pending**.

## API-Specific Language Code Notes

- **Translate / Bulbul TTS / Saaras REST**: Odia uses **`od-IN`**.
- **Dictate (`POST /v2/dictate`)**: Odia uses **`or-IN`** (automatically normalized by `backend/core/privacy.py:normalize_odia_code()`). All other target Indian locales (`hi-IN`, `mr-IN`, `ta-IN`, `te-IN`, `bn-IN`, `gu-IN`, `kn-IN`, `ml-IN`, `pa-IN`, `en-IN`) match across products.

## How to Verify Live (Opt-In, Consumes API Credits)

```bash
# Runs the ₹465 launch fixture (₹646 before / ₹75 optional / ₹106 remaining / ₹571 after)
RUN_LIVE_SARVAM_TESTS=1 python backend/test_sarvam.py

# Checks Translate + numeric amount preservation + Bulbul WAV across all 11 locales
RUN_LIVE_SARVAM_TESTS=1 python backend/test_sarvam.py --languages
```

Assertions fail automatically if:
- `sarvam-105b` returns malformed JSON or invalid schema fields
- `bulbul` returns invalid WAV bytes (fails RIFF/WAVE header check)
- `saaras:v4` returns an empty transcript
- `sarvam-translate:v1` / `mayura:v1` returns empty text or drops numeric rupee amounts
