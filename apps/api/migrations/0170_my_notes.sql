-- =============================================================================
-- 0170_my_notes.sql  (my-notes, 2026-12-29)
-- =============================================================================
-- "My notes": an advocate can write a note before knowing which case it
-- belongs to (in court, on the phone, on an iPad with the Pencil) and add it
-- to a case later, or use it for a draft.
--
-- A note with no case (case_id null) is "not on a case yet". It is always
-- private: only its author sees it. Every reader that works per case
-- (case page, timeline, co-counsel, mock arguments, drafting) filters by
-- case_id = <case>, so these notes never appear there. The 0144 case
-- visibility clause already treats a null case id as visible.
--
-- Safe to run twice; no data changes.
-- =============================================================================

alter table case_notes alter column case_id drop not null;

-- Added NOT VALID (no full-table check under the strongest lock), then
-- validated with a lighter lock. Existing rows all have a case, so it passes.
do $$ begin
  alter table case_notes
    add constraint case_notes_loose_private
    check (case_id is not null or visibility = 'private') not valid;
exception when duplicate_object then null; end $$;
alter table case_notes validate constraint case_notes_loose_private;

-- The "My notes" list: one author's notes, most recently changed first.
create index if not exists case_notes_author_recent_idx
  on case_notes (author_user_id, updated_at desc);
