-- Sales pipeline, automations and WhatsApp flows (build-docs/features/sales-pipeline.md).
-- Replaces the 7-day WhatsApp nurture of 0132, which never went live
-- (never approved: no enrolments, no sends). Owner 2026-12-28: "remove the old flow".

-- 1. The old nurture.
drop table if exists nurture_sends;
drop table if exists nurture_enrollments;
drop table if exists nurture_messages;
delete from platform_settings where key = 'nurture';

-- 2. Leads: DifAi's own prospects (sign-ups, demo bookings, WhatsApp
--    enquiries). Not the advocates' client `leads` table of 0005.
create sequence if not exists crm_lead_code_seq;

create table if not exists crm_leads (
  id                uuid primary key default gen_random_uuid(),
  code              text not null unique default ('LD-' || lpad(nextval('crm_lead_code_seq')::text, 5, '0')),
  name              text not null check (length(btrim(name)) > 0),
  phone             text not null unique,            -- E.164, e.g. +919876543210
  email             text,
  city              text,
  source            text not null default 'OTHER'
                    check (source in ('SIGNUP', 'DEMO', 'WHATSAPP', 'WEBSITE', 'REFERRAL', 'MANUAL', 'OTHER')),
  account_type      text check (account_type in ('advocate', 'chambers', 'firm', 'student')),
  stage             text not null default 'NEW',     -- keys in src/lib/sales/stages.ts
  temperature       text not null default 'COLD' check (temperature in ('HOT', 'WARM', 'COLD')),
  value             numeric(12, 2),                  -- expected monthly value, summed per column
  deal_value        numeric(12, 2),                  -- set on WON
  lost_reason       text,
  won_at            timestamptz,
  message_opt_in    boolean not null default true,
  assigned_to_id    uuid references users(id) on delete set null,
  user_id           uuid unique references users(id) on delete set null,
  firm_id           uuid references firms(id) on delete set null,
  demo_request_id   uuid references demo_requests(id) on delete set null,
  next_follow_up_at timestamptz,
  -- A person spoke to, or heard from, the customer. Automated sends never set it.
  last_contact_at   timestamptz,
  -- The customer's last WhatsApp message: free text is allowed for 24 hours after it.
  last_inbound_at   timestamptz,
  note              text,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);
create index if not exists crm_leads_stage_idx on crm_leads (stage, updated_at desc);
create index if not exists crm_leads_contact_idx on crm_leads (last_contact_at);
drop trigger if exists trg_crm_leads_updated on crm_leads;
create trigger trg_crm_leads_updated before update on crm_leads for each row execute function set_updated_at();

create table if not exists crm_activities (
  id         uuid primary key default gen_random_uuid(),
  lead_id    uuid not null references crm_leads(id) on delete cascade,
  user_id    uuid references users(id) on delete set null,
  type       text not null,                          -- STAGE_CHANGE | AUTOMATION | MESSAGE | CALL | NOTE | FLOW | SYSTEM
  title      text not null,
  body       text,
  created_at timestamptz not null default now()
);
create index if not exists crm_activities_lead_idx on crm_activities (lead_id, created_at desc);

create table if not exists crm_tasks (
  id             uuid primary key default gen_random_uuid(),
  lead_id        uuid references crm_leads(id) on delete cascade,
  assigned_to_id uuid references users(id) on delete set null,
  title          text not null,
  due_at         timestamptz not null,
  priority       text not null default 'NORMAL' check (priority in ('LOW', 'NORMAL', 'HIGH')),
  done           boolean not null default false,
  done_at        timestamptz,
  created_at     timestamptz not null default now()
);
create index if not exists crm_tasks_open_idx on crm_tasks (done, due_at);

create table if not exists crm_notifications (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references users(id) on delete cascade,
  lead_id    uuid references crm_leads(id) on delete cascade,
  title      text not null,
  body       text,
  read       boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists crm_notifications_user_idx on crm_notifications (user_id, read, created_at desc);

-- 3. WhatsApp messages and their templates.
create table if not exists crm_message_templates (
  id            uuid primary key default gen_random_uuid(),
  key           text not null unique check (key ~ '^[a-z0-9_]{1,60}$'),
  name          text not null,
  body          text not null check (length(body) between 1 and 1024),  -- {{variables}}
  wasi_template text,                                -- Meta-approved template for outside the 24-hour window
  active        boolean not null default true,
  updated_at    timestamptz not null default now()
);
drop trigger if exists trg_crm_message_templates_updated on crm_message_templates;
create trigger trg_crm_message_templates_updated before update on crm_message_templates for each row execute function set_updated_at();

-- 4. Automation rules (WHEN / IF / THEN).
create table if not exists automation_rules (
  id            uuid primary key default gen_random_uuid(),
  name          text not null,
  description   text,
  trigger       text not null,
  conditions    jsonb not null default '[]',
  actions       jsonb not null default '[]',
  delay_minutes integer not null default 0,         -- scheduled triggers only
  active        boolean not null default true,
  run_count     integer not null default 0,
  last_run_at   timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index if not exists automation_rules_trigger_idx on automation_rules (trigger, active);
drop trigger if exists trg_automation_rules_updated on automation_rules;
create trigger trg_automation_rules_updated before update on automation_rules for each row execute function set_updated_at();

-- One row per rule and event. The unique key is what stops a rule running twice.
create table if not exists automation_runs (
  id         uuid primary key default gen_random_uuid(),
  rule_id    uuid not null references automation_rules(id) on delete cascade,
  ref_key    text not null,
  status     text not null default 'OK' check (status in ('OK', 'ERROR')),
  detail     text,
  created_at timestamptz not null default now(),
  unique (rule_id, ref_key)
);
create index if not exists automation_runs_created_idx on automation_runs (created_at);

-- 5. WhatsApp flows: send, wait, branch on the reply.
create table if not exists wa_flows (
  id           uuid primary key default gen_random_uuid(),
  name         text not null,
  description  text,
  active       boolean not null default false,
  graph        jsonb not null default '{"nodes":[],"edges":[]}',
  settings     jsonb not null default '{}',
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
drop trigger if exists trg_wa_flows_updated on wa_flows;
create trigger trg_wa_flows_updated before update on wa_flows for each row execute function set_updated_at();

create table if not exists wa_flow_runs (
  id              uuid primary key default gen_random_uuid(),
  flow_id         uuid not null references wa_flows(id) on delete cascade,
  lead_id         uuid not null references crm_leads(id) on delete cascade,
  ref_key         text not null,                    -- the event that started it
  status          text not null default 'ACTIVE'
                  check (status in ('ACTIVE', 'WAITING_REPLY', 'COMPLETED', 'STOPPED', 'FAILED')),
  current_node_id text,
  next_run_at     timestamptz,                       -- a wait ends, or a reply times out
  locked_until    timestamptz,                       -- one worker advances a run at a time
  stop_reason     text,
  started_at      timestamptz not null default now(),
  ended_at        timestamptz,
  unique (flow_id, ref_key)
);
-- A lead is in a flow at most once at a time.
create unique index if not exists wa_flow_runs_live_key on wa_flow_runs (flow_id, lead_id) where status in ('ACTIVE', 'WAITING_REPLY');
create index if not exists wa_flow_runs_due_idx on wa_flow_runs (status, next_run_at);
create index if not exists wa_flow_runs_lead_idx on wa_flow_runs (lead_id, started_at desc);

create table if not exists wa_flow_steps (
  id         uuid primary key default gen_random_uuid(),
  run_id     uuid not null references wa_flow_runs(id) on delete cascade,
  node_id    text not null,
  node_type  text not null,
  outcome    text not null,
  detail     text,
  created_at timestamptz not null default now()
);
create index if not exists wa_flow_steps_run_idx on wa_flow_steps (run_id, created_at);

create table if not exists crm_messages (
  id          uuid primary key default gen_random_uuid(),
  lead_id     uuid references crm_leads(id) on delete cascade,
  phone       text not null,
  direction   text not null check (direction in ('OUT', 'IN')),
  body        text not null,
  template_key text,
  status      text not null check (status in ('QUEUED', 'SENT', 'DELIVERED', 'READ', 'FAILED', 'SIMULATED', 'RECEIVED')),
  error       text,
  automated   boolean not null default false,
  flow_run_id uuid references wa_flow_runs(id) on delete set null,
  sent_by     uuid references users(id) on delete set null,
  wasi_id     text,                                  -- Wasi message id (outgoing)
  wamid       text unique,                           -- WhatsApp message id: dedupes webhook redeliveries
  created_at  timestamptz not null default now()
);
create index if not exists crm_messages_lead_idx on crm_messages (lead_id, created_at desc);
create index if not exists crm_messages_wasi_idx on crm_messages (wasi_id);

-- 6. Existing account owners and demo bookings become leads. No automation
--    runs for them (an import never fires triggers).
insert into crm_leads (name, phone, email, city, source, account_type, stage, user_id, firm_id, value, won_at, created_at)
select u.name, u.phone, u.email, u.city, 'SIGNUP',
  case when u.account_type = 'student' then 'student'
       when f.selected_plan = 'chambers' then 'chambers'
       when f.selected_plan in ('law_firm', 'enterprise') then 'firm'
       when f.selected_plan = 'advocate' or u.account_type = 'advocate' then 'advocate'
       when u.account_type = 'firm' then 'firm' end,
  case when f.plan_status = 'active' and not coalesce(f.free_plan, false) and coalesce(f.mrr_inr, 0) > 0 then 'WON'
       when f.selected_plan is not null and f.selected_plan <> 'free' then 'PLAN_CHOSEN'
       else 'NEW' end,
  u.id, u.firm_id,
  coalesce(nullif(f.mrr_inr, 0), case f.selected_plan when 'advocate' then 699 when 'chambers' then 1699 when 'law_firm' then 3699 end),
  case when f.plan_status = 'active' and not coalesce(f.free_plan, false) and coalesce(f.mrr_inr, 0) > 0 then now() end,
  u.created_at
from users u
join firms f on f.id = u.firm_id
where u.phone ~ '^\+[1-9][0-9]{7,14}$'
  and not u.is_superadmin
  and not coalesce(f.is_demo, false)
  and not exists (select 1 from users o where o.firm_id = u.firm_id and o.created_at < u.created_at)
on conflict (phone) do nothing;

insert into crm_leads (name, phone, email, city, source, stage, demo_request_id, created_at)
select distinct on (d.phone) d.name, d.phone, d.email, d.city, 'DEMO',
  case d.status when 'demoed' then 'DEMO_DONE' when 'lost' then 'LOST' when 'won' then 'WON'
       else case when d.scheduled_at is not null then 'DEMO_BOOKED' else 'NEW' end end,
  d.id, d.submitted_at
from demo_requests d
where d.phone ~ '^\+[1-9][0-9]{7,14}$'
order by d.phone, d.submitted_at desc
on conflict (phone) do update set demo_request_id = excluded.demo_request_id;

update crm_leads set lost_reason = 'Demo marked lost' where stage = 'LOST' and lost_reason is null;
