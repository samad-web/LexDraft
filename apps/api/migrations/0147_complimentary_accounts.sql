-- Free (complimentary) accounts given from the admin (build-docs/features/complimentary-accounts.md).
-- Until now a free account was made by a root script on the server
-- (/root/make-comp-account.js): paid plan at ₹0, 100000 credits, renews in
-- 10 years, and one ₹0 billing event with the note 'complimentary'. Nothing
-- marked the firm as free, so it showed up as a paying Advocate firm, and no
-- one was reminded to follow it up. Additive and safe to re-run.

-- 1. The firm is on a free account right now, who gave it, why and until when.
alter table firms add column if not exists complimentary boolean not null default false;
alter table firms add column if not exists complimentary_granted_by uuid references users(id) on delete set null;
alter table firms add column if not exists complimentary_granted_at timestamptz;
alter table firms add column if not exists complimentary_note text;
-- Who asked for it (free text: "Riyaz", "Bar association", ...).
alter table firms add column if not exists complimentary_requested_by text;
-- Null = no end date (renews_at is then set 10 years ahead, like the script did).
alter table firms add column if not exists complimentary_until timestamptz;
-- Set when free access was ended by hand (complimentary is then false).
alter table firms add column if not exists complimentary_ended_at timestamptz;
create index if not exists firms_complimentary_idx on firms (complimentary) where complimentary;

-- 2. Two more billing event kinds: free access given / ended (always ₹0).
alter table billing_events drop constraint if exists billing_events_kind_check;
alter table billing_events add constraint billing_events_kind_check check (kind in (
  'signup', 'checkout_started', 'subscription_active', 'renewed',
  'plan_changed', 'payment_failed', 'on_hold', 'cancelled', 'expired', 'pack_bought',
  'payment_mismatch', 'complimentary', 'complimentary_ended'));

-- 3. Sales tasks can belong to a firm (a free account may have no WhatsApp
--    number, so no lead), and carry a key so the same task is never made twice.
alter table crm_tasks add column if not exists firm_id uuid references firms(id) on delete cascade;
alter table crm_tasks add column if not exists ref_key text;
create unique index if not exists crm_tasks_ref_key_idx on crm_tasks (ref_key) where ref_key is not null;
create index if not exists crm_tasks_firm_idx on crm_tasks (firm_id, done, due_at) where firm_id is not null;

-- 4. Backfill: firms the script made free (₹0 billing event noted
--    'complimentary', no monthly revenue). The first one was made 2026-12-28.
--    A renewal date more than 5 years away means "no end date".
update firms f set
  complimentary = true,
  complimentary_granted_at = coalesce(f.complimentary_granted_at, e.created_at),
  complimentary_note = coalesce(f.complimentary_note, 'Given by the server script before the admin page existed'),
  complimentary_until = case when f.renews_at is null or f.renews_at > now() + interval '5 years' then null else f.renews_at end
from (
  select distinct on (firm_id) firm_id, created_at
  from billing_events
  where note ilike '%complimentary%' and coalesce(amount_paise, amount_inr::bigint * 100, 0) = 0
  order by firm_id, created_at
) e
where e.firm_id = f.id
  and coalesce(f.mrr_inr, 0) = 0
  and not coalesce(f.free_plan, false)
  and not f.complimentary
  and f.complimentary_ended_at is null;

-- Their ₹0 "plan active" events become 'complimentary', so the activation
-- funnel and the billing page stop counting them as payments.
update billing_events set kind = 'complimentary'
where kind in ('subscription_active', 'plan_changed')
  and note ilike '%complimentary%'
  and coalesce(amount_paise, amount_inr::bigint * 100, 0) = 0;
