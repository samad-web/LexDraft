# court-mode-reference

## Purpose
Quote a section, check old→new numbering or read a format at the bench without signal.

## Architecture
- Bare acts: BNS, BNSS, BSA, Mediation JSON (`apps/web/seo/statutes/*.json`, ~1.4 MB, public law text) copied to `dist/statutes/` at build → inside the APK and precached on web. Screen `/app/court/acts`: Act → sections → text; search by number or words.
- Old→new map: `apps/api/src/data/sanhita-map.json` (49 KB, public) shipped the same way; SanhitaView reads it locally.
- Formats library: list + bodies the advocate can open, saved by prepare (store), read-only.

## Impact map
- vite build copy step, app-version.json file list, SanhitaView, FormatsView, SEO prerender (reads the same JSON; unchanged).

## Edge cases
- New Act added → arrives with the next web version (self-update).
- Schedules/tables → plain text as on the SEO pages.

## Acceptance criteria
- Offline: BNS 103 opens; search "cheating" lists BNS 318; IPC 420 → BNS 318.
- Served with no network on the website and in the Android app.
