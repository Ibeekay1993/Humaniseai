# 06 — Browser, Network, and REA Findings

## REA 7.2.0 Execution (`VERIFIED`)
- **System Node check:** Global Node was `v24.16.0`, which `rea-agents@7.2.0` explicitly rejects (`requires Node >=22.23.4, >=24.22.1, or >=26.12.1`).
- **Portable Node run:** Downloaded official Node `v24.24.0` (LTS) into scratch storage and ran unmodified `rea-agents@7.2.0 list-browser-targets http://127.0.0.1:9235`.
- **Captured output:** Saved to `research/rea-targets.json`:
  - Browser: `Chrome/159.0.8154.113` (`HeadlessChrome/159.0.0.0`)
  - Target ID: `F7BBB3F2EBE34CDF4F3B13B297CD143F`
  - Title: **`Attention Required! | Cloudflare`**
  - URL: `https://www.humanizeai.pro/`
- **Action taken:** Halted `analyze-web-bundle` immediately rather than inspecting or bypassing Cloudflare's challenge page.

## Browser-Observed Technical Stack (`VERIFIED`)
- **Framework:** Next.js App Router (`/_next/static/chunks/app/page-b26c8abb7a2159e3.js`, `/_next/static/chunks/app/layout-0d205bb77cd5f573.js`; no `#__NEXT_DATA__`).
- **Styling:** CSS Modules (`Component_name__hash`), `next/font` preloaded `.woff2` (`e807dee2426166ad-s.p.woff2`), light/dark theme class on `<html>`.
- **UI Primitives & Icons:** Radix UI (`id="radix-..."`), Lucide SVG icons (`lucide-copy`, `lucide-chevron-down`, `lucide-moon`, `sparkles`, `file-up`).
- **Bot Protection:** Cloudflare Turnstile request observed (`challenges.cloudflare.com/cdn-cgi/challenge-platform/h/g/turnstile/...`, sitekey visible in page load request, aborted in headless/automated test); footer also references Google reCAPTCHA.
- **Console Errors Observed (Target Site):**
  - Several Next.js chunk scripts refused due to `text/plain` MIME header on that session.
  - RSC payload fetch fallback on `/essay`.
  - `[GSI_LOGGER]` Google Sign-In picker warning and CSP blocks on ad/tracking frames.

## To Capture Full Non-Headless REA Bundle Evidence Locally
If you want the static JS route & endpoint inventory from a regular interactive Chrome window:
1. Launch Chrome with `--remote-debugging-port=9222 --user-data-dir="$env:TEMP\rea-chrome" https://www.humanizeai.pro/`
2. Run `rea list-browser-targets http://127.0.0.1:9222` using Node `22.23.4+` or `24.22.1+`
3. Run `rea analyze-web-bundle http://127.0.0.1:9222 <TARGET_ID> --allowed-origins https://www.humanizeai.pro --detail summary --evidence_output research/humanize-evidence.json`
*(Note: even full frontend bundle analysis cannot reveal the target's proprietary server-side AI model or prompts.)*
