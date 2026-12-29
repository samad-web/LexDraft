-- =============================================================================
-- 0154_background_draft_runs.sql
-- =============================================================================
-- Background drafts (background-draft.service.ts) keep running after the
-- advocate's tab closes. Until now they lived only in the API's memory, so a
-- draft lost to a crash, or still running when a deploy's one-minute drain
-- ran out, vanished without a word. A dropped one (the AI failed, it came back
-- empty, or it ran past the 10-minute limit) was silent too.
--
-- One row per draft that moved to the background. The API process running it
-- refreshes heartbeat_at every 30 seconds. When it ends, the row gets ended_at
-- and an outcome. A row whose heartbeat is more than 3 minutes old and has no
-- ended_at belongs to a process that is gone: any API process marks it 'lost'
-- and tells the advocate (nothing was charged; the charge is taken only when
-- the draft is saved).
--
-- outcome:
--   saved     - saved to My drafts and charged (the advocate was told)
--   dropped   - stopped without a save: the AI failed, an empty result, the
--               time limit, or a failed save/charge (the advocate is told)
--   cancelled - the advocate pressed Stop (no notice)
--   lost      - the process went away (crash, or a deploy's drain ran out)
--
-- Rows are kept 30 days (the same sweep removes older ones).
--
-- ADDITIVE ONLY: one new table and an index. Safe to run again.
-- =============================================================================

create table if not exists background_draft_runs (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references users(id) on delete cascade,
  firm_id      uuid references firms(id) on delete cascade,
  -- Which API process runs it (random per process start).
  instance_id  text not null,
  started_at   timestamptz not null default now(),
  heartbeat_at timestamptz not null default now(),
  ended_at     timestamptz,
  outcome      text check (outcome in ('saved', 'dropped', 'cancelled', 'lost'))
);

create index if not exists background_draft_runs_open_idx
  on background_draft_runs (heartbeat_at) where ended_at is null;
