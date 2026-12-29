-- =============================================================================
-- 0136_hearing_source.sql
-- =============================================================================
-- Where each hearing row came from, so an eCourts sync replaces only its own
-- rows and never the hearings an advocate typed in.
--
--   'ecourts'   written by the eCourts sync (case-sync.service.ts)
--   'next-date' made from the matter's typed next date (materializeCaseHearings)
--   'manual'    added by a person (hearing form, Court Mode, diary)
--
-- Until now every sync deleted ALL of a matter's hearings and re-inserted the
-- eCourts history, so manual hearings (and their assigned advocate) vanished.
--
-- ADDITIVE ONLY: one new column with a default; nothing is deleted.
-- Backfill: the sync inserts its rows in the same transaction that stamps
-- cases.ecourts_synced_at = now(), so the current eCourts rows are exactly the
-- hearings created at that instant. Everything else stays 'manual'.
-- =============================================================================

alter table hearings add column if not exists source text not null default 'manual';

update hearings h
   set source = 'ecourts'
  from cases c
 where c.id = h.case_id
   and c.ecourts_synced_at is not null
   and h.created_at = c.ecourts_synced_at
   and h.source = 'manual';

create index if not exists hearings_case_source_idx on hearings (case_id, source);
