-- Sales team (build-docs/features/sales-team.md, owner 2026-12-29).
--
-- Sales staff get their own login at /sales: an account with a sales role,
-- no firm and no superadmin rights. They work only on the leads and
-- meetings given to them (a manager sees the whole team). Number 0170 keeps
-- clear of 0150-0162, which other branches use.

-- 1. Who is sales staff. The role on users is what every request checks
--    (with the token claim); sales_staff holds the rest.
alter table users add column if not exists sales_role text;
alter table users drop constraint if exists users_sales_role_check;
alter table users add constraint users_sales_role_check
  check (sales_role is null or sales_role in ('rep', 'manager'));
-- Staff never belong to a customer firm and are never superadmins.
alter table users drop constraint if exists users_sales_role_no_firm;
alter table users add constraint users_sales_role_no_firm
  check (sales_role is null or (firm_id is null and is_superadmin = false));
-- 0043 made users.firm_id NOT NULL; only sales staff may be without a firm.
alter table users alter column firm_id drop not null;
alter table users drop constraint if exists users_firm_required;
alter table users add constraint users_firm_required check (firm_id is not null or sales_role is not null);
create index if not exists users_sales_role_idx on users (sales_role) where sales_role is not null;

create table if not exists sales_staff (
  user_id          uuid primary key references users(id) on delete cascade,
  phone            text,
  city             text,
  languages        text[] not null default '{}',
  -- Takes new deals when round-robin is on, and can be picked for demo slots.
  available        boolean not null default true,
  invited_by_id    uuid references users(id) on delete set null,
  invited_at       timestamptz not null default now(),
  -- Null until they set a password from the invite link.
  password_set_at  timestamptz,
  -- Changes on every invite, so an older invite link stops working.
  invite_nonce     text,
  removed_at       timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
drop trigger if exists trg_sales_staff_updated on sales_staff;
create trigger trg_sales_staff_updated before update on sales_staff for each row execute function set_updated_at();

-- 2. Assignment: when, accepted or not, and the full history.
alter table crm_leads add column if not exists assigned_at   timestamptz;
alter table crm_leads add column if not exists accepted_at   timestamptz;
-- Accept by this time (working minutes) or the lead goes back to the manager.
alter table crm_leads add column if not exists accept_due_at timestamptz;
create index if not exists crm_leads_assigned_idx on crm_leads (assigned_to_id, stage);
create index if not exists crm_leads_accept_due_idx on crm_leads (accept_due_at)
  where accept_due_at is not null and accepted_at is null;

create table if not exists crm_lead_assignments (
  id            uuid primary key default gen_random_uuid(),
  lead_id       uuid not null references crm_leads(id) on delete cascade,
  from_user_id  uuid references users(id) on delete set null,
  to_user_id    uuid references users(id) on delete set null,
  -- Null when the system did it (round-robin, accept timeout, staff removed).
  by_user_id    uuid references users(id) on delete set null,
  reason        text not null
                check (reason in ('manual', 'round_robin', 'accepted', 'returned', 'accept_timeout', 'staff_removed', 'demo_booking')),
  note          text,
  created_at    timestamptz not null default now()
);
create index if not exists crm_lead_assignments_lead_idx on crm_lead_assignments (lead_id, created_at desc);
create index if not exists crm_lead_assignments_to_idx on crm_lead_assignments (to_user_id, created_at desc);

-- 3. Meetings: in person, video, phone, WhatsApp or at an event.
create table if not exists crm_meetings (
  id               uuid primary key default gen_random_uuid(),
  lead_id          uuid not null references crm_leads(id) on delete cascade,
  assigned_to_id   uuid references users(id) on delete set null,
  demo_request_id  uuid references demo_requests(id) on delete set null,
  mode             text not null check (mode in ('VISIT', 'VIDEO', 'PHONE', 'WHATSAPP', 'EVENT')),
  starts_at        timestamptz not null,
  duration_min     integer not null default 45 check (duration_min between 5 and 480),
  address          text,
  map_url          text,
  join_url         text,
  status           text not null default 'SCHEDULED'
                   check (status in ('SCHEDULED', 'HELD', 'NO_SHOW', 'RESCHEDULED', 'CANCELLED')),
  -- The after-meeting form (SalesMeetingOutcome in packages/types/src/sales-team.ts).
  outcome          jsonb,
  outcome_at       timestamptz,
  outcome_by_id    uuid references users(id) on delete set null,
  -- The rep's "meeting in 15 min" alert went out.
  rep_alerted_at   timestamptz,
  note             text,
  created_by_id    uuid references users(id) on delete set null,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index if not exists crm_meetings_lead_idx on crm_meetings (lead_id, starts_at desc);
create index if not exists crm_meetings_rep_idx on crm_meetings (assigned_to_id, starts_at);
create index if not exists crm_meetings_due_idx on crm_meetings (starts_at) where status = 'SCHEDULED';
-- One meeting per rep per start time.
create unique index if not exists crm_meetings_rep_slot_key
  on crm_meetings (assigned_to_id, starts_at)
  where status = 'SCHEDULED' and assigned_to_id is not null;
drop trigger if exists trg_crm_meetings_updated on crm_meetings;
create trigger trg_crm_meetings_updated before update on crm_meetings for each row execute function set_updated_at();

-- 4. Demo slots: one per rep, not one for the whole company. The booking
--    service now counts bookings at a time against the free reps, under an
--    advisory lock (demo-booking.service.ts).
drop index if exists demo_requests_scheduled_at_key;
create index if not exists demo_requests_scheduled_at_idx
  on demo_requests (scheduled_at) where scheduled_at is not null and status <> 'lost';

-- 5. Alerts: what kind, and whether the pop-up needs an answer.
alter table crm_notifications add column if not exists kind        text not null default 'info';
alter table crm_notifications add column if not exists meeting_id  uuid references crm_meetings(id) on delete cascade;
alter table crm_notifications add column if not exists ack_required boolean not null default false;
alter table crm_notifications add column if not exists acked_at    timestamptz;

-- 6. Team settings (owner only). Round-robin starts off.
insert into platform_settings (key, value)
values ('sales_team', '{"roundRobin": false, "acceptMinutes": 10}'::jsonb)
on conflict (key) do nothing;
