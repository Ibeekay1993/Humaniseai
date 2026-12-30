# 05 — Input / Output Tests

## Executed Test on Target Site
- **Test Input (Humanizer, 19 words):**
  `"Artificial intelligence has transformed how teams write and edit documents, yet automated drafts often sound repetitive and overly formal."`
- **Observed UI Change (`VERIFIED`):**
  - Counter updated from `"0 words"` → `"19 words"`.
  - Empty-state buttons disappeared; top-right `Clear (X)` button appeared.
  - `"Humanize AI"` switched from disabled → enabled.
- **Submit Result (`BLOCKED` / `UNKNOWN`):**
  - Clicking `"Humanize AI"` triggered Cloudflare Turnstile (`challenges.cloudflare.com`) bot verification. No bypass was attempted; output text, timing, and post-generation controls remain `UNKNOWN`.

## Untested Scenarios (Target Site)
Due to the Turnstile/Cloudflare gate on live submission, the 6 text categories (conversational, formal, academic, technical, long-form, citation-heavy) and the 7 identical-input Paraphraser mode comparisons were **not** executed against `humanizeai.pro`.

## Local Validation & Prompt Tests (`Humanize Workspace`)
Equivalent validation, word-count, diff, and UI-mode switching tests are implemented in `tests/validation-and-diff.test.ts` and `tests/workspaces.test.tsx`. Once an `AI_API_KEY` is configured in Supabase Edge Functions, run live quality tests against:
1. A 300-word academic paragraph with citations (verifying citation & terminology preservation).
2. Identical source text run across all 7 Paraphraser modes (verifying `Shorten` < original < `Expand` and scholarly precision in `Academic`).
