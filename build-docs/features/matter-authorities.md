# matter-authorities — DRAFT 2026-12-04

## Purpose
Advocates link the judgments (and the exact paras) they rely on to their own case, so research, drafting, hearings and the binder all use one list.

## Architecture
- Table `matter_authorities` (live app DB, additive migration, owner's go): id, firm_id, matter_id, judgment_source_key, para_nos int[], note, position, added_by, created_at. It references the corpus by `source_key` only (different DB, so no foreign key).
- "Add to case" from a search hit or the reader opens a sheet: pick the matter, the paras (pre-ticked from the hit) and a note.
- Matter → Authorities tab: reorder, edit the note, remove, open, copy the citation. Visible to the matter's team.
- Drafting reads the matter's authorities first (`compose-authorities.ts`) and cites them with para numbers.
- The diary hearing card shows "N authorities". `case-binder` builds its PDF from this list.

## Impact map
- Matters view and routes (firm scope check), DiaryView hearing card, compose-authorities / intake-compose (cite order), case-binder, team docs (activity), Court Mode offline cache (titles + notes only; reading needs a connection), credits (none).
- Risk: corpus unreachable → the list still shows the saved title and citation (stored on the row), and opening the judgment says "corpus unavailable".

## Edge cases
- Same judgment added twice to one matter → merge the paras and keep one row.
- Withheld after it was added → the row is greyed with "withdrawn from corpus", and drafting skips it.
- Matter deleted → its rows go with it. Another firm's matter id → 404.
- Para no. not in the judgment → rejected.

## Acceptance criteria
- Add / reorder / remove works, and a teammate sees the same list.
- A draft for the matter cites a saved authority with its para no., and the verified-citations check marks it verified.
- No cross-firm access (test).
- Black & white; usable with the keyboard and a screen reader; ≤640 px layout.
