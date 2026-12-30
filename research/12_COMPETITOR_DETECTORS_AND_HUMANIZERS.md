# 12 — Competitor Landscape: AI Humanizers, Detectors, Groq & Modal

**Date:** 2026-12-30

## A. How Leading AI Detectors Work & Their Official APIs
| Provider | Endpoint | What It Returns | Key Notes |
| --- | --- | --- | --- |
| **GPTZero** | `POST https://api.gptzero.me/v2/predict/text` | `predicted_class`, `class_probabilities` (`human`/`ai`/`mixed`), `confidence_category`, `paragraphs[]` (`completely_generated_prob`), `sentences[]` (`generated_prob`, `perplexity`, `highlight_sentence_for_ai`) | Strongest paragraph + sentence-level granularity for highlight UIs. |
| **Originality.ai** | `POST https://api.originality.ai/api/v1/scan/ai` (header `X-OAI-API-KEY`) | `success`, `score: { ai, original }`, `credits_used`, `credits`, `id` | Simple REST auth; supports model versions and separate plagiarism/readability endpoints. |
| **Copyleaks** | `POST https://api.copyleaks.com/v2/writer-detector/{scanId}/check` (`Bearer` token) | `modelVersion`, `results[]` with `classification` (`1`=human, `2`=AI), `chars.starts/lengths`, `words` spans | Character/word span offsets map cleanly to inline editor highlights; enterprise LMS focus. |
| **Turnitin** | Institutional license / LTI 1.3 / authorized API only | Separate Similarity % vs AI Writing % (suppresses exact % and highlights below 20%, showing `*%` instead) | Explicit false-positive disclaimer; cannot be spoofed or accessed without institutional licensing. |

### Open Research Note on Reliability
Peer-reviewed studies (Weber-Wulff et al., 2023; Dalalah & Dalalah, 2023) demonstrate that **no AI detector is infallible**: false positives occur especially in formal academic prose and non-native English writing, and paraphrasing/obfuscation degrades recall. Therefore our platform treats every score as **an indicator for human review**, never proof of misconduct.

## B. How Humanizers & Paraphrasers Compare
| Tool | Core Mechanism | Strengths | Trade-offs |
| --- | --- | --- | --- |
| **HumanizeAI.pro** | Multi-control LLM rewriting (`Quality`/`Balanced`/`Max`, tone, writing level, custom voice sample) | Clean dual-pane UX, custom voice sample modal | Turnstile-gated, markets detector evasion claims |
| **Undetectable AI** | Heavy syntactic restructuring tuned to reduce low-perplexity patterns | Strong reduction in uniform machine cadence | Can occasionally introduce awkward phrasing or drift if unchecked |
| **StealthWriter** | Multi-mode generation (`Ghost`/`Ninja`-style variants) | Multiple output candidates per passage | Higher risk of altering precise technical/statistical claims |
| **QuillBot** | Classical/neural paraphrasing + grammar + modes | High meaning preservation, great post-edit controls | Standard synonym swaps rarely alter global statistical smoothness alone |

**Takeaway for Humanize Workspace:** Combine QuillBot-style **meaning & citation preservation**, HumanizeAI-style **voice/strength/tone controls**, and Turnitin/GPTZero-style **passage-level review** — with explicit clinical/academic integrity rules (never invent references or alter vital signs/statistics!).

## C. Groq + Modal.com Architecture (What Does & Doesn't Need AI)
- **What requires NO AI API key at all (runs 100% locally in Node):**
  - PDF/DOCX/TXT/MD text extraction & section segmentation (cover/table/references vs qualifying prose)
  - Readability metrics (Flesch Reading Ease, Flesch-Kincaid Grade)
  - Stylistic signals (sentence-length burstiness/variance, passive voice ratio, repetitive sentence openers, cliché/transition phrase density)
  - Proofreading & citation audit (duplicate consecutive words like `"any anything"`, common typos, in-text citation ↔ reference list matching, comma-style consistency, DOI/URL checks)
- **What requires an LLM (Groq directly OR Groq through Modal):**
  - **AI Humanizer** and **7-mode Paraphraser**
  - **Groq OpenAI-compatible API:** `base_url = https://api.groq.com/openai/v1`, model `llama-3.3-70b-versatile` (128k context, ultra-fast inference!) — works **directly** with a `GROQ_API_KEY` from `console.groq.com` OR **proxied through Modal** using the included `modal_app.py`.
- **What requires a trained classifier (Commercial API OR self-hosted Modal GPU):**
  - **AI Detection probability scores** (GPTZero, Copyleaks, Originality.ai, or a Hugging Face sequence-classification detector deployed on Modal GPU via `modal_app.py`).
