/**
 * admin-v3-team.md (B1) against real Postgres: /admin re-checks the database,
 * and superadmins can be granted / revoked with self + last-superadmin guards.
 */
import type { Request, Response } from 'express';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getIntegrationSql } from '../../__tests__/integration-db';
import { seedFirm, seedUser } from '../../__tests__/integration-fixtures';
import { requireSuperadmin } from '../../middleware/auth';
import { adminService } from '../admin.service';
import { dropSuperadminCache, superadminService } from '../superadmin.service';

const sql = () => getIntegrationSql();
type Admin = { id: string; email: string };
let a: Admin;
let b: Admin;

/** Runs requireSuperadmin with a token whose claim says "superadmin". */
async function gate(userId: string): Promise<number> {
  let status = 200;
  const res = { status(code: number) { status = code; return this; }, json() { return this; } } as unknown as Response;
  const req = { user: { id: userId, email: 'x@example.test', role: 'Firm Admin', isSuperadmin: true } } as unknown as Request;
  let passed = false;
  await requireSuperadmin(req, res, () => { passed = true; });
  return passed ? 200 : status;
}

beforeEach(async () => {
  await sql()`update users set is_superadmin = false where is_superadmin`;
  dropSuperadminCache();
  const firm = await seedFirm('DifAi team', 'Firm');
  const ua = await seedUser(firm.id, { isSuperadmin: true, role: 'Firm Admin' });
  const ub = await seedUser(firm.id, { isSuperadmin: true, role: 'Firm Admin' });
  a = { id: ua.id, email: ua.email };
  b = { id: ub.id, email: ub.email };
});
afterEach(() => vi.restoreAllMocks());

describe('B1 requireSuperadmin re-checks the database', () => {
  it('lets an active superadmin through', async () => {
    expect(await gate(a.id)).toBe(200);
  });

  it('revoke bites at once on the same token (cache dropped by revoke)', async () => {
    expect(await gate(b.id)).toBe(200);
    await superadminService.revoke(b.id, a);
    expect(await gate(b.id)).toBe(403);
  });

  it('a change made elsewhere bites within 60 s (cache TTL)', async () => {
    expect(await gate(b.id)).toBe(200);
    await sql()`update users set is_superadmin = false where id = ${b.id}::uuid`;
    expect(await gate(b.id)).toBe(200); // still cached
    const now = Date.now();
    vi.spyOn(Date, 'now').mockReturnValue(now + 61_000);
    expect(await gate(b.id)).toBe(403);
  });

  it('a suspended superadmin is refused even with a valid claim', async () => {
    await sql()`update users set status = 'suspended' where id = ${b.id}::uuid`;
    expect(await gate(b.id)).toBe(403);
  });

  it('answers 503 (never the claim) when the database cannot answer', async () => {
    vi.spyOn(superadminService, 'isActiveSuperadmin').mockRejectedValue(new Error('db down'));
    expect(await gate(a.id)).toBe(503);
  });
});

describe('B1 Team: grant and revoke', () => {
  it('lists active superadmins only', async () => {
    const ids = (await superadminService.list()).map((m) => m.id);
    expect(ids.sort()).toEqual([a.id, b.id].sort());
  });

  it('new login: made in the granting admin\'s firm, audited with the user id, password never stored in the audit', async () => {
    const m = await superadminService.grant({ name: 'New Admin', loginId: 'NewAdmin@difai', password: 'Strong@Pass1' }, a);
    const [row] = await sql()<{ firm_id: string; is_superadmin: boolean }[]>`select firm_id, is_superadmin from users where id = ${m.id}::uuid`;
    const [mine] = await sql()<{ firm_id: string }[]>`select firm_id from users where id = ${a.id}::uuid`;
    expect(row).toEqual({ firm_id: mine!.firm_id, is_superadmin: true });
    const [audit] = await sql()<{ payload: unknown }[]>`select payload from audit_log where action = 'superadmin.grant' and target_id = ${m.id}::uuid`;
    expect(JSON.stringify(audit!.payload)).not.toContain('Strong@Pass1');
    expect(await gate(m.id)).toBe(200);
  });

  it('refuses a weak password (422) and a login id already in use (409)', async () => {
    await expect(superadminService.grant({ name: 'X Y', loginId: 'weak@difai', password: 'password' }, a)).rejects.toMatchObject({ status: 422 });
    await expect(superadminService.grant({ name: 'X Y', loginId: b.email.toUpperCase(), password: 'Strong@Pass1' }, a)).rejects.toMatchObject({ status: 409 });
  });

  it('promotes an existing active account by email; unknown email → 404', async () => {
    const firm = await seedFirm('Some firm');
    const u = await seedUser(firm.id);
    const m = await superadminService.grant({ existingEmail: u.email }, a);
    expect(m.id).toBe(u.id);
    await expect(superadminService.grant({ existingEmail: 'nobody@example.test' }, a)).rejects.toMatchObject({ status: 404 });
  });

  it('cannot revoke yourself', async () => {
    await expect(superadminService.revoke(a.id, a)).rejects.toMatchObject({ status: 400, message: expect.stringMatching(/your own/) });
  });

  it('cannot revoke the last superadmin; revoking a non-superadmin is 404', async () => {
    await superadminService.revoke(b.id, a);
    await expect(superadminService.revoke(b.id, a)).rejects.toMatchObject({ status: 404 });
    // a is now the only one: a second admin c can't remove a, and a can't remove itself
    const firm = await seedFirm('f2');
    const c = await seedUser(firm.id); // not a superadmin
    await expect(superadminService.revoke(a.id, { id: c.id, email: c.email })).rejects.toMatchObject({ status: 400, message: expect.stringMatching(/last superadmin/) });
  });

  it('the Users page edit and delete use the same guards', async () => {
    await expect(adminService.updateUser(a.id, { isSuperadmin: false }, a)).rejects.toMatchObject({ status: 400 });
    await expect(adminService.updateUser(a.id, { status: 'suspended' }, a)).rejects.toMatchObject({ status: 400 });
    await expect(adminService.deleteUser(a.id, a)).rejects.toMatchObject({ status: 400 });
    // b removing a is fine while two exist, and a's access ends at once
    await adminService.updateUser(a.id, { isSuperadmin: false }, b);
    expect(await gate(a.id)).toBe(403);
  });
});
