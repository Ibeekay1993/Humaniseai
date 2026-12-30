# 09 — MVP Implementation Specification

## Architecture Implemented
- **Frontend:** React 19, TypeScript, Vite 6, Tailwind CSS 3, Radix UI primitives (`shadcn/ui` style), React Router 7, TanStack Query 5, Zod 3.
- **Backend:** Supabase (Auth, PostgreSQL with RLS, Storage private bucket `documents`, 5 Edge Functions).
- **AI Processing:** Provider-independent server-side adapter (`supabase/functions/_shared/ai-provider.ts`) supporting `openai` (and OpenAI-compatible `AI_BASE_URL`), `anthropic`, and `gemini` via `AI_API_KEY`, `AI_PROVIDER`, `AI_MODEL`, `AI_BASE_URL` secrets.

## Database Tables (`supabase/migrations/20261230000001_initial_schema.sql`)
1. `profiles` — user profile and tier (`free`, `starter`, `pro`)
2. `user_preferences` — default rewrite/writing/tone/language, custom voice sample, retention
3. `writing_projects` — user-saved Humanizer & Paraphraser drafts
4. `processing_jobs` — idempotent job ledger (`reserved`, `processing`, `succeeded`, `failed`, `released`)
5. `processing_results` — optional persisted output snapshots
6. `usage_balances` — monthly word allowance, used & reserved words (server-mutated only)
7. `usage_transactions` — immutable audit ledger (`grant`, `reserve`, `settle`, `release`, `reset`)

## Atomic Usage RPCs (`service_role` only)
- `reserve_usage_words(...)` — locks user balance row with `SELECT ... FOR UPDATE`, handles monthly period rollover, enforces idempotency key uniqueness, rejects insufficient allowance.
- `settle_usage_words(...)` — deducts actual words and releases remainder after successful AI call.
- `release_usage_words(...)` — returns reserved words immediately on provider timeout or failure.

## Edge Functions (`supabase/functions/`)
- `humanize-text` (JWT required)
- `paraphrase-text` (JWT required)
- `get-usage` (JWT required)
- `save-writing` (JWT required)
- `get-writing-history` (JWT required)

## Acceptance Gates
1. `npm run typecheck` passes with 0 errors.
2. `npm test` passes (validation, word counting, diff, UI mode rendering).
3. `npm run build` succeeds cleanly.
4. Production connect checklist: apply migration to Supabase project, set Edge Function secrets (`AI_API_KEY`, `AI_PROVIDER`, `AI_MODEL`), deploy functions, configure `.env` (`VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`), run live two-user RLS isolation and 300-word academic quality tests.
