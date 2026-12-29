-- =============================================================================
-- 0152_drafts_case_link_share_link_backfill.sql
-- =============================================================================
-- Follow-ups to the case visibility work (0144), approved by the owner
-- 2026-12-29.
--
-- 1. drafts.case_id - a real link from a draft to its case.
--    A draft was filed to a case only by title (drafts.matter, 0064), so two
--    cases with the same title shared each other's drafts, and a draft filed
--    to a visible case was hidden when a private case had the same title.
--    This adds a nullable case_id, filled the way 0089 fills tasks and 0138
--    fills diary entries: exactly one live matter of the firm with that title
--    (matter_id_for_label), else null. Visibility uses case_id first and falls
--    back to the title only when case_id is null (drafts.service).
--
--    The trigger follows 0138 (fill_diary_matter_link): fill case_id on insert
--    when not given; on update re-resolve only when the title changed, case_id
--    was not set explicitly, and the new title no longer names the linked
--    case. So a case rename (which relabels the case's drafts) keeps them
--    linked even when the new title is shared with another case. A link to
--    another firm's case is never kept.
--
-- ADDITIVE ONLY: one nullable column + index, one function + trigger, and a
-- one-time backfill of the new column only (where it is null and the match is
-- unambiguous). Nothing is deleted or rewritten. Safe to re-run.
-- =============================================================================

-- ---- 1. drafts.case_id ---------------------------------------------------------
alter table drafts
  add column if not exists case_id uuid references cases(id) on delete set null;

create index if not exists drafts_case_id_idx
  on drafts (case_id) where case_id is not null;

create or replace function fill_draft_case_link()
returns trigger
language plpgsql
as $$
begin
  -- Never keep a link to another firm's case.
  if new.case_id is not null and not exists (
       select 1 from cases c where c.id = new.case_id and c.firm_id = new.firm_id) then
    new.case_id := null;
  end if;
  if new.case_id is null then
    new.case_id := matter_id_for_label(new.firm_id, new.matter);
  elsif tg_op = 'UPDATE'
        and new.matter is distinct from old.matter
        and new.case_id is not distinct from old.case_id
        and not exists (
          select 1 from cases c
           where c.id = new.case_id
             and c.deleted_at is null
             and nullif(trim(new.matter), '') is not null
             and lower(trim(c.title)) = lower(trim(new.matter))
        ) then
    -- Re-filed under another title without an explicit case_id ('' = unfiled).
    new.case_id := matter_id_for_label(new.firm_id, new.matter);
  end if;
  return new;
end;
$$;

-- One-time backfill. The updated_at trigger is paused so existing drafts keep
-- their timestamps (only case_id changes); only unambiguous matches are written.
alter table drafts disable trigger trg_drafts_updated;
update drafts
   set case_id = matter_id_for_label(firm_id, matter)
 where case_id is null
   and firm_id is not null
   and nullif(trim(matter), '') is not null
   and matter_id_for_label(firm_id, matter) is not null;
alter table drafts enable trigger trg_drafts_updated;

do $$ begin
  create trigger trg_drafts_case_link before insert or update on drafts
    for each row execute function fill_draft_case_link();
exception when duplicate_object then null; end $$;
