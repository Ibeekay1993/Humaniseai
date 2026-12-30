# 13 — Solvely.ai AI Humanizer Inspection & Comparison

**URL:** `https://solvely.ai/app/ai-humanizer` (`VERIFIED`, HTTP 200, read-only inspection, no sign-in or submission)  
**Investigation Date:** 2026-12-30

## Directly Observed Architecture & Stack (`VERIFIED`)
- **Framework:** Nuxt / Vue 3 (`<div id="__nuxt">`, `data-v-*` scoped CSS) + Tailwind CSS + CSS custom properties.
- **Visual Theme:** Pale ice-blue hero wash (`#f2f8ff` / `#f0f2f5`), primary blue `#007AFF`, dark navy `#060838` CTA, `Poppins` headings + `Inter` UI.
- **Key Layout Pattern — Embedded Vertical Tool Rail:** A `56px` left vertical icon rail inside the rounded workspace card unifying 9 tools (`AI Detector`, `AI Humanizer`, `Plagiarism Checker`, `Citation Generator`, `AI Paraphraser`, `AI Translator`, `AI Research`, `Word Counter`, `Grammar Checker`). On tablet/mobile it collapses into a horizontal scrollable strip, and on `<520px` mobile the split panes become a **2-tab switcher** (`Original text` | `Humanized result`).
- **Progressive Disclosure:** Initial empty view keeps only `Original text`, `Paste` / `Upload file` / `Try a sample`, word count, `Humanize`, and `Humanized result`. CSS reveals conditional/gated controls (`style-selector`, `check-grammar-switch`, `btn-clear`, `[data-history-root]`).
- **Detector-First Messaging:** Mobile displays a banner promising automatic pre-humanize scanning on paste; below the workspace sits a trust strip referencing ZeroGPT, GPTZero, Turnitin, and Originality.ai.

## Pricing / Free-Tier Limits (`VERIFIED` page copy)
- **Free tier:** **250 words** max, no sign-up required.
- **Pro (gated):** Unlimited words, document upload, Academic/Standard/Creative modes, study tools.

## Unknowns / Gated (`UNKNOWN`)
- Live rewriting backend model, post-submit result toolbar, live before/after AI score readout, and exact `Upload file` enforcement behind Pro/auth gate.

## How Humanize Workspace Improves on Both HumanizeAI.pro and Solvely.ai
| Area | HumanizeAI.pro | Solvely.ai | Humanize Workspace (Ours) |
| --- | --- | --- | --- |
| Color Identity | Cyan/teal (`#5cc8d4`) | Ice-blue (`#007AFF`) / navy | **Forest Emerald (`#059669`) + Warm Ivory (`#faf9f6`)** |
| Free Word Limit | Unlimited claim (Turnstile gated) | **250 words free** | **No 1,500-word cap** (auto-chunked, 520w chunks w/ 429 backoff) |
| Document Upload | Style modal `.txt/.docx/.pdf` | Pro-gated | **FREE PDF/DOCX/TXT/MD** extraction |
| AI Detection | Separate tool | Trust badges + Pro/gated | **FREE self-hosted Modal T4 GPU (`RADAR`) + Zero-API Diagnostics** |
| Rewrite → Check Loop | Separate nav page | Separate rail tab | **1-click `Check for AI` button** right in output toolbar |
| Proofreading & Citations | Separate tools | Separate rail tabs | **Built-in free tab suite** (catches typos, duplicate words, citation commas & unmatched refs) |
| Backend Control | Closed / proprietary | Closed / proprietary | **100% yours** (Modal + Groq `openai/gpt-oss-120b` + optional Supabase) |
