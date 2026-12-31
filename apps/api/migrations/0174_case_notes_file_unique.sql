-- =============================================================================
-- 0174_case_notes_file_unique.sql  (my-notes follow-up, owner 2026-12-30)
-- =============================================================================
-- One uploaded file belongs to one note. The finalize step already refuses
-- a file that is behind another note (my-notes review fix); this makes the
-- database refuse it too, so two saves at the same moment cannot both win.
--
-- Production on 2026-12-30: 5 notes, none with a file, so nothing clashes.
-- Partial index: typed notes have no file (storage_key null) and stay free.
-- Safe to run twice; no data changes.
-- =============================================================================

create unique index if not exists case_notes_storage_key_uniq
  on case_notes (storage_key)
  where storage_key is not null;
