# court-mode-draft-edit

## Purpose
Make small edits to a saved draft in court and send them later.

## Architecture
- Saved drafts (prepare) open in the Draft editor read from the store when offline; AI buttons disabled with the popup.
- Save → outbox op `draft.update` with the draft's version at open; server 409 if it changed → clash view (yours / current), advocate picks.

## Impact map
- DraftingView editor load/save paths, drafts routes (version check), outbox.

## Edge cases
- Draft not saved on the phone → "Needs internet".
- Teammate edits the same draft → clash view, nothing overwritten.

## Acceptance criteria
- Offline edit → visible offline → sent on reconnect; clash case shows both versions.
