# Feature: Admin v3 — Content calendar + Video scripts (E2, optional)

Status: **PLAN — optional, owner to decide (D6), 2026-12-04.** Spec "Content calendar" + "Video scripts".

## Purpose
- Plan and tick off social posts and video scripts inside the console instead of in files.

## Why it's optional
- DifAi's marketing already lives in files that work: the 90-day poster campaign (sales/social/marketing-campaign, single source `content/days-*.mjs`), Poster Studio, product video scripts (films/). Owner feedback 2026-11-27: "deliver what was asked", not tools. A console copy would be a second source that drifts.

## Architecture (if approved)
- `content_calendar` table: date, channel (Instagram, LinkedIn, YouTube, WhatsApp), title, caption, asset link, status (idea / ready / posted), posted_url. Import once from `days-*.mjs`; after import the table is the source.
- `video_scripts` table: title, length, hook, script text, status, link to rendered file. Screens for create/edit/delete (spec only had API for some — fix).
- Month grid + list; tick "Posted" with the URL.

## Impact map
- sales/social campaign files (import only), no app-side impact.

## Edge cases and failure modes
- Double import → upsert by (date, channel).
- Posters themselves stay files; the table only links them.

## Acceptance criteria
- Import shows all 90 days × channels; ticking "Posted" saves the URL and is audited.
