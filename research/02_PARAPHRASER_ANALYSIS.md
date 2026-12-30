# 02 — Paraphraser Analysis

**URL:** `https://www.humanizeai.pro/paraphrasing-tool` (`VERIFIED`, HTTP 200, title `"Free Paraphrasing Tool | No Robot English"`)  
**Screenshot:** `research/screenshots/02_paraphraser_desktop_empty.png`

## Workspace Structure
- **H1:** `"Paraphrasing Tool Online"` (`VERIFIED`)
- **Subtitle:** `"Rewrite papers and AI drafts without awkward, robotic phrasing."` (`VERIFIED`)
- **Mode bar (`ModeSelection_container__29ZNx`):** Full-width 7-tab segmented bar above the split editor (`VERIFIED`):
  1. `Standard` (`aria-pressed="true"` default, teal underline)
  2. `Academic`
  3. `Formal`
  4. `Simple`
  5. `Flowing`
  6. `Expand`
  7. `Shorten`
- **No lock or Pro badges** appear on any of the 7 modes in the DOM (`VERIFIED`).
- **Mobile (`375x812`):** Mode bar collapses to `Standard` + `More` dropdown; panes stack vertically (`VERIFIED`).

## Input & Output Controls
| Area | Observation | Confidence |
| --- | --- | --- |
| Extra workspace controls | None — no slider, tone, writing level, custom style, or output language dropdown | `VERIFIED` |
| Input textarea | `<textarea aria-label="Paraphrasing input" placeholder="Paste your text here" autocomplete="off">` | `VERIFIED` |
| Empty-state button | Centered `"Paste here"` only (no `"Try a sample"` or `"Upload file"` in DOM) | `VERIFIED` |
| Counter | `"0 words"` (word count only, no char counter or max displayed) | `VERIFIED` |
| Submit button | Teal `"Paraphrase"` button at bottom-right of input pane | `VERIFIED` |
| Output area | `<div>` (not `<textarea>`) with `"Paraphrased text will appear here"` and `"0 words"` | `VERIFIED` |
| Highlighting changed words | `<div>` container + FAQ/copy mentioning highlighted changes strongly supports rich diff spans post-run | `INFERRED` |
| Ethics notice | *"HumanizeAI.pro helps improve clarity, tone, and readability. Use it responsibly and always review edits for accuracy, attribution, and original intent."* | `VERIFIED` |

## Limits & Pricing Statements (FAQ)
- Anonymous free users: **up to 200 words per request** (`VERIFIED` as page text).
- Free registered account: **up to 400 words per request** (`VERIFIED` as page text).
- Past limit: output shown partially blurred with upgrade prompt; paid plans start at **5,000 paraphraser words/month** (`VERIFIED` as page text).

## Limitations
No form submission was performed on `/paraphrasing-tool` to respect anti-bot protections, so per-mode output diffs, latency, and error states remain `UNKNOWN`.
