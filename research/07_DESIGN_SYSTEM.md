# 07 — Design System Analysis

## Observed Target Aesthetic (`VERIFIED` from screenshots)
- **Header:** Dark charcoal sticky bar (`~#121212`), crisp white/muted nav links, active link in cyan/teal, outlined `Log in`, solid cyan/teal `Sign up` with dark ink text, language switcher, theme moon icon.
- **Canvas:** Pure white (`#FFFFFF`) in light mode with a subtle geometric dot-grid background pattern behind the hero.
- **Primary Accent:** Cyan/teal (`--button-blue` in DOM; visually ~`#5cc8d4`–`#06b6d4`).
- **Workspace Card:** Large rounded white card with crisp `1px` border, toolbar header row separated by hairline divider, equal 50/50 split dual-pane editor separated by a vertical hairline divider.
- **Controls:**
  - Floating-label selects (`Writing level`, `Tone`)
  - Soft cyan pill with `NEW` badge and toggle switch (`Custom style`)
  - 3-stop slider (`Quality`, `Balanced`, `Max`)
  - Full-width 7-tab segmented mode bar with bottom active underline on `/paraphrasing-tool`
- **Dark Mode:** Supported via theme toggle (`html` class swap).

## Independent `Humanize Workspace` Design Tokens
Rather than cloning assets or branding, `Humanize Workspace` implements its own refined system in `src/styles/globals.css` and `tailwind.config.js`:
- **Typography:** `Plus Jakarta Sans` (display & UI) + `JetBrains Mono` (diff/stats metadata)
- **Primary Teal/Cyan Scale:** `brand-50` (`#ecfeff`) through `brand-900` (`#164e63`), crisp high-contrast buttons (`bg-brand-500 text-slate-950`)
- **Surfaces:** Light (`#ffffff`) and Dark (`hsl(222 28% 7%)`) themes with `.dot-grid-bg` radial pattern
- **Original SVG Brand Mark:** `src/components/shared/BrandLogo.tsx`
- **Accessible Diff Tokens:** `.diff-added` (soft cyan highlight) and `.diff-removed` (soft red strikethrough)
