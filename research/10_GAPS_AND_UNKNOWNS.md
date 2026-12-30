# 10 — Gaps and Unknowns

| Item | Classification | Reason | How to Resolve |
| --- | --- | --- | --- |
| Proprietary rewriting model & prompts | `UNKNOWN` | Server-side only; never exposed in browser | Not recoverable; use independently engineered prompts + selectable provider |
| Humanizer live output & post-run toolbar | `UNKNOWN` | Submitting triggered Cloudflare Turnstile (`challenges.cloudflare.com`) | Manually inspect in a normal user browser session if desired |
| Paraphraser live output across all 7 modes | `UNKNOWN` | Not submitted to avoid interacting with anti-bot gates | Run identical test text across our 7 real modes once `AI_API_KEY` is configured |
| Main Humanizer `Upload file` supported extensions | `UNKNOWN` | Dynamic `<input type="file">`; not clicked before bot gate | Style modal explicitly showed `.txt, .docx, .pdf` (`VERIFIED`) |
| Full REA `analyze-web-bundle` JS route/endpoint map | `UNKNOWN` | Headless Chrome returned Cloudflare `"Attention Required!"` page | Re-run `rea analyze-web-bundle` locally from a standard non-headless Chrome window (see `06_BROWSER_NETWORK_FINDINGS.md`) |
| Exact target API request/response JSON shapes | `UNKNOWN` | Blocked by headless Cloudflare gate & Turnstile submit gate | Same as above; irrelevant to our independent Supabase Edge Function API |
| Target's exact pricing page tiers (`/upgrade`) | `UNKNOWN` | Out of MVP scope; only FAQ snippets (`5,000 words/mo`) observed | Optional future pricing design |
