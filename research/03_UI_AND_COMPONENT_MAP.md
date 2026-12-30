# 03 — UI and Component Map

Observed Next.js App Router DOM/CSS-module hierarchy (`VERIFIED` via browser inspection):

## Global Shell
- `Header_header__swxTv` (dark charcoal sticky bar)
  - `Logo_logo__gLQw4` (`/`, `/images/logo2.svg`)
  - `NavigationLinks_nav__ZnDal` (`Humanizer`, `Detector`, `Tools` dropdown [`AIToolsDropdown_dropdown__wbdif`], `API`, `Pricing`)
  - Auth actions (`Log in`, `Sign up`)
  - `LocaleSwitcher_container__wa1Qo` (Radix trigger)
  - `SwitchThemeButton_darkModeButton__rNQNj`
  - `NavigationLinks_hamburger__4aqlg` (compact/mobile)

## Humanizer Page (`/`)
- `HumanizerHeroSection_header__1cq7I` (dot-grid background, H1 + subtitle)
- Unified rounded dual-pane card:
  - Top toolbar: `Custom style` switch pill + modal, `Rewrite level` slider (`Quality`/`Balanced`/`Max`), `Writing level` select, `Tone` select
  - Split panes: `InputContainer_inputContainer__6yX1_` (textarea + empty-state actions + word count + `Humanize AI`) | Output textarea + word count

## Paraphraser Page (`/paraphrasing-tool`)
- `HeroSection_header_container__ouMpJ` / `HeroText_pToolContainer__SbT3c`
- `ParaphrasingWorkspace_section__WeRmP`:
  - `ModeSelection_container__29ZNx` (7-button bar on desktop; active + `More` dropdown on mobile)
  - Split panes: `InputContainer_userInputWrapper__7ek7B` + `ParaphraseButton_paraphraseButton__3PwZn` | `OutputContainer_outputContainer__fVqgc` (`OutputContent_placeholderText__FihrY`)
- `EthicsNotice_notice__CF4m9`

## Reconstruction Mapping in `Humanize Workspace`
We consolidated shared editor mechanics into one reusable component (`src/components/editor/SplitTextEditor.tsx`) wrapped by distinct feature workspaces (`HumanizerWorkspace.tsx` and `ParaphraserWorkspace.tsx`) inside `AppShell` (`AppHeader` + footer).
