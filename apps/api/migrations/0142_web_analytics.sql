-- =============================================================================
-- 0142_web_analytics.sql
-- =============================================================================
-- First-party traffic analytics for the platform admin
-- (build-docs/features/admin-analytics.md): where visits come from and who is
-- active, inside /admin/analytics instead of GA4 / Clarity.
--
--   web_sessions        one row per browser / app session (30 min idle = new).
--                       The channel is decided once, on the session's first
--                       event, by lib/traffic-channel.ts. vid = random id kept
--                       in the visitor's own browser; user_id is filled in once
--                       a signed-in heartbeat arrives from that session.
--   web_events          page views and the few funnel events (signup_started,
--                       demo_opened). Heartbeats are NOT stored here.
--   user_activity_days  one row per signed-in user per IST day per platform
--                       (DAU / WAU / MAU).
--   demo_requests.came_from  where a demo booker came from (same shape as
--                       users.came_from, plus vid).
--
-- Privacy: no IP address and no user agent are stored, only a device class
-- (mobile / tablet / desktop). Retention: 13 months is enough for year-on-year;
-- rows older than that may be deleted by hand (no job yet):
--   delete from web_events   where at         < now() - interval '13 months';
--   delete from web_sessions where started_at < now() - interval '13 months';
--
-- Additive and idempotent. Nothing is backfilled.
-- =============================================================================

create table if not exists web_sessions (
  sid           text primary key,
  vid           text not null,
  user_id       uuid references users(id) on delete set null,
  started_at    timestamptz not null default now(),
  last_at       timestamptz not null default now(),
  channel       text not null,
  source        text not null,
  medium        text,
  campaign      text,
  term          text,
  content       text,
  ref_host      text,
  ref_code      text,
  landing_path  text,
  platform      text not null check (platform in ('web', 'android', 'ios')),
  device        text check (device in ('mobile', 'tablet', 'desktop')),
  page_views    integer not null default 0
);
create index if not exists web_sessions_started_idx on web_sessions (started_at);
create index if not exists web_sessions_last_idx on web_sessions (last_at);
create index if not exists web_sessions_vid_idx on web_sessions (vid, started_at);
create index if not exists web_sessions_user_idx on web_sessions (user_id) where user_id is not null;

create table if not exists web_events (
  id       bigserial primary key,
  sid      text not null,
  vid      text not null,
  user_id  uuid references users(id) on delete set null,
  type     text not null check (type in ('page_view', 'signup_started', 'demo_opened')),
  path     text,
  at       timestamptz not null default now()
);
create index if not exists web_events_at_idx on web_events (at);
create index if not exists web_events_sid_idx on web_events (sid);

create table if not exists user_activity_days (
  user_id   uuid not null references users(id) on delete cascade,
  day       date not null,               -- Asia/Kolkata calendar day
  platform  text not null check (platform in ('web', 'android', 'ios')),
  first_at  timestamptz not null default now(),
  last_at   timestamptz not null default now(),
  primary key (user_id, day, platform)
);
create index if not exists user_activity_days_day_idx on user_activity_days (day);

alter table demo_requests add column if not exists came_from jsonb;

-- Repair: sign-ups stored users.came_from as a JSON *string* inside the jsonb
-- (auth.service passed JSON.stringify(...) and the driver encoded it again), so
-- /admin/users showed "Direct" for everyone. Turn those back into objects.
-- Safe to re-run: only rows that are still strings are touched.
update users set came_from = (came_from #>> '{}')::jsonb
where jsonb_typeof(came_from) = 'string' and left(came_from #>> '{}', 1) = '{';

-- Sign-ups are linked to their visits by users.came_from->>'vid'.
create index if not exists users_came_from_vid_idx on users ((came_from->>'vid')) where came_from ? 'vid';
