-- =============================================================================
-- 0149_legal_pack_emails.sql
-- =============================================================================
-- Terms of Service + Privacy Policy PDF by email (build-docs/features/legal-pack-email.md).
-- Owner 2026-12-29: everyone who signs up and pays, the first time, gets the
-- Terms and Privacy conditions as one PDF at the email they signed in with.
-- Free (complimentary) accounts get it when the account is given.
--
-- One row per attempt (the `legal.pack_email` job, the admin "Send again"
-- button, the backfill script):
--   reason   first_payment | complimentary | manual_resend
--   status   sent | failed | skipped (no SMTP, test account, superadmin)
--
-- Once per version: an automatic send of the same document version reaches a
-- user at most once (unique index below). An admin "Send again"
-- (reason manual_resend) is deliberately outside that rule.
--
-- Rows are kept when the user or firm is deleted (email is copied in): they
-- record which document was sent to whom. Additive and idempotent.
-- =============================================================================

create table if not exists legal_pack_emails (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid references users(id) on delete set null,
  firm_id        uuid references firms(id) on delete set null,
  email          text not null,
  legal_version  text not null,
  reason         text not null,
  status         text not null,
  error          text,
  created_at     timestamptz not null default now(),
  sent_at        timestamptz
);

do $$ begin
  alter table legal_pack_emails add constraint legal_pack_emails_reason_check
    check (reason in ('first_payment', 'complimentary', 'manual_resend'));
exception when duplicate_object then null; end $$;

do $$ begin
  alter table legal_pack_emails add constraint legal_pack_emails_status_check
    check (status in ('sent', 'failed', 'skipped'));
exception when duplicate_object then null; end $$;

-- The same version goes once per user (automatic sends only).
create unique index if not exists legal_pack_emails_once_idx
  on legal_pack_emails (user_id, legal_version)
  where status = 'sent' and reason <> 'manual_resend';

create index if not exists legal_pack_emails_created_idx on legal_pack_emails (created_at desc);
create index if not exists legal_pack_emails_firm_idx on legal_pack_emails (firm_id, created_at desc);
create index if not exists legal_pack_emails_user_idx on legal_pack_emails (user_id, created_at desc);
