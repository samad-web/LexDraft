-- =============================================================================
-- 0162_admin_accuracy.sql
-- =============================================================================
-- Admin numbers you can trust (build-docs/features/admin-accuracy.md).
--
-- 1. firms.internal: the owner marks a firm "Internal / test account" on the
--    firm page; it is then left out of every admin number. Who and when are
--    kept next to it. Nothing is marked here: the owner decides. Superadmin
--    firms, the test email / phone lists and demo firms are left out by the
--    rule in code (apps/api/src/lib/internal-accounts.ts) without a mark.
--
-- 2. crm_leads.last_contact_at means "a person at DifAi called or messaged
--    them". Until now a message FROM the lead also set it, so leads who wrote
--    in and got no reply looked contacted. The code now sets only
--    last_inbound_at for those; this repairs the rows already stored:
--      last_contact_at = the latest call that reached them or message sent by
--      a person (CALL that is not no answer / busy / wrong number; MESSAGE by
--      a user, or "WhatsApp sent from a phone" incl. flow manual steps),
--      otherwise null.
--    A value within a minute of that activity is kept as it is (the activity
--    row is written a moment after last_contact_at), so the no-response
--    automation's dedupe key does not move for leads that were really
--    contacted. Only rows that change are touched.
--
-- Additive and idempotent: safe to run again (the repair finds nothing left
-- to change on a second run).
-- =============================================================================

alter table firms add column if not exists internal boolean not null default false;
alter table firms add column if not exists internal_marked_by uuid references users(id) on delete set null;
alter table firms add column if not exists internal_marked_at timestamptz;
create index if not exists firms_internal_idx on firms (internal) where internal;

with person as (
  select a.lead_id, max(a.created_at) as at
  from crm_activities a
  where (a.type = 'CALL' and a.title not in ('Call: No answer', 'Call: Busy / cut the call', 'Call: Wrong number'))
     or (a.type = 'MESSAGE' and (a.user_id is not null or a.title like 'WhatsApp sent from a phone%'))
  group by a.lead_id
), target as (
  select l.id,
         case when l.last_contact_at is not null and p.at is not null
                   and abs(extract(epoch from (l.last_contact_at - p.at))) <= 60
              then l.last_contact_at
              else p.at end as at
  from crm_leads l left join person p on p.lead_id = l.id
)
update crm_leads l set last_contact_at = t.at
from target t
where t.id = l.id and l.last_contact_at is distinct from t.at;

-- 3. A ₹0 custom plan given after an earlier free account had ended left the
--    old end mark on a firm that is free again (complimentary = true). The
--    "Free accounts" rule (FREE_NOW) needs it clear. Code fixed in the same
--    change (custom-plan.service); this clears rows already stored.
update firms set complimentary_ended_at = null
where complimentary and complimentary_ended_at is not null;

-- 4. Internal / test leads and demo bookings (admin accuracy, part 3): the
--    owner marks a lead or a demo booking "Internal / test" on its page; it is
--    then left out of every admin number, like a marked firm. Who and when are
--    kept next to it. Nothing is marked here: company addresses (difai.in,
--    sirahdigital.in) and the test lists are left out by the rule in code
--    (lib/internal-accounts.ts) without a mark.
alter table crm_leads add column if not exists internal boolean not null default false;
alter table crm_leads add column if not exists internal_marked_by uuid references users(id) on delete set null;
alter table crm_leads add column if not exists internal_marked_at timestamptz;
create index if not exists crm_leads_internal_idx on crm_leads (internal) where internal;

alter table demo_requests add column if not exists internal boolean not null default false;
alter table demo_requests add column if not exists internal_marked_by uuid references users(id) on delete set null;
alter table demo_requests add column if not exists internal_marked_at timestamptz;
create index if not exists demo_requests_internal_idx on demo_requests (internal) where internal;
