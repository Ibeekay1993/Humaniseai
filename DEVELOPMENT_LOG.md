# Development Log — Humanize Workspace

## 2026-12-30 — Initial Investigation & MVP Build

### Phase 0: Reverse-Engineering Investigation (`research/`)
- **Live Browser Inspection:** Captured desktop & mobile UI state of `https://www.humanizeai.pro/` (AI Humanizer) and `https://www.humanizeai.pro/paraphrasing-tool` (7-mode Paraphraser). Screenshots saved to `research/screenshots/`.
- **REA 7.2.0 Verification:** Global Node `v24.16.0` was rejected by `rea-agents@7.2.0`. Downloaded portable Node `v24.24.0` to scratch storage and ran unmodified `rea-agents@7.2.0 list-browser-targets` (`research/rea-targets.json`). Headless Chrome encountered `Attention Required! | Cloudflare`, so bundle analysis was halted respectfully without bypassing bot verification.
- **Documents Produced:** `research/00_EXECUTIVE_SUMMARY.md` through `research/10_GAPS_AND_UNKNOWNS.md`.

### Phase 1: Project Foundation & Supabase Backend
- **Frontend scaffold:** `package.json`, `vite.config.ts`, `tsconfig.json`, `vitest.config.ts`, `tailwind.config.js`, `postcss.config.js`, `index.html`, `.env.example`, `netlify.toml`, `vercel.json`.
- **Database migration:** `supabase/migrations/20261230000001_initial_schema.sql`
  - Tables: `profiles`, `user_preferences`, `writing_projects`, `processing_jobs`, `processing_results`, `usage_balances`, `usage_transactions`.
  - Enabled RLS on all user-owned tables with owner-only policies; zero direct client mutations on usage tables.
  - Added atomic `SECURITY DEFINER` RPCs (`reserve_usage_words`, `settle_usage_words`, `release_usage_words`) locked with `SELECT ... FOR UPDATE` and guarded by idempotency keys.
  - Configured private `documents` storage bucket with owner-folder RLS policies.
- **Edge Functions:**
  - `supabase/functions/humanize-text/index.ts`
  - `supabase/functions/paraphrase-text/index.ts`
  - `supabase/functions/get-usage/index.ts`
  - `supabase/functions/save-writing/index.ts`
  - `supabase/functions/get-writing-history/index.ts`
  - Shared modules under `supabase/functions/_shared/` (`ai-provider.ts`, `auth.ts`, `cors.ts`, `prompts.ts`, `validation.ts`).

### Phase 2: Frontend Application
- Original light/dark design system (`src/styles/globals.css`, `src/components/shared/BrandLogo.tsx`).
- Shared editor (`src/components/editor/SplitTextEditor.tsx`) with live word/char counts, `.txt`/`.md` upload, paste, clear, interactive word-level diff/compare, copy, download (`.txt`/`.md`), regenerate, and save-to-history.
- AI Humanizer (`src/features/humanizer/HumanizerWorkspace.tsx` + `CustomStyleModal.tsx`): Custom style voice modal (1,200 words), Rewrite level slider (`Quality`/`Balanced`/`Max`), Writing level selector (5 levels), Tone selector (7 tones), Language selector (8 languages).
- Seven-Mode Paraphraser (`src/features/paraphraser/ParaphraserWorkspace.tsx`): `Standard`, `Academic`, `Formal`, `Simple`, `Flowing`, `Expand`, `Shorten` (responsive mobile dropdown).
- Full routes: `/`, `/humanizer`, `/paraphraser`, `/login`, `/signup`, `/reset-password`, `/dashboard`, `/history`, `/settings`.
- Zero fake AI responses or simulated delays; explicitly informs user when Supabase env vars or server `AI_API_KEY` are not yet set.

### Phase 3: Mission 03 Upgrade (No 1,500-word cap, Groq/Modal, Local API & AI Detector)
- **Research added:** `research/11_PRODUCT_GAP_ANALYSIS.md` (concrete findings from uploaded Turnitin report `trn:oid:::16208:435758187`, 2,684-word nursing case study) and `research/12_COMPETITOR_DETECTORS_AND_HUMANIZERS.md` (GPTZero v2, Originality.ai v1, Copyleaks v2, Turnitin 20% threshold, Undetectable AI, StealthWriter, QuillBot, Groq, Modal).
- **Removed 1,500-word hard cap:** Raised safety cap to 50,000 words with automatic paragraph chunking (~950 words/chunk) in `server/index.mjs`, `src/lib/validation/schemas.ts`, and `supabase/functions/_shared/validation.ts`.
- **Local Full-Stack Backend (`server/index.mjs` on `127.0.0.1:8787`, proxied by Vite `/api/*`):**
  - Supports **Groq**, **Modal.com Gateway**, OpenAI, Anthropic, Gemini, and OpenAI-compatible URLs with secrets saved strictly server-side in `.env.local`.
  - Real **PDF / DOCX / TXT / MD** extraction via `pdf-parse` + `mammoth`.
  - Separate, non-averaged AI detector adapters: **GPTZero**, **Originality.ai**, **Copyleaks**, and **Modal Custom Detector** (never fabricates scores).
  - Local JSON history store when Supabase is unset.
- **Zero-API Document Analyzer (`server/document-analyzer.mjs`):** Qualifying prose vs excluded cover/tables/references, readability/burstiness/passive voice, formulaic phrases, repeated openers, duplicate/typo flags (`"any anything"`, `"human boy"`), and citation↔reference cross-matching.
- **Modal.com Blueprint (`modal_app.py`):** Ready-to-deploy FastAPI gateway proxying Groq via Modal Secret `GROQ_API_KEY` plus `/detect` template for self-hosted Hugging Face detectors.
- **New UI Pages:** `/detector` (`DetectorPage.tsx` with passage highlight viewer, click-to-Humanize/Paraphrase, and printable PDF report) and upgraded `/settings` (`Providers & Settings` panel with Test Connection).

### Phase 4: Modal.com Deployment (`humanize-workspace-api`)
- Deployed brand-new standalone Modal app **`humanize-workspace-api`** under `ibeekay1993/main` (leaving `clipz-stream` and `ronsberger-ai` untouched).
  - Dashboard: `https://modal.com/apps/ibeekay1993/main/deployed/humanize-workspace-api`
  - Live URL: `https://ibeekay1993--humanize-workspace-api-fastapi-app.us-east.modal.run`
  - New Modal secret: `humanize-workspace-secrets` (`PROXY_TOKEN` set; ready for `GROQ_API_KEY`).
  - Persistent Modal Volume: `humanize-workspace-models` (caches Hugging Face model weights across scale-to-zero cold starts).
  - GPU AI Detector (`RadarDetector`, T4 GPU, `scaledown_window=120`): **`TrustSafeAI/RADAR-Vicuna-7B`**.
  - Verified live via `POST http://127.0.0.1:8787/api/detect` (`providers: ["modal"]`): returned `status: "ok"`, `aiProbability: 0.9951`, and real sentence-level scores (`0.9991`, `0.9609`, `0.9992`) on the nursing case study excerpt.
  - Wired `MODAL_BASE_URL` and `MODAL_TOKEN` into local `.env.local` (server-side only).
  - Upgraded `/detector` (`DetectorPage.tsx`) to toggle directly between **Modal RADAR Detector sentence highlights** and **Local Stylistic Signals**.

### Remaining External Steps Before Production
1. Create a new Supabase project and set `VITE_SUPABASE_URL` + `VITE_SUPABASE_PUBLISHABLE_KEY` in `.env`.
2. Push migration (`supabase db push`) and deploy Edge Functions (`supabase functions deploy`).
3. Set server-side secrets: `supabase secrets set AI_PROVIDER=openai AI_API_KEY=... AI_MODEL=...`.
4. Add server-side `.docx`/`.pdf` text extraction handler for the private `documents` Storage bucket (Milestone M6).
5. Execute live two-user RLS isolation tests, 300-word academic humanization test, and 7-mode identical-input paraphrase comparison.
6. Optionally run `rea analyze-web-bundle` locally from a normal non-headless Chrome session for static JS route evidence.
