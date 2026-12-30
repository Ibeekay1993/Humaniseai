# 08 — Feature Comparison: Humanizer vs Paraphraser

| Capability | Target Humanizer (`/`) | Target Paraphraser (`/paraphrasing-tool`) | `Humanize Workspace` MVP |
| --- | --- | --- | --- |
| Primary purpose | Human-sounding rewriting with voice/style control | Mode-specific paraphrasing | Both tools implemented independently |
| Rewrite strength slider | `Quality`, `Balanced`, `Max` (`VERIFIED`) | None (`VERIFIED`) | `Quality`, `Balanced`, `Max` slider |
| Writing / reading level | 5 levels (`Default` → `Very difficult`) (`VERIFIED`) | None (`VERIFIED`) | All 5 levels |
| Tone selector | 9 options (`Free`..`Shorten`) (`VERIFIED`) | None (`VERIFIED`) | 7 distinct tones (`Natural`, `Academic`, `Professional`, `Conversational`, `Formal`, `Simple`, `Persuasive`) |
| Custom voice style | Toggle + modal, up to 1,200 words (`VERIFIED`) | None (`VERIFIED`) | Toggle + modal, up to 1,200 words |
| 7 Paraphrase modes | Not a tab bar (`Tone` overlaps) | `Standard`, `Academic`, `Formal`, `Simple`, `Flowing`, `Expand`, `Shorten` (`VERIFIED`) | All 7 dedicated modes + server prompts |
| Empty-state actions | Sample, Paste, Upload (`VERIFIED`) | Paste only (`VERIFIED`) | Sample, Paste, Upload (`.txt`/`.md`; DOCX/PDF roadmap) |
| Diff / compare view | `UNKNOWN` (post-submit gated) | Output is `<div>` (`INFERRED` highlights) | Interactive word-level diff + stats |
| Auth & saved history | Routes exist (`/login`, `/signup`) (`VERIFIED`) | Same global nav (`VERIFIED`) | Full Supabase Auth + RLS history |
| Usage accounting | FAQ: "unlimited" free (`VERIFIED` copy) | FAQ: 200w anon / 400w free / 5k paid (`VERIFIED` copy) | Server-side atomic monthly word ledger |
| Detector evasion claims | Marketed (`VERIFIED`) | FAQ addresses it (`VERIFIED`) | Explicitly NOT claimed |
