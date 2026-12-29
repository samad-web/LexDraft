-- =============================================================================
-- 0151 iPhone app push (2026-12-29, build-docs/features/mobile-push.md).
-- push_subscriptions.kind gains 'apns': the iPhone app's raw APNs device
-- token, sent straight to Apple (lib/apns.ts). 'fcm' stays the Android app's
-- Firebase token and 'web' a browser subscription. Existing rows keep their
-- kind (every native token stored so far came from Android). Additive and
-- idempotent: only the check constraint is widened.
-- =============================================================================
alter table push_subscriptions drop constraint if exists push_subscriptions_kind_chk;
alter table push_subscriptions add constraint push_subscriptions_kind_chk check (kind in ('web', 'fcm', 'apns'));
