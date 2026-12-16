-- =============================================================================
-- 0131_users_came_from.sql
-- =============================================================================
-- Where a self-serve sign-up first came from (features/came-from.md), shown on
-- the superadmin Users page:
--
--   users.came_from   { ref, landing, firstSeen, utm_source, utm_medium,
--                       utm_campaign, utm_term, utm_content }, all optional.
--                     ref = host name of the site that sent the first visit
--                     (no path); landing = first DifAi page (no query).
--                     Null on accounts made before this, invited members and
--                     co-counsel guests.
--
-- Additive and idempotent. Nothing is backfilled.
-- =============================================================================

alter table users
  add column if not exists came_from jsonb;
