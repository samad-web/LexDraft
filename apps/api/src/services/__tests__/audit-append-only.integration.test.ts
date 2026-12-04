/**
 * admin-v3-shell.md AC: audit_log is append-only (migration 0130).
 * UPDATE, TRUNCATE and DELETE of a live row fail; the DPDP purge of expired rows still works.
 */
import { describe, expect, it } from 'vitest';
import { getIntegrationSql } from '../../__tests__/integration-db';
import { auditService } from '../audit.service';
import { dpdpService } from '../dpdp.service';

const sql = () => getIntegrationSql();

async function insertRow(retainUntil: string | null): Promise<string> {
  const [r] = await sql()<{ id: string }[]>`
    insert into audit_log (actor_email, action, target_type, retain_until)
    values ('a1@example.test', 'test.append_only', 'platform', ${retainUntil}::timestamptz)
    returning id`;
  return r!.id;
}

describe('admin-v3 A1: audit_log append-only', () => {
  it('refuses UPDATE', async () => {
    const id = await insertRow(null);
    await expect(sql()`update audit_log set action = 'x' where id = ${id}::uuid`).rejects.toThrow(/append-only/);
  });

  it('refuses DELETE of a row still inside its retention window or without one', async () => {
    const live = await insertRow(new Date(Date.now() + 86_400_000).toISOString());
    const noDeadline = await insertRow(null);
    await expect(sql()`delete from audit_log where id = ${live}::uuid`).rejects.toThrow(/append-only/);
    await expect(sql()`delete from audit_log where id = ${noDeadline}::uuid`).rejects.toThrow(/append-only/);
  });

  it('refuses TRUNCATE', async () => {
    await expect(sql()`truncate audit_log`).rejects.toThrow(/append-only/);
  });

  it('lets the nightly DPDP purge delete expired rows only', async () => {
    const expired = await insertRow(new Date(Date.now() - 86_400_000).toISOString());
    const live = await insertRow(new Date(Date.now() + 86_400_000).toISOString());
    await dpdpService.purgeExpiredAuditEntries();
    const left = await sql()<{ id: string }[]>`select id from audit_log where id in (${expired}::uuid, ${live}::uuid)`;
    expect(left.map((r) => r.id)).toEqual([live]);
  });

  it('auditService.write stores redacted payloads', async () => {
    await auditService.write({
      actorUserId: null, actorEmail: 'a1@example.test', action: 'test.redact' as never, targetType: 'platform',
      payload: { request: { password: 'Secret@123', name: 'Kept' } },
    });
    const [row] = await sql()<{ payload: unknown }[]>`
      select payload from audit_log where action = 'test.redact' order by created_at desc limit 1`;
    const payload = typeof row!.payload === 'string' ? JSON.parse(row!.payload) : row!.payload;
    expect(payload).toEqual({ request: { password: '[redacted]', name: 'Kept' } });
  });
});
