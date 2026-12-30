# 00 — Executive Summary

**Target:** `https://www.humanizeai.pro/` and `https://www.humanizeai.pro/paraphrasing-tool`  
**Investigation Date:** 2026-12-30  
**Scope:** MVP reconstruction of **AI Humanizer** and **Paraphrasing Tool** only (Detector, Plagiarism Checker, Grammar Checker, and Essay Writer are explicitly out of scope).  
**Independent Product Built:** `Humanize Workspace` (React + TypeScript + Vite + Tailwind CSS + Supabase).

## Investigation Methods Used
1. **Live Browser Inspection (`VERIFIED`):** Inspected both public pages visually and via DOM/accessibility state at desktop (`1440x900` / `1280x720`) and compact/mobile (`735x626` / `375x812`) viewports without signing in or bypassing anti-bot gates.
   - Screenshots captured:
     - `research/screenshots/01_humanizer_desktop_sample_input.png`
     - `research/screenshots/02_paraphraser_desktop_empty.png`
2. **REA 7.2.0 Execution (`VERIFIED`):**
   - System Node (`v24.16.0`) was rejected by `rea-agents@7.2.0`, which requires `Node >=22.23.4`, `>=24.22.1`, or `>=26.12.1`.
   - Portable Node `v24.24.0` was downloaded into scratch storage (without altering the global install) to execute unmodified `rea-agents@7.2.0 list-browser-targets` against a dedicated Chrome debugging profile (`research/rea-targets.json`).
   - Headless Chrome encountered `title: "Attention Required! | Cloudflare"` (`VERIFIED`), so deep bundle analysis (`analyze-web-bundle`) was halted cleanly to avoid interacting with or bypassing bot verification.

## Key Verified Findings
- **Framework:** Next.js App Router (`/_next/static/chunks/app/...`, CSS Modules, `next/font`, Radix UI, Lucide icons).
- **AI Humanizer (`/`):**
  - Dual-pane split editor with top toolbar containing: `Custom style` switch (`NEW` badge, modal accepts up to 1,200 words and `.txt/.docx/.pdf`), `Rewrite level` slider (`Quality`, `Balanced` [default], `Max`), `Writing level` selector (`Default`, `Easy to read`, `Fairly easy`, `Fairly difficult`, `Very difficult`), and `Tone` selector (`Free`, `Standard`, `Academic`, `Simple`, `Flowing`, `Informal`, `Formal`, `Expand`, `Shorten`).
  - Empty-state input actions: `Try a sample`, `Paste here`, `Upload file`.
  - Word counter only (`N words`), `Clear (X)` button when text is entered, and teal `Humanize AI` CTA.
  - Protected on submit by Cloudflare Turnstile (`challenges.cloudflare.com`) and footer states Google reCAPTCHA protection.
- **Paraphraser (`/paraphrasing-tool`):**
  - Dedicated 7-mode segmented tab bar: `Standard`, `Academic`, `Formal`, `Simple`, `Flowing`, `Expand`, `Shorten` (collapses to `Standard` + `More` dropdown on mobile).
  - No sliders, tone/writing-level dropdowns, or custom style toggle inside the workspace.
  - Empty-state input action: `Paste here` only; `Paraphrase` CTA.
  - Output pane is a `<div>` (supporting rich inline highlight rendering after processing).
  - FAQ states explicit limits: 200 words/request anonymous, 400 words/request free account, paid plans start at 5,000 words/month.

## Core Unknowns (Anti-Bot Gate / Server-Side)
- Proprietary server-side rewriting model, prompts, and backend API payload schemas (`UNKNOWN`).
- Live generated outputs, latency, and post-generation toolbar layout on both tools (`UNKNOWN` due to Turnstile/Cloudflare gate).
- Full unminified JS bundle map via REA `analyze-web-bundle` (`UNKNOWN` on headless Chrome; can be re-run locally from a normal non-headless Chrome session via `rea-agents@7.2.0`).

## Positioning Decision
Humanize Workspace reproduces the clean editorial dual-pane UX and distinct two-tool architecture independently, with **real Supabase Auth, RLS-isolated PostgreSQL, transactional word accounting, and provider-independent server-side AI orchestration** — without copying proprietary branding, assets, or unsupported "guaranteed detector evasion" claims.
