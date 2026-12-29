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
-- 2. share_links.document_id for links made before 0141.
--    0141 added share_links.document_id so binning a document revokes its
--    secure links, but links made before it have none. A link holds its own
--    copy of the file (storage key under shares/, never the document's), and
--    has no source id, so the only way back to its document is what the web
--    sent when the link was made from a stored document (DocumentViewerModal):
--    the document's file name and its bytes. A link is matched to a document
--    only when exactly ONE document of the same firm has
--      - that file name (as the API cleaned it: \r \n " \ / -> space,
--        trimmed, 200 characters),
--      - that exact file size, and
--      - was created no later than the link.
--    Links with two or more such documents (e.g. the same file in two cases,
--    or "Make a copy") are AMBIGUOUS and left alone; links with none (drafts
--    shared as a generated PDF, documents since purged or replaced) too.
--    Every link still without a document_id is looked at, not only those
--    made before 0141 was applied: an app or browser still running the old
--    web bundle keeps making links without one for a while, and a link made
--    from a draft (a generated PDF) has no stored document of that exact name
--    and size to match. Nothing is revoked here.
--
--    The counts (matched / ambiguous / no match, and how many matched links
--    are still open while their document is already in the Bin) are not
--    known when this is written (the production database is not reachable
--    from the build machine): the migration raises them as a NOTICE and
--    records them, on its first run, in the comment on
--    share_links.document_id (\d+ share_links, or col_description()).
--
-- ADDITIVE ONLY: one nullable column + index, one function + trigger, a
-- one-time backfill of drafts.case_id only (where it is null and the match is
-- unambiguous), and of share_links.document_id only (where it is null and the
-- match is unambiguous). Nothing is deleted or revoked. Safe to re-run.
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

-- ---- 2. share_links.document_id for links made before 0141 ------------------
do $$
declare
  v_matched   bigint;
  v_ambiguous bigint;
  v_none      bigint;
  v_binned    bigint;
  v_note      text;
begin
  with cand as (
    select s.id as link_id,
           count(d.id) as n,
           min(d.id::text)::uuid as doc_id
      from share_links s
      left join documents d
        on d.firm_id = s.firm_id
       and d.file_size = s.file_size
       and d.created_at <= s.created_at
       and s.file_name in (
             coalesce(nullif(d.file_name, ''), d.name),
             left(regexp_replace(regexp_replace(coalesce(nullif(d.file_name, ''), d.name),
                                                '[\r\n"\\/]+', ' ', 'g'),
                                 '^\s+|\s+$', '', 'g'), 200))
     where s.document_id is null
     group by s.id
  ), upd as (
    update share_links s
       set document_id = c.doc_id
      from cand c
     where s.id = c.link_id and c.n = 1 and s.document_id is null
    returning s.document_id, s.revoked_at, s.expires_at
  )
  select (select count(*) from upd),
         (select count(*) from cand where n > 1),
         (select count(*) from cand where n = 0),
         (select count(*) from upd u join documents d on d.id = u.document_id
           where d.deleted_at is not null and u.revoked_at is null and u.expires_at > now())
    into v_matched, v_ambiguous, v_none, v_binned;

  v_note := format(
    '0152 backfill (%s): %s link(s) with no document_id matched to their document; '
    '%s ambiguous (two or more documents with the same name and size) and %s with no matching '
    'document, left without a document_id. %s of the matched links are still open while their '
    'document is already in the Bin (not revoked by this migration).',
    to_char(now(), 'YYYY-MM-DD HH24:MI TZ'), v_matched, v_ambiguous, v_none, v_binned);
  raise notice '%', v_note;

  -- Keep the first run's counts (a re-run finds the matched ones done).
  if coalesce(col_description('share_links'::regclass,
       (select attnum from pg_attribute
         where attrelid = 'share_links'::regclass and attname = 'document_id')), '')
     not like '0152 backfill%' then
    execute format('comment on column share_links.document_id is %L', v_note);
  end if;
end $$;
