-- =============================================================================
-- 0138_diary_case_link_adjourned.sql
-- =============================================================================
-- 1. Diary entries get a real link to their case.
--    Until now a diary row only carried the case title as text (case_label,
--    plus cnr), so a next date written in the diary never reached the
--    Calendar and the case page could not show the case's diary. This adds a
--    nullable `case_id`, filled the same way as migration 0089 fills tasks,
--    limitations and expenses (one unambiguous live case in the same firm by
--    CNR, else by title).
--
--    0089's fill_matter_link() is not reused as is: diary rows carry a CNR
--    (only limitations do there), and a case rename relabels diary rows, which
--    must not unlink them when the new title is shared with another case. So
--    diary rows get their own small trigger function: a linked row keeps its
--    link while its label (or CNR) still names that same case.
--
-- 2. A hearing can be marked adjourned.
--    hearings.outcome ('adjourned' for now; null = no outcome recorded),
--    hearings.adjourned_to (the date it was adjourned to) and
--    hearings.outcome_note (the optional reason).
--
-- 3. hearings.diary_entry_id: the diary entry whose next date made this
--    hearing (source = 'diary'), so correcting that next date moves the
--    hearing instead of leaving a second one behind. The eCourts sync only
--    deletes rows with source 'ecourts' / 'next-date', so 'diary' rows stay.
--
-- ADDITIVE ONLY: new nullable columns, indexes, one function + trigger and a
-- one-time backfill of the new diary_entries.case_id column (only where it is
-- null and the match is unambiguous). Nothing is deleted or rewritten.
-- Safe to re-run.
-- =============================================================================

-- ---- 1. diary_entries.case_id ----------------------------------------------
alter table diary_entries
  add column if not exists case_id uuid references cases(id) on delete set null;

create index if not exists diary_entries_case_id_idx
  on diary_entries (case_id) where case_id is not null;

-- Fill case_id on insert when not given; on update re-resolve when the label
-- or CNR changed, case_id was not set explicitly, and the label/CNR no longer
-- names the linked case.
create or replace function fill_diary_matter_link()
returns trigger
language plpgsql
as $$
begin
  if new.case_id is null then
    new.case_id := matter_id_for_label(new.firm_id, new.case_label, new.cnr);
  elsif tg_op = 'UPDATE'
        and (new.case_label is distinct from old.case_label
             or new.cnr is distinct from old.cnr)
        and new.case_id is not distinct from old.case_id
        and not exists (
          select 1 from cases c
           where c.id = new.case_id
             and c.deleted_at is null
             and (lower(trim(c.title)) = lower(trim(new.case_label))
                  or (nullif(trim(new.cnr), '') is not null
                      and upper(trim(c.cnr)) = upper(trim(new.cnr))))
        ) then
    new.case_id := matter_id_for_label(new.firm_id, new.case_label, new.cnr);
  end if;
  return new;
end;
$$;

do $$ begin
  create trigger trg_diary_entries_matter_link before insert or update on diary_entries
    for each row execute function fill_diary_matter_link();
exception when duplicate_object then null; end $$;

-- One-time backfill (diary_entries has no updated_at trigger to pause).
update diary_entries
   set case_id = matter_id_for_label(firm_id, case_label, cnr)
 where case_id is null
   and firm_id is not null
   and matter_id_for_label(firm_id, case_label, cnr) is not null;

-- ---- 2. hearing outcome -----------------------------------------------------
alter table hearings add column if not exists outcome      text;
alter table hearings add column if not exists adjourned_to date;
alter table hearings add column if not exists outcome_note text;

-- ---- 3. hearing made from a diary next date ---------------------------------
alter table hearings
  add column if not exists diary_entry_id uuid references diary_entries(id) on delete set null;

create index if not exists hearings_diary_entry_id_idx
  on hearings (diary_entry_id) where diary_entry_id is not null;
