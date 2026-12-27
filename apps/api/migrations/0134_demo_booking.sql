-- DifAi's own demo booking form (owner 2026-12-27, modelled on the NUSI
-- form): the visitor proves their WhatsApp number with a code, picks a day
-- and time, and the call is saved with its start time so the same slot is
-- never given twice.

alter table phone_otp_challenges drop constraint if exists phone_otp_challenges_purpose_check;
alter table phone_otp_challenges add constraint phone_otp_challenges_purpose_check
  check (purpose in ('signup', 'password_reset', 'demo'));

alter table demo_requests add column if not exists scheduled_at   timestamptz;
alter table demo_requests add column if not exists city           text;
alter table demo_requests add column if not exists practice_size  text;
alter table demo_requests add column if not exists is_advocate    boolean;
alter table demo_requests add column if not exists phone_verified boolean not null default false;
alter table demo_requests add column if not exists meet_url       text;

-- One booking per start time (a 'lost' request frees its slot).
create unique index if not exists demo_requests_scheduled_at_key
  on demo_requests (scheduled_at) where scheduled_at is not null and status <> 'lost';
