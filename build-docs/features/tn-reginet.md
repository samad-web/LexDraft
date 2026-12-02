# Feature: TN Registration records — EC, guideline value, SRO jurisdiction (tnreginet.gov.in)

Status: **planned 2026-12-02, awaiting approval.**

## Purpose
- Title work needs EC (registered transactions on a property over a period) next to Patta + FMB. Guideline value and the SRO covering a village are asked in almost every property matter. All three come from the TN Registration Department's site, which is separate from eservices (still up when eservices is down, seen 2026-12-02).

## Step 0 — one read-only probe (before design is final)
- Which of EC / guideline value / SRO search are public, which need the advocate's own tnreginet login, which have a captcha; the form fields; result format (PDF / page); EC period limits; fees.
- Written into this doc; flow tests use saved copies of those pages.

## Architecture
- Second TN adapter in the land worker (same contract as eservices): services `ec`, `guideline-value`, `sro-jurisdiction`.
- EC inputs (expected): SRO, village, survey no. + sub-division (or document no./year), period from–to. Long periods the site splits → fetch each part, one merged PDF in order.
- If the site needs a login: the advocate's own tnreginet login, used for that search only, never stored by DifAi; else the service shows "Open on tnreginet" instead.
- Certified (paid) EC: link to the official page; DifAi doesn't pay or keep payment details.
- Results: government document → saved copy + case/title report, like Patta.

## Impact map
- land worker (new adapter), routes (state TN, new service keys), `LandRecordsView` service tiles, land-saved-copies (period in land_ref), land-portal-status (tnreginet checked separately), title reports (search type "encumbrance").

## Edge cases
- Period with years not computerised → result says which years are missing.
- No transactions → "Nil EC" kept as a document (it is evidence).
- Wrong SRO for the village → site's message shown; SRO search offered.
- Captcha wrong → retry like eservices captcha.

## Acceptance criteria
1. Fixture flow tests for each service from the probe's saved pages.
2. EC over a split period → one PDF, all parts in order, period printed on the filing.
3. Nil EC filed as a document.
4. Login (if needed) never stored: not in DB, logs or saved copies (test).
5. One live read-only smoke (lists only) passes before switch-on.
