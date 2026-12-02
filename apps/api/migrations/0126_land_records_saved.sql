-- land-saved-copies (build-docs/features/land-saved-copies.md). Additive.
-- The latest government copy of each land record a firm fetched, so it still
-- opens when eservices.tn.gov.in is down. The PDF itself is in storage
-- (encrypted like every document); this row holds no owner names - only the
-- location / survey label the advocate searched.
create table if not exists land_records_saved (
  id uuid primary key default gen_random_uuid(),
  firm_id uuid not null references firms(id) on delete cascade,
  user_id uuid references users(id) on delete set null,
  service text not null,
  land_key text not null,
  label text not null,
  summary jsonb not null default '{}'::jsonb,
  storage_key text not null,
  file_size integer not null,
  fetched_at timestamptz not null default now()
);
create unique index if not exists land_records_saved_land_idx on land_records_saved (firm_id, service, land_key);
create index if not exists land_records_saved_recent_idx on land_records_saved (firm_id, fetched_at desc);
