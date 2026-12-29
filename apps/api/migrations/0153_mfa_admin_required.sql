-- =============================================================================
-- 0153_mfa_admin_required.sql
-- =============================================================================
-- Two-step login (TOTP) is required for admins (review item 18, approved by
-- the owner 2026-12-29). It stays optional for everyone else.
--
-- "Admin" = a DifAi superadmin, or a firm admin (system Firm Admin role, the
-- legacy 'Firm Admin' / 'Managing Partner' role text, or a holder of
-- admin.users / admin.roles / admin.billing). The rule lives in the API
-- (src/services/mfa-policy.service.ts), not here.
--
-- An admin without two-step login is never locked out at once: they get 14
-- days from the first time they are shown the requirement. This column holds
-- that start. NULL = not shown yet (or not an admin). It is cleared when a
-- superadmin resets the user's two-step login, so the 14 days start again.
--
-- After the 14 days, admin routes answer 403 mfa_setup_required; everything
-- else keeps working.
--
-- Idempotent: safe to run again.
-- =============================================================================

alter table users add column if not exists mfa_required_since timestamptz;

-- A sign-in challenge dies after 5 wrong codes (the IP rate limit alone lets
-- a spread-out attacker keep guessing within the 5-minute window).
alter table mfa_pending_challenges add column if not exists failed_attempts integer not null default 0;
