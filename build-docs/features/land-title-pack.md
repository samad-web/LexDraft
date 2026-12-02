# Feature: TN land pack (one request, every record)

Status: **planned 2026-12-02, awaiting approval.**

## Purpose
- Landeed sells "packs". For an advocate the useful pack is the title-search set: Patta + FMB + EC (period) + guideline value (+ transfer history), in one request, bundled into the title report.

## Architecture
- Pick the land once → choose pack items → DifAi runs each search in turn on the same picks. One OTP from eservices covers only its own service, so the advocate is asked once per OTP service (the site's rule); captcha/login steps likewise.
- Saved copies used where fresh enough (advocate chooses: use saved / fetch fresh).
- Output: one indexed PDF (cover with land details + date of each record, then each government document unchanged) filed to the case / title report; each record also kept separately.
- Credits: sum of parts, shown before starting.

## Impact map
- land worker adapters (eservices, tnreginet, tamilnilam), land-saved-copies, title reports, case binder (indexed PDF code reused if it fits), credits.

## Edge cases
- One item fails (site down) → pack finishes with the rest, missing item listed with "notify me when back".
- Advocate abandons midway → done items kept.

## Acceptance criteria
1. Pack with all items → one indexed PDF, records unchanged inside, dates on the cover.
2. One site down → partial pack + missing list + notify.
3. Credits estimate shown before start equals the charge.
