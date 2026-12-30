# 01 — AI Humanizer Analysis

**URL:** `https://www.humanizeai.pro/` (`VERIFIED`, HTTP 200, title `"Humanize AI"`)  
**Screenshot:** `research/screenshots/01_humanizer_desktop_sample_input.png`

## Input Area
| Feature | Observation | Evidence | Confidence | Limitations |
| --- | --- | --- | --- | --- |
| Heading & Subtitle | H1 `"Humanize AI text"`, subtitle `"Paste AI text. Get writing that sounds human."` | DOM & screenshot | `VERIFIED` | — |
| Editor element | `<textarea aria-label="Input Textarea" placeholder="Paste your text here" autocomplete="off" data-track="input_textarea">` | DOM inspection | `VERIFIED` | No `maxlength` attribute observed |
| Empty-state actions | `"Try a sample"`, `"Paste here"`, `"Upload file"` (Lucide `sparkles`, `copy`, `file-up` icons) | DOM inspection | `VERIFIED` | No static `<input type="file">`; main upload accepted types not tested before bot gate |
| Word counter | `"0 words"` → updated to `"19 words"` after sample fill | DOM & screenshot | `VERIFIED` | No character counter or max limit shown in editor |
| Clear button | `"X"` icon button appears top-right when input is non-empty | Screenshot & DOM | `VERIFIED` | — |
| Submit CTA | `"Humanize AI"` disabled when empty, enabled when non-empty | Screenshot & DOM | `VERIFIED` | — |

## Processing Controls
| Control | Options / Behavior | Evidence | Confidence | Limitations |
| --- | --- | --- | --- | --- |
| Custom style (`NEW` badge, `role="switch"`) | Opens modal `"Humanize in your own voice"` comparing `WITHOUT CUSTOM STYLE` vs `WITH YOUR CUSTOM STYLE`; textarea + `.txt, .docx, .pdf` dropzone/browse; `"0 / 1200 words"` limit; `"Save style"` disabled when empty | DOM inspection | `VERIFIED` | Actual style-matching backend weighting is `UNKNOWN` |
| Rewrite level | Slider (`aria-valuetext="Balanced"`, value `"100"`) with preset buttons `Quality`, `Balanced`, `Max` and tooltip `"Slide to choose how much we rewrite your text."` | DOM & screenshot | `VERIFIED` | Exact prompt/temperature mapping is `UNKNOWN` |
| Writing level | Dropdown default `"Default"`. Options: `Default`, `Easy to read`, `Fairly easy`, `Fairly difficult`, `Very difficult` | DOM inspection | `VERIFIED` | First-time onboarding popover explains optional pitch control |
| Tone | Dropdown default `"Free"`. Options: `Free`, `Standard`, `Academic`, `Simple`, `Flowing`, `Informal`, `Formal`, `Expand`, `Shorten` | DOM inspection | `VERIFIED` | No lock icons or Pro flags observed in DOM |
| Site language switcher | Header selector (`en`): English, Spanish, French, Portuguese, German, Italian, Polish, Ukrainian | DOM inspection | `VERIFIED` | Whether it also sets output language is `INFERRED` |

## Output Area & Processing
- Output pane is a disabled `<textarea aria-label="Humanized output">` showing placeholder `"Paraphrased text will appear here"` and `"0 words"` counter (`VERIFIED`).
- Post-generation controls (Copy, Download, Regenerate, Compare), loading spinner, latency, and editor-lock behavior during generation are `UNKNOWN` because clicking `"Humanize AI"` triggered Cloudflare Turnstile / bot verification, where inspection stopped per policy.
- Marketing/FAQ copy states `"completely free, offering unlimited access"` with `"No Registration Required"`, while footer notes reCAPTCHA protection and step copy mentions completing a CAPTCHA (`VERIFIED`).
