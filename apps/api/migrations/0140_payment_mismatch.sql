-- A payment whose amount does not match what was ordered (code review item 23).
-- The plan / credits are still NOT granted; the payment is recorded for review
-- (billing event 'payment_mismatch'), the owner is alerted once, and the buyer
-- sees "we are checking it" instead of a spinner. Additive and safe to re-run.

-- 1. One more billing event kind.
alter table billing_events drop constraint if exists billing_events_kind_check;
alter table billing_events add constraint billing_events_kind_check check (kind in (
  'signup', 'checkout_started', 'subscription_active', 'renewed',
  'plan_changed', 'payment_failed', 'on_hold', 'cancelled', 'expired', 'pack_bought',
  'payment_mismatch'));

-- 2. What we expected to be paid (amount_paise holds what was actually paid).
alter table billing_events add column if not exists expected_paise bigint;

-- 3. One review row per Razorpay payment, however often the webhook retries
--    (under the same or a new event id): the insert does nothing the second time,
--    so the owner is alerted once.
create unique index if not exists billing_events_payment_mismatch_once
  on billing_events (provider_ref) where kind = 'payment_mismatch';
