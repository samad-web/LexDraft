-- =============================================================================
-- 0178_blog_manager.sql  (DifAi Blogs, owner 2026-12-31)
-- =============================================================================
-- What readers do on the public guide pages, and the separate blog manager app
-- at /blogs (build-docs/features/blog-manager.md). 0173-0177 are left for other
-- branches.
--
--   blog_staff              the blog managers. NOT rows in users: such an
--                           account opens nothing else in DifAi, and no DifAi
--                           account opens the blog manager.
--   blog_sign_in_codes      the 6-digit code emailed after the password.
--   guide_events            answers, path endings, needs, PDF downloads, shares, reactions.
--   guide_comments          public only once status = 'approved'.
--   guide_comment_replies   DifAi's answers under a comment.
--   guide_responses         private notes to DifAi, never shown on the site.
--
-- Privacy: no IP address and no user agent. vid / sid are the random ids the
-- page views already use (web_events). Passwords, codes and invite tokens are
-- stored only as hashes. Retention like web_events, 13 months, by hand:
--   delete from guide_events where at < now() - interval '13 months';
--   delete from guide_comments  where created_at < now() - interval '13 months';
--   delete from guide_responses where created_at < now() - interval '13 months';
--
-- Additive and idempotent. Nothing is backfilled.
-- =============================================================================

create table if not exists blog_staff (
  id                 uuid primary key default gen_random_uuid(),
  email              text not null unique check (email = lower(email)),
  name               text not null,
  -- Null until they set one from the invite link; null again once removed.
  password_hash      text,
  invite_token_hash  text unique,
  invite_expires_at  timestamptz,
  password_set_at    timestamptz,
  failed_count       integer not null default 0,
  locked_until       timestamptz,
  -- Goes up on a new password, a removal and a sign-out: older sessions stop.
  session_version    integer not null default 1,
  last_sign_in_at    timestamptz,
  removed_at         timestamptz,
  created_at         timestamptz not null default now()
);

create table if not exists blog_sign_in_codes (
  id          uuid primary key default gen_random_uuid(),
  staff_id    uuid not null references blog_staff(id) on delete cascade,
  code_hash   text not null,
  expires_at  timestamptz not null,
  attempts    integer not null default 0,
  used_at     timestamptz,
  created_at  timestamptz not null default now()
);
create index if not exists blog_sign_in_codes_staff_idx on blog_sign_in_codes (staff_id, created_at desc);

create table if not exists guide_events (
  id      bigserial primary key,
  sid     text not null,
  vid     text not null,
  slug    text not null,
  kind    text not null check (kind in ('check', 'check_done', 'path', 'need', 'pdf', 'share', 'reaction')),
  q       text,
  choice  text,
  ok      boolean,
  at      timestamptz not null default now()
);
create index if not exists guide_events_slug_at_idx on guide_events (slug, at);
create index if not exists guide_events_at_idx on guide_events (at);
-- "Was this the reader's first answer to this question?" and "their last reaction here?"
create index if not exists guide_events_first_idx on guide_events (vid, slug, kind, (coalesce(q, '')), id);

create table if not exists guide_comments (
  id          uuid primary key default gen_random_uuid(),
  slug        text not null,
  name        text not null,
  body        text not null,
  status      text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  vid         text,
  created_at  timestamptz not null default now(),
  decided_at  timestamptz,
  decided_by  uuid references blog_staff(id) on delete set null
);
create index if not exists guide_comments_slug_idx on guide_comments (slug, status, created_at desc);
create index if not exists guide_comments_status_idx on guide_comments (status, created_at desc);
create index if not exists guide_comments_created_idx on guide_comments (created_at desc);
create index if not exists guide_comments_vid_idx on guide_comments (vid, created_at) where vid is not null;

create table if not exists guide_comment_replies (
  id          uuid primary key default gen_random_uuid(),
  comment_id  uuid not null references guide_comments(id) on delete cascade,
  body        text not null,
  staff_id    uuid references blog_staff(id) on delete set null,
  created_at  timestamptz not null default now()
);
create index if not exists guide_comment_replies_comment_idx on guide_comment_replies (comment_id, created_at);

create table if not exists guide_responses (
  id          uuid primary key default gen_random_uuid(),
  slug        text not null,
  choice      text,
  body        text not null,
  vid         text,
  done_at     timestamptz,
  done_by     uuid references blog_staff(id) on delete set null,
  created_at  timestamptz not null default now()
);
create index if not exists guide_responses_slug_idx on guide_responses (slug, created_at desc);
create index if not exists guide_responses_created_idx on guide_responses (created_at desc);
create index if not exists guide_responses_open_idx on guide_responses (created_at desc) where done_at is null;
create index if not exists guide_responses_vid_idx on guide_responses (vid, created_at) where vid is not null;

-- Views of one page over time: the overview reads only the guides' own paths.
create index if not exists web_events_page_path_idx on web_events (path, at) where type = 'page_view';
