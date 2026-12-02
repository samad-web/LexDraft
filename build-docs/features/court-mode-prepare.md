# court-mode-prepare

**Status:** BUILT 2026-12-02 on feat/court-mode (not deployed). Built differently: a file that waits for Wi-Fi uses none of the case limit; a document shared by two cases is stored once under the first case (cleanup may drop it, the next run fetches it again); the "Keep for court" / "Always keep" lists are phone settings (screens come with court-mode-reader).

## Purpose
Keep the cases the advocate will need in court on the phone, saved automatically while there is still internet.

## Architecture
- `lib/court/prepare.ts`: one run at a time (Web Locks), resumable, writes through court-mode-store.
- Which cases:
  - today and tomorrow from `GET /dashboard/today` (`hearingsToday` + `hearingsWeek` dated tomorrow), keeping `mine || unassigned`
  - `GET /limitations` rows with `caseId` and `daysRemaining` 0–7
  - the local "Keep for court" list
- Per case, in priority order (stop at the limit; the rest is listed as "not saved"):
  1. `/cases/:id`, `/parties`, `/timeline`, `/case-notes?caseId`, tasks (`/tasks` filtered by case), limitation rows
  2. eCourts order list + the latest order PDF (`POST /ecourts/orders/pdf`); older orders only on "Save this too"
  3. documents marked "Always keep for court"
  4. pleadings and recent drafts (documents matched by case title as CaseDocumentsPanel does; drafts by `matter`)
  5. review copies, then older documents
- Bytes, never URLs: PDFs/images via a fresh `download-url`; Word via `/documents/:id/preview` (viewable PDF).
- Limits: 50 MB per case, 300 MB per day (day limit adjustable in Settings). Files over budget are listed with "Save this too"; "Big files on Wi-Fi only" (> 10 MB) where the connection type is known.
- Triggers:
  - any online open (at most every 2 h)
  - brief taps (morning and evening briefs open the app)
  - return online if today isn't saved
  - the "Get ready for court" button
- Morning nudge: one line in the 7 AM brief, "Open DifAi to save today's cases for court" (the server can't know what each phone holds).
- Status per case `saved | partial | failed` + time → "Ready for court · 8 cases · 8:40 AM".

## Impact map
- Read-only calls: dashboard-today, limitations, cases, case-notes, tasks, documents, drafts, reviews, ecourts lookup + orders/pdf (all authenticated, firm-scoped).
- Server: daily-brief.service.ts text (one line). eCourts load: at most 1 order PDF per saved case per day.
- `/hearings/range` not used (it writes rows).

## Edge cases
- Not signed in → nothing. Storage unavailable → nothing, message once.
- eCourts lookup fails or is captcha-blocked → case saved without orders, marked partial.
- Download URL expires mid-run → fetched fresh per file.
- Signal drops mid-run → stops cleanly; resumes online, skipping finished items.
- Same document in two cases → stored once.
- Case deleted or archived since → removed on the next run.

## Acceptance criteria
- Hearings: 2 mine, 1 someone else's, 1 unassigned + a limitation case in 5 days + 1 kept case → exactly 5 cases saved.
- Priority and limits respected (fake sizes); skipped files listed with "Save this too".
- A second run the same day fetches only what is missing or changed.
