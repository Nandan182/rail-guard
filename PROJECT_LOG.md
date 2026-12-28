# Project Log — RailGuard

> Never place passwords, tokens, API keys, or private LAN details in this file.

## 2026-12-28 — Added Curated Screenshots & Hardware Photo to README

### What Was Done
- Reviewed 7 uploaded screenshots/photos for visual quality and checked each image for visible secrets (passwords, tokens, `ADMIN_KEY`, private IPs); all selected images were clean.
- Selected 6 curated images in logical recruiter order under `docs/media/` (`01-dashboard.jpg` through `06-settings-scoring.jpg`, ~1.06 MB total).
- Excluded the repetitive offline-alert log screenshot (`DEVICE_OFFLINE` repeated rows) to keep the showcase crisp and focused.
- Embedded hero image + 2-column showcase gallery + centered scoring/settings highlight in `README.md`.

## 2026-12-28 — Pre-Publish Security Hardening & GitHub Release Preparation

### What Was Done
- Checked target repository `https://github.com/Nandan182/rail-guard` (confirmed public, empty, default branch `main`).
- Installed official open-source `gitleaks` v8.30.1 (MIT) for secret scanning.
- Cloned and inspected `https://github.com/jmanico/grim-prompter` outside the repo (`grim-prompter` contained Markdown/SVG prompts only, no executable scripts) and completed a quick `iot-edge` threat model under gitignored `threat-model/2026-12-28-quick-iot-edge/`.
- Researched current advisories (Next.js 16.4.x CVEs, `express-rate-limit <= 8.7.4`, `es-toolkit`, `semver`) and confirmed `gitleaks`, `npm audit`, and OWASP ZAP are free/open-source on official pages.
- Backed up working local ESP8266 sketches to gitignored `*.local.ino` files so local flashing remains intact.
- Scrubbed all hardcoded Wi-Fi credentials, private LAN IPs, `DEVICE_TOKEN` values, and default `ADMIN_KEY` strings from tracked firmware sketches, `frontend/src/context/ModeContext.tsx`, `test-esp8266-simulator.js`, and `README.md`.
- Replaced documentation curl placeholder `YOUR_DEVICE_TOKEN` with `$DEVICE_TOKEN` in `frontend/src/app/settings/page.tsx` so `gitleaks` reports zero leaks.
- Excluded `Smartcam/` (unrelated project + 6.5 MB `yolov8n.pt` binary + nested duplicate), `threat-model/`, `.env.*` (except `.env.example`), and `*.local.ino` via `.gitignore`.
- Fixed stored/reflected DOM XSS in legacy `public/index.html` by escaping dynamic values with `esc()` and URL-encoding IDs.
- Hardened `server.js`: switched to named `{ rateLimit }` import, added CSP/Permissions-Policy/COOP/HSTS headers, strict CORS allowlist (ignoring `*`), rate limits on `/api/v1/health` and `/api/v1/demo/*`, full validation for `peakXG/YG/ZG`, `sampleCount`, `displayName`, `calibrate` fields, positive integer `alertId`, clamped query limits, and whitelisted `audit_log` payloads.
- Added security headers to `frontend/next.config.ts`.
- Corrected inaccurate `sessionStorage` wording in `AdminKeyModal.tsx`, fixed stale `500ms` label in `live/page.tsx`, and switched health progress bars in `MetricBox.tsx` and `live/page.tsx` to CSS `style.width` transitions (matching the custom `src/lib/motion.tsx` shim).
- Upgraded `express-rate-limit` to `8.7.6`, `dotenv` to `18.0.10`, `next` to `16.5.3`, and ran `npm audit fix` in `frontend/`.
- Updated `tests.js` unit tests to match the tuned prototype-train score curve and added security verification tests (cross-device 403 impersonation, unauthenticated 401, security headers, validation 400, malformed JSON 400, oversized body 413, negative limits).
- Rewrote `README.md` for recruiters covering architecture, hardware/ESP firmware, pinouts, health score math, security controls, setup, API, and honest prototype limitations.

### Decisions
- Replaced local unpushed Git history containing committed secrets and unrelated `Smartcam/` files with a single clean initial commit before first push to GitHub (no remote existed previously).
- Kept the tuned continuous power-curve health score in `server.js` (0-100 wide range for small toy trains) instead of reverting to the rigid 1.0-2.0 ratio step.
- Left local `Smartcam/` and `*.local.ino` files untouched on disk; only excluded from Git tracking.
- Stayed on Express `4.22.3` (0 vulnerabilities in root `npm audit`) rather than doing a breaking major upgrade to Express 5.

### Verification Results
- `node tests.js`: **38 passed, 0 failed** (zero deprecation warnings).
- `npm audit` (root): **0 vulnerabilities**.
- `frontend` `npm audit`: **0 vulnerabilities** (Next.js `16.5.3`).
- `frontend` `npm run build`: **passed** (TypeScript OK, 9/9 routes prerendered).
- `gitleaks git --redact --verbose`: **0 leaks found** (`579.32 KB` scanned across commit history).

### Failed / Gaps / Pending
- OWASP ZAP dynamic runtime scan was **not run** (ZAP is not installed locally).
- Production TLS/HTTPS termination and signed OTA firmware updates remain out of scope for the local college prototype (documented in `README.md` and threat model).
- **User action required:** Rotate the previously committed `DEVICE_TOKEN` (in dashboard), change `.env` `ADMIN_KEY`, and change hotspot password if still reused.
