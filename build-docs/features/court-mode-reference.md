# court-mode-reference

**Status:** BUILT 2026-12-02 on feat/court-mode (not deployed). Built differently: Act files ship as hashed Vite assets (so a text fix reaches phones) rather than copied to dist/statutes; old → new uses every section's own `old` table (all 1,059 sections), with sanhita-map.json adding notes. Formats (owner 2026-12-02: open online and offline): the phone keeps every library format (Word + PDF) automatically after each saving run; the server builds + converts each form once and shares it for 24 h (format-files.service.ts), so phones never repeat LibreOffice work. Formats are files of no case, so the nightly case cleanup leaves them; sign-out removes them.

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
