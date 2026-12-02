-- court-mode-outbox (build-docs/features/court-mode-outbox.md). Additive.
-- Writes made offline in court are sent later and may be retried after a dropped
-- signal. Each carries a client key; the first answer is remembered so a retry
-- returns it instead of saving the note / hearing / photo twice. Rows older than
-- 7 days are removed by the API as it goes.
create table if not exists idempotency_keys (
  user_id    uuid not null references users(id) on delete cascade,
  key        text not null,
  status     integer,          -- null while the first request is still running
  body       jsonb,
  created_at timestamptz not null default now(),
  primary key (user_id, key)
);
create index if not exists idempotency_keys_created_idx on idempotency_keys (created_at);
