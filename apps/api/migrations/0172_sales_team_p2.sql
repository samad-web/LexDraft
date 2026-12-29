-- Sales team, Phase 2 (build-docs/features/sales-team.md, owner 2026-12-30).
--
-- Manager-rep chat, working hours and time off, the lead's language for
-- round-robin, visit check-in, the 8:30 morning email. Builds on 0170.
-- 0171 is My Notes (another branch).

-- 1. Team chat: one room for everyone, and two-person chats.
create table if not exists sales_chat_threads (
  id               uuid primary key default gen_random_uuid(),
  kind             text not null check (kind in ('team', 'direct')),
  -- Direct chats only: the two people, smaller id first (one chat per pair).
  user_low         uuid references users(id) on delete cascade,
  user_high        uuid references users(id) on delete cascade,
  last_message_at  timestamptz,
  created_at       timestamptz not null default now(),
  constraint sales_chat_threads_shape check (
    (kind = 'team' and user_low is null and user_high is null)
    or (kind = 'direct' and user_low is not null and user_high is not null and user_low < user_high))
);
create unique index if not exists sales_chat_threads_team_key on sales_chat_threads (kind) where kind = 'team';
create unique index if not exists sales_chat_threads_pair_key on sales_chat_threads (user_low, user_high) where kind = 'direct';
create index if not exists sales_chat_threads_high_idx on sales_chat_threads (user_high) where kind = 'direct';
insert into sales_chat_threads (kind) select 'team' where not exists (select 1 from sales_chat_threads where kind = 'team');

create table if not exists sales_chat_messages (
  id          uuid primary key default gen_random_uuid(),
  thread_id   uuid not null references sales_chat_threads(id) on delete cascade,
  author_id   uuid references users(id) on delete set null,
  body        text not null check (length(btrim(body)) between 1 and 4000),
  -- "About this deal": shown as a link only to people who can see the lead.
  lead_id     uuid references crm_leads(id) on delete set null,
  created_at  timestamptz not null default now()
);
create index if not exists sales_chat_messages_thread_idx on sales_chat_messages (thread_id, created_at desc);

create table if not exists sales_chat_reads (
  thread_id     uuid not null references sales_chat_threads(id) on delete cascade,
  user_id       uuid not null references users(id) on delete cascade,
  last_read_at  timestamptz not null default now(),
  primary key (thread_id, user_id)
);

-- 2. Availability: each person's working hours (null = the company's,
--    Mon-Sat 10:00-19:00 IST) and days off. Round-robin and demo slots
--    skip people who are off.
alter table sales_staff add column if not exists work_hours jsonb;
alter table sales_staff drop constraint if exists sales_staff_work_hours_shape;
alter table sales_staff add constraint sales_staff_work_hours_shape
  check (work_hours is null or (jsonb_typeof(work_hours) = 'object' and work_hours ? 'days' and work_hours ? 'from' and work_hours ? 'to'));
-- The 8:30 morning email (on unless the person turns it off).
alter table sales_staff add column if not exists morning_email boolean not null default true;

create table if not exists sales_time_off (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null references users(id) on delete cascade,
  starts_on      date not null,
  ends_on        date not null,
  note           text check (note is null or length(note) <= 300),
  created_by_id  uuid references users(id) on delete set null,
  cancelled_at   timestamptz,
  created_at     timestamptz not null default now(),
  constraint sales_time_off_dates check (ends_on >= starts_on and ends_on - starts_on <= 90)
);
create index if not exists sales_time_off_user_idx on sales_time_off (user_id, ends_on) where cancelled_at is null;

-- 3. The lead's language (e.g. 'ta', 'en'), matched against
--    sales_staff.languages by round-robin, and used to pick Tamil templates.
alter table crm_leads add column if not exists language text;
alter table crm_leads drop constraint if exists crm_leads_language_check;
alter table crm_leads add constraint crm_leads_language_check check (language is null or language ~ '^[a-z]{2}$');

-- 4. Visits: "on my way", check-in with the phone's location (taken only when
--    the rep presses Check in, never tracked), check-out. site_* is the
--    meeting place, read from the map link when it has coordinates.
alter table crm_meetings add column if not exists on_way_at          timestamptz;
alter table crm_meetings add column if not exists checkin_at         timestamptz;
alter table crm_meetings add column if not exists checkin_lat        double precision;
alter table crm_meetings add column if not exists checkin_lng        double precision;
alter table crm_meetings add column if not exists checkin_accuracy_m integer;
alter table crm_meetings add column if not exists checkin_distance_m integer;
alter table crm_meetings add column if not exists checkout_at        timestamptz;
alter table crm_meetings add column if not exists site_lat           double precision;
alter table crm_meetings add column if not exists site_lng           double precision;
alter table crm_meetings drop constraint if exists crm_meetings_checkin_coords;
alter table crm_meetings add constraint crm_meetings_checkin_coords check (
  (checkin_lat is null or checkin_lat between -90 and 90) and (checkin_lng is null or checkin_lng between -180 and 180)
  and (site_lat is null or site_lat between -90 and 90) and (site_lng is null or site_lng between -180 and 180));

-- 5. The morning email goes once per person per day.
create table if not exists sales_morning_sent (
  user_id  uuid not null references users(id) on delete cascade,
  day      date not null,
  sent_at  timestamptz not null default now(),
  primary key (user_id, day)
);

-- 6. New team settings; values already set stay.
update platform_settings
set value = '{"matchCityLanguage": true, "morningEmail": true}'::jsonb || value
where key = 'sales_team' and jsonb_typeof(value) = 'object';

-- visits and templates
-- 7. A message template's language for Meta ('en', 'ta'...): sent as the
--    language when the template is submitted through Wasi. The Tamil copies of
--    the sales meeting templates (key suffix _ta) are 'ta'. Wasi sends a
--    template by its name, and each language copy has its own name.
alter table crm_message_templates add column if not exists language text not null default 'en';
alter table crm_message_templates drop constraint if exists crm_message_templates_language_check;
alter table crm_message_templates add constraint crm_message_templates_language_check check (language ~ '^[a-z]{2}(_[A-Z]{2})?$');
