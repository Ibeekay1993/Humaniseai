# 14 — Turnitin AI Detection Engineering (Published Architecture vs. Our Open-Weights Pipeline)

**Date:** 2026-12-30  
**Scope:** Engineering analysis of how Turnitin's AI writing detector works based strictly on Turnitin's published guidance, whitepapers, and peer-reviewed evaluations (NOT private weights or proprietary leaked source).

## 1. Turnitin's Published Pipeline Architecture
1. **Qualifying Prose Filter:**
   - Excludes non-prose structures that distort statistical predictability: cover pages, headers/footers, bullet lists, tables, code blocks, and reference/bibliography sections.
   - Enforces a **300-word minimum** of qualifying long-form prose.
   - The final headline `%` measures the **proportion of qualifying prose words flagged**, NOT the total file word count.
2. **Overlapping Sliding Windows (Not Isolated Sentences):**
   - Splits qualifying prose into contextual windows of roughly **250–300 words**, advancing across the document in **overlapping strides**.
   - Scoring windows instead of isolated 10-word sentences preserves syntactic rhythm, cross-sentence transitions, and discourse coherence, drastically cutting noise.
3. **Two-Stage Transformer Classifiers (`AIW-2` + `AIR-1`):**
   - **`AIW-2`:** Fine-tuned transformer estimating whether each overlapping segment exhibits statistical signatures of modern LLM-generated text.
   - **`AIR-1`:** Secondary classifier trained specifically to detect **AI-generated + AI-paraphrased ("humanized") text**, evaluated where `AIW-2` already detects baseline indicators.
4. **Probability Aggregation & `<20%` Suppression (`*%`):**
   - Maps overlapping window probabilities back onto individual sentences/spans.
   - Targets **<1% document-level false-positive rate (FPR)**.
   - Suppresses exact numeric scores and highlights below **20%**, displaying `*%` instead because low-bracket predictions carry disproportionately higher false-positive risk.

## 2. How Our Free Open-Weights Pipeline Mirrors That Engineering
| Engineering Principle | Turnitin (Proprietary) | Humanize Workspace (`modal_app.py` + `server/index.mjs`) |
| --- | --- | --- |
| Qualifying prose filter | Excludes cover, tables, lists, references | Automatically filters cover metadata, tables/figures, and References/Bibliography before scoring |
| Contextual windowing | Overlapping ~250–300w windows | **Overlapping ~200w sliding windows** (stride 2 sentences), weighted back to each sentence |
| Paraphrase-resilient classifier | `AIW-2` + `AIR-1` (closed) | **`TrustSafeAI/RADAR-Vicuna-7B`** (open-weights adversarially trained RoBERTa-large against paraphrasing) on Modal T4 GPU |
| Headline score metric | % of qualifying prose words flagged | Computes **both** `flaggedWordsPercent` (% of qualifying prose words >= 65%) **and** raw mean probability |
| Low-score caution | Suppresses `<20%` as `*%` | Flags `<20%` as low-signal caution band while honestly keeping raw estimate visible |
| Independent verification | Closed | Paired with **Zero-API diagnostics** (readability, burstiness, citations, proofreading) |
| Post-rewrite integrity | N/A (detector only) | **Automatic Citation & Number Integrity Guard** verifying every `(Author, Year)` and clinical number survived rewriting |

## 3. Honest Model Quality Comparison
- **Rewriting currently active:** `openai/gpt-oss-120b` via **Modal → Groq free tier** — one of the strongest free open-weights 120B MoE models available (with automatic fallback to `llama-3.3-70b-versatile` and `llama-3.1-8b-instant`).
- **Stronger paid frontier alternatives (switchable in 1 dropdown in `/settings`):** Anthropic `Claude Sonnet` or OpenAI `GPT-4.1` / `GPT-5` produce noticeably more nuanced prose on dense academic writing when you choose to bring a paid API key.
- **Detection note:** General LLMs (GPT/Groq) are unreliable AI detectors. Dedicated fine-tuned classifiers (`RADAR`, `DeBERTa-v3`, `GPTZero`, `Copyleaks`, `Originality.ai`) are the right engineering tool.
