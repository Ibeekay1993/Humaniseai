# 04 — User Workflows

## 1. AI Humanizer Flow (`VERIFIED` UI steps; post-submit `UNKNOWN`)
1. User lands on `/`, sees instant dot-grid hero and empty split-pane editor.
2. User pastes text, clicks `Try a sample`, or clicks `Upload file`.
3. Optional: toggles `Custom style` → opens `"Humanize in your own voice"` modal (up to 1,200 words) → saves style.
4. Optional: adjusts `Rewrite level` slider (`Quality`/`Balanced`/`Max`), `Writing level`, and `Tone`.
5. `Humanize AI` transitions from disabled to enabled as word count updates.
6. User clicks `Humanize AI` → triggers Cloudflare Turnstile bot verification (`VERIFIED`). Subsequent processing/output rendering could not be observed (`UNKNOWN`).

## 2. Paraphraser Flow (`VERIFIED` UI steps; post-submit `UNKNOWN`)
1. User navigates to `Tools → Paraphraser` (`/paraphrasing-tool`).
2. User selects one of 7 modes (`Standard`, `Academic`, `Formal`, `Simple`, `Flowing`, `Expand`, `Shorten`).
3. User pastes text into input pane (or clicks `Paste here`).
4. User clicks `Paraphrase`. Post-submit behavior is `UNKNOWN` (not submitted).

## 3. Target Auth & Navigation Flows (`VERIFIED` routes)
- `/login`, `/signup`, `/upgrade` (Pricing), `/account#api` (API).
- Mobile users open hamburger menu; Paraphraser mode bar collapses to active mode + `More`.
