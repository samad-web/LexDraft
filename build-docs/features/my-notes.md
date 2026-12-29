# My notes (Notes page)

Asked for by the owner on 2026-12-29, for advocates such as the one onboarding on
2026-12-30: "I'll take notes for this case; or I take notes separately and then
add them to that case; or if I draft something separately, I add it to that case."
It should work on an iPad (Apple Pencil), a phone (Galaxy S25 Ultra with the
S Pen, or a finger) and a computer.

Status: BUILT on branch feat/my-notes-20261229, NOT deployed. It needs
migration 0171, so it goes out with deploy-api-migrate and only after the
owner says yes (after the 2026-12-30 demo).

## What the advocate can do

- **Notes** in the sidebar (Work section), at /app/notes. It is gated by
  `matter.notes.view`, on both the sidebar entry and the route.
- **Write a note** for a case, or with no case ("Not on a case yet"). You can
  type it, speak it ("Speak"), or write it by hand ("Write by hand"). Writing
  by hand uses the same pad as handwritten-notes.md: the Apple Pencil, the
  S Pen, a finger, a mouse, or a photo of paper notes.
- **Ctrl+Enter** saves on a computer. The keyboard opens by itself only on a
  computer (pointer: fine). On a tablet or phone the advocate may reach for
  the pen instead.
- **Add a note to a case later**, or move it to another case, or take it off a
  case. A note with no case is always private. Moving it onto a case makes it
  shared with the case team unless "Only me" is chosen.
- **Use in a draft** opens the Draft page with the note text as the request,
  plus the case if the note is on one.
- **"My notes" button on the Draft page**, in both the drafting engine panel
  and the simple chat panel. It puts the text of the chosen notes into the
  request.
- **"From my notes" on a case's Notes panel** files loose notes on that case.
- **Search and tabs**: All / Not on a case / On a case. The search looks at
  title, text, case name and file name.

## With no signal (and when a sign-in has run out)

- The page opens offline (OFFLINE_PATHS has /app/notes). It shows the copy
  saved on the device: up to 300 notes, refreshed by every saving run and
  whenever the full list loads.
- A new note goes through the court outbox (kind `my-note`). It shows as
  "Waiting to send" and is sent by itself, exactly once, when the signal comes
  back (Idempotency-Key per step).
- Handwriting with no signal: "Read when back online" keeps the pages on the
  device (kind `my-note-pages`). When there is signal they are read once
  (½ credit a page) and saved as a note. The read text is stored before the
  note is written, so a retry never reads or charges twice. /handwriting now
  takes the idempotency middleware too.
- A note the server refuses is kept as "Not sent", with the reason and
  Send again / Remove.
- Editing, moving and deleting need internet.
- The saved copy and the waiting notes carry the owner's id. Another person
  signing in on the same device never sees them, even before the background
  clear-out has run.

## Server (migration 0171)

- `case_notes.case_id` can be null.
- Check constraint `case_notes_loose_private`: a note with no case must be
  private. It is added NOT VALID, then validated, to keep the lock short.
- New index `case_notes_author_recent_idx (author_user_id, updated_at desc)`.
- `GET /case-notes/mine?filter=&q=&limit=` returns the viewer's own notes
  with the case title. Trashed cases are left out.
- `caseId` is optional on create, upload-url and finalize.
  `PATCH /case-notes/:id` takes `caseId` (a uuid, or null to take the note off
  its case).
- Storage keys for loose notes: `case-notes/<firm>/mine/<user>/…`. Finalize
  checks the prefix and refuses a key that is already used.
- The case timeline shows a private note only to its author.
- Account deletion (admin, self, DPDP) removes the person's loose notes.

## Tests

- API integration tests (PGlite): my-notes 13 and access-content 8 pass.
- Web unit tests: my-notes (17) and court-outbox/court-store pass. The full
  web suite passes: 121 files, 18,940 tests.
- Browser test (scratchpad notes.mjs, fake API) covered four cases: iPad,
  a phone with no signal, handwriting with no signal, and a computer in two
  columns with "From my notes" and "My notes". All checks pass.
- Not tested: a real iPad with an Apple Pencil, a real S Pen device, and the
  real Claude handwriting read against live credits.
