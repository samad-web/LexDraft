-- WhatsApp nurture v2 (build-docs/features/whatsapp-nurture-v2.md). Additive only.
-- 0146: 0142/0147/0148 are the admin dashboard branches, 0143/0144 are live,
-- 0145 is the unmerged signup-followup branch. The runner applies by name.

-- 1. Templates: what Meta needs to review them, and the review state we read back.
alter table crm_message_templates add column if not exists category text
  check (category in ('MARKETING', 'UTILITY'));
alter table crm_message_templates add column if not exists footer text check (footer is null or length(footer) <= 60);
alter table crm_message_templates add column if not exists buttons jsonb not null default '[]'::jsonb;
alter table crm_message_templates add column if not exists samples jsonb not null default '{}'::jsonb;
alter table crm_message_templates add column if not exists header_type text not null default 'NONE'
  check (header_type in ('NONE', 'VIDEO', 'DOCUMENT', 'IMAGE'));
alter table crm_message_templates add column if not exists header_media_key text;
alter table crm_message_templates add column if not exists wasi_template_id text;
alter table crm_message_templates add column if not exists wasi_status text
  check (wasi_status in ('pending', 'approved', 'rejected', 'paused', 'disabled'));
alter table crm_message_templates add column if not exists wasi_category text;
alter table crm_message_templates add column if not exists wasi_reason text;
alter table crm_message_templates add column if not exists wasi_submitted_at timestamptz;
alter table crm_message_templates add column if not exists wasi_status_at timestamptz;
-- Which seed list created the row (v2 rows are added once, never overwritten).
alter table crm_message_templates add column if not exists seed_key text;

-- 2. Leads: consent is its own record. message_opt_in stays the "has not sent
--    STOP" flag (it defaults to true, so it never meant consent).
alter table crm_leads add column if not exists whatsapp_consent_at timestamptz;
alter table crm_leads add column if not exists whatsapp_consent_source text;   -- signup_box | settings | whatsapp_reply | whatsapp_start | demo_form
-- "Stop promotions" / STOP: no more marketing; demo and payment messages still go.
alter table crm_leads add column if not exists marketing_opt_out_at timestamptz;
-- Where they came from, fixed at sign-up (lib/traffic-channel.ts) + the first page's topic.
alter table crm_leads add column if not exists channel text;
alter table crm_leads add column if not exists topic text;
-- A reply pauses nurture until this time, so a person answers before the next message.
alter table crm_leads add column if not exists paused_until timestamptz;
alter table crm_leads add column if not exists student_waitlist_at timestamptz;

-- 3. Messages: what kind of template went, and why an inbound one was not routed.
alter table crm_messages add column if not exists category text;
alter table crm_messages add column if not exists media_type text;            -- inbound voice note, image, document...
alter table crm_messages add column if not exists media_ref text;             -- Wasi media id or URL
alter table crm_messages alter column lead_id drop not null;                  -- unrouted inbound (shared number)
alter table crm_messages add column if not exists unrouted_reason text;

-- 4. Flows and rules seeded by code: found again by key, never duplicated.
alter table wa_flows add column if not exists seed_key text;
create unique index if not exists wa_flows_seed_key on wa_flows (seed_key) where seed_key is not null;
alter table automation_rules add column if not exists seed_key text;
create unique index if not exists automation_rules_seed_key on automation_rules (seed_key) where seed_key is not null;

-- 5. Demo requests: a booked call nobody answered.
alter table demo_requests drop constraint if exists demo_requests_status_chk;
alter table demo_requests add constraint demo_requests_status_chk
  check (status in ('new', 'contacted', 'demoed', 'won', 'lost', 'missed'));
-- A missed slot can be booked again by someone else.
drop index if exists demo_requests_scheduled_at_key;
create unique index if not exists demo_requests_scheduled_at_key
  on demo_requests (scheduled_at) where scheduled_at is not null and status not in ('lost', 'missed');

-- 6. Categories for the templates that existed before v2. Demo messages and the
--    replies to someone who wrote in are service/utility; the old nurture steps
--    are marketing (they now need consent, like every v2 marketing template).
update crm_message_templates set category = case
    when key in ('demo_confirmation', 'demo_reminder') or key like 'whatsapp\_%' then 'UTILITY'
    else 'MARKETING' end
  where category is null;
