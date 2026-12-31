# My notes (Notes page)

Asked for by the owner on 2026-12-29, for advocates such as the one onboarding on
2026-12-30: "I'll take notes for this case; or I take notes separately and then
add them to that case; or if I draft something separately, I add it to that case."
It should work on an iPad (Apple Pencil), a phone (Galaxy S25 Ultra with the
S Pen, or a finger) and a computer.

Status: LIVE on difai.in since 2026-12-29 19:09 UTC (deploy/my-notes-20261230,
migration 0171 applied 19:07 UTC; security fixes and the share-link fix 19:19 UTC).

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
- Account deletion: self-deletion (DPDP erasure), the test-account reset and
  deleting the last member of a firm remove the person's loose notes. Since
  2026-12-30 a DifAi admin deleting a member of a firm with others keeps
  them, so the delete is refused ("suspend instead"), as with notes on a case.

## Notes left by former members (owner 2026-12-30)

- A loose note whose author has left the firm stays with the firm. "Left" =
  account deactivated, or the person is now in another firm. A suspended
  member has not left: their notes stay private.
- Firm admins (`admin.users`) see these under "Notes left by former members"
  at the bottom of the Notes page (online only) and add each to a case they
  can see. It becomes a shared note on that case; the author stays.
- `GET /case-notes/left-behind`, `POST /case-notes/:id/assign {caseId}`
  (audit action `matter.notes.assign_left_behind`). Nothing else about the
  note can be changed by the admin.
- If the person comes back (active again), their remaining loose notes are
  private to them again.
- Someone whose account erasure is pending (DPDP request: deactivated with a
  purge date) has not left their notes to the firm: they stay hidden and are
  erased with the account.
- The admin confirms first; the confirm names the case and says co-counsel
  on that case will see it. It cannot be taken off again (only the author
  could). No Add button with no signal.
- The list is fetched in the background, so an admin whose two-step login is
  not done gets an empty list (`locked`), not the two-step dialog; the page
  shows one line with a button to set it up or enter the code. Adding a note
  still asks for two-step login.
- Audit: `matter.notes.view_left_behind` (which notes were shown, only when
  there were any) and `matter.notes.assign_left_behind` (the case). Never
  the note text.
- Deleting an account removes the person's loose notes only from firms
  nobody else is in (their own as sole member, or an earlier firm now
  empty). Loose notes in a firm with others stay, so the delete is refused.
  The refusal says to deactivate instead (a suspended member has not left,
  so suspending would keep the notes private).
  Deleting a firm with its last member also removes the firm's other note
  files from storage.
- Known, not changed: a note a firm admin added to a case keeps its author;
  if that person later asks for erasure, the purge of all users due that day
  fails on the author key (one statement for everyone). Fix with a per-user
  purge (separate item).

## One file, one note (0174)

- `0174_case_notes_file_unique.sql`: partial unique index on
  `case_notes.storage_key`. Finalize already refused a used key; two saves at
  the same moment now also end with one note, the other refused (404, not
  500). Production had no notes with files on 2026-12-30.

## Tests

- API integration tests (PGlite): my-notes 13 and access-content 8 pass.
- Web unit tests: my-notes (17) and court-outbox/court-store pass. The full
  web suite passes: 121 files, 18,940 tests.
- Browser test (scratchpad notes.mjs, fake API) covered four cases: iPad,
  a phone with no signal, handwriting with no signal, and a computer in two
  columns with "From my notes" and "My notes". All checks pass.
- Not tested: a real iPad with an Apple Pencil, a real S Pen device, and the
  real Claude handwriting read against live credits.
