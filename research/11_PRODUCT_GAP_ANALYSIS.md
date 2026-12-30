# 11 — Product Gap Analysis (MVP → Academic Document Review & Writing Platform)

**Date:** 2026-12-30  
**Reference Submission:** `CASE STUDY ON HOMEOSTASIS AND ITS DISRUPTION IN NURSING PRACTICE (1).pdf`  
- Turnitin Submission ID: `trn:oid:::16208:435758187` (Redeemer's University, Dec 26, 2026)  
- Document stats: 13 submission pages (15-page report), **2,684 words**, 16,783 characters  
- Turnitin AI Overview: **65% detected as AI** (likely AI-generated or likely AI-generated and AI-revised; cyan highlights across Intro, Section 4, Section 4/5, Interventions, Critical Reflection, Conclusion)

## Real Issues Found in the Nursing Case Study (Our Concrete QA Target)
1. **Length exceeds old cap:** 2,684 words immediately broke our original **1,500-word** hard limit.
2. **File upload gap:** Document is `.docx`/`.pdf` (66.6 KB); our MVP previously only read `.txt`/`.md` in-browser.
3. **Zero-API proofreading findings our Document Review engine can catch immediately:**
   - Page 5 duplicated word: `"any anything higher can result in an emergency"`
   - Page 5 likely typo: `"Thermoregulation of a human boy depends on temperature receptors"` (`"boy"` → `"body"`)
   - In-text citation comma inconsistency: Page 4–5 `(Hall and Hall 2021; Waugh and Grant 2022)` (no comma) vs `(Hall and Hall, 2021; Waugh and Grant, 2022)` (comma)
   - Section exclusion accuracy: Cover page (p. 3), Figure 1 (p. 6), Table 1 (p. 7–8), and References (pp. 13–15) must be separated from **qualifying prose**, matching Turnitin's methodology.
4. **No live local execution path:** Running purely as a Vite SPA without `.env` left the Humanize/Paraphrase buttons unable to process text on `127.0.0.1:5173`.
5. **Missing AI Detection & Reporting modules:** No provider-independent detector adapters (`GPTZero`, `Copyleaks`, `Originality.ai`, `Modal Custom Detector`), no passage-level highlight viewer, no readability/style diagnostics, no citation↔reference verifier, no printable PDF report.

## Architectural Upgrades Implemented in Mission 03
| Gap | Previous State | Upgraded State |
| --- | --- | --- |
| Word limit | Hard-capped at `1,500` words | **Removed hard cap** (supports long documents via automatic paragraph chunking; configurable safety cap only) |
| Local execution on `127.0.0.1` | Required deployed Supabase | Added local API server (`server/index.mjs` on `127.0.0.1:8787`, proxied via Vite `/api/*`) while keeping Supabase migrations & Edge Functions intact |
| AI rewriting providers | Supabase Edge secrets only | **Groq** (`api.groq.com/openai/v1`), **Modal** (OpenAI-compatible custom URL + `modal_app.py`), **OpenAI**, **Anthropic**, **Gemini**, **Ollama** — configurable server-side via `/api/config` & Settings UI |
| File extraction | `.txt`/`.md` only | Real server-side extraction for **`.pdf`, `.docx`, `.txt`, `.md`** (`pdf-parse` + `mammoth`) |
| AI Detector | None | Provider-independent adapters for **GPTZero v2**, **Copyleaks v2**, **Originality.ai v1**, and **Modal Custom Detector** (never averaged, never fabricated; `"Provider not configured"` when unset) |
| Zero-API Document Review | None | Local NLP engine: qualifying-prose split, Flesch-Kincaid & Reading Ease, burstiness/variance, passive voice, repetitive openers, duplicate words, citation↔reference cross-check, typo heuristics, sentence-level stylistic signals (explicitly labeled *non-detector*) |
| Turnitin-style report | None | Dedicated `/detector` page with highlighted passage viewer, click-to-send passage to Humanizer/Paraphraser, printable/exportable PDF report (`window.print()` clean print layout) |
| Local history | Supabase-only | Works immediately via local JSON history store when Supabase is unset |

## Licensing & Honesty Boundaries
- We **do not** claim access to Turnitin's proprietary detector model or institutional repository (Turnitin Similarity/Originality require institutional licenses / API or LTI 1.3 agreements).
- We **never** fabricate AI probabilities, random highlights, or averaged "consensus AI %" across unrelated providers.
- We **preserve** Turnitin-like UX principles: qualifying prose vs excluded sections, passage-level highlights, explicit false-positive caution banner, and timestamped methodology notes.
