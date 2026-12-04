-- =============================================================================
-- Admin v3 A1 (features/admin-v3-shell.md): audit_log is append-only.
-- UPDATE is always refused. DELETE is refused unless the row is past its
-- retention deadline, which is exactly what the nightly DPDP purge
-- (dpdpService.purgeExpiredAuditEntries) deletes. TRUNCATE is refused.
-- Additive and idempotent.
-- =============================================================================

create or replace function audit_log_append_only() returns trigger
language plpgsql as $$
begin
  if tg_op = 'DELETE' and old.retain_until is not null and old.retain_until <= now() then
    return old;
  end if;
  raise exception 'audit_log is append-only: % refused', tg_op
    using errcode = 'insufficient_privilege';
end
$$;

drop trigger if exists audit_log_append_only on audit_log;
create trigger audit_log_append_only
  before update or delete on audit_log
  for each row execute function audit_log_append_only();

create or replace function audit_log_no_truncate() returns trigger
language plpgsql as $$
begin
  raise exception 'audit_log is append-only: TRUNCATE refused'
    using errcode = 'insufficient_privilege';
end
$$;

drop trigger if exists audit_log_no_truncate on audit_log;
create trigger audit_log_no_truncate
  before truncate on audit_log
  for each statement execute function audit_log_no_truncate();
