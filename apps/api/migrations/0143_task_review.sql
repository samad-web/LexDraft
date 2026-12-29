-- =============================================================================
-- 0143_task_review.sql
-- =============================================================================
-- Task "Submit for review" and approval (owner 2026-12-29).
--
-- A firm plan has one admin and a few advocates. The admin assigns a task, the
-- advocate does the work and submits it for review with a note and, if they
-- like, the work itself (documents in Documents: an uploaded file, or the Word
-- copy of a saved draft). Whoever assigned it, or a firm admin, approves it
-- (Done) or sends it back (In progress) with a comment. Each step is kept here
-- as the task's history, shown in the task's detail; plain comments on a task
-- are kept here too (tasks.comments_count counts the entries with a note).
--
--   kind          submitted | approved | sent_back | comment
--   note          the submission note, the send-back comment or the comment
--   document_ids  json array of documents.id linked when submitting; names are
--                 read from documents at read time (a document moved to the Bin
--                 shows as such, one deleted for good drops out)
--   actor_name    the actor's name at the time, kept if the user is removed
--
-- ADDITIVE and safe to re-run: "if not exists" table and index. Nothing
-- existing is changed.
-- =============================================================================

create table if not exists task_events (
  id             uuid primary key default gen_random_uuid(),
  firm_id        uuid not null references firms(id) on delete cascade,
  task_id        uuid not null references tasks(id) on delete cascade,
  actor_user_id  uuid references users(id) on delete set null,
  actor_name     text not null default '',
  kind           text not null
                   check (kind in ('submitted', 'approved', 'sent_back', 'comment')),
  note           text not null default '',
  document_ids   jsonb not null default '[]'::jsonb,
  created_at     timestamptz not null default now()
);

create index if not exists task_events_task_idx
  on task_events (task_id, created_at);
