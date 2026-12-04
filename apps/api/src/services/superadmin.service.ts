import bcrypt from 'bcryptjs';
import type { TransactionSql } from 'postgres';
import type { AdminTeamMember } from '@lexdraft/types';
import { db } from '../db/client';
import { passwordProblem, PASSWORD_RULE } from '../lib/password';
import { auditService } from './audit.service';
import { invalidatePermissionsCache } from './permissions.service';
import { invalidateTenantCache } from './tenant';

// Who may open /admin (build-docs/features/admin-v3-team.md). The JWT carries
// an isSuperadmin claim, but a claim survives a revoke until the token
// expires, so requireSuperadmin re-reads the database through this cache.

const TTL_MS = 60_000;
const cache = new Map<string, { ok: boolean; at: number }>();

type Actor = { id: string; email: string };
// eslint-disable-next-line @typescript-eslint/no-empty-object-type
type Tx = TransactionSql<{}>;

function httpError(status: number, message: string): Error {
  return Object.assign(new Error(message), { status });
}

export function dropSuperadminCache(userId?: string): void {
  if (userId) cache.delete(userId);
  else cache.clear();
}

/**
 * Before a change that removes superadmin rights from `targetId` (revoke,
 * suspend, deactivate, delete): refuse removing yourself or the last active
 * superadmin. Locks every active superadmin row so two admins removing each
 * other at the same moment can't both pass.
 */
export async function assertSuperadminRemovable(tx: Tx, targetId: string, actorId: string): Promise<void> {
  const rows = await tx<{ id: string }[]>`
    select id from users
    where is_superadmin and status = 'active' and deleted_at is null
    for update`;
  if (!rows.some((r) => r.id === targetId)) return; // not an active superadmin: nothing to protect
  if (targetId === actorId) throw httpError(400, "You can't remove your own superadmin access");
  if (rows.length <= 1) throw httpError(400, "Can't remove the last superadmin");
}

export const superadminService = {
  /** DB truth for requireSuperadmin. Throws when the database can't answer (caller → 503). */
  async isActiveSuperadmin(userId: string): Promise<boolean> {
    const hit = cache.get(userId);
    if (hit && Date.now() - hit.at < TTL_MS) return hit.ok;
    const sql = db();
    if (!sql) throw new Error('Database not configured');
    const [row] = await sql<{ ok: boolean }[]>`
      select (is_superadmin and status = 'active' and deleted_at is null) as ok
      from users where id = ${userId}::uuid`;
    const ok = row?.ok === true;
    cache.set(userId, { ok, at: Date.now() });
    return ok;
  },

  async list(): Promise<AdminTeamMember[]> {
    const sql = db();
    if (!sql) throw new Error('Database not configured');
    const rows = await sql<{ id: string; name: string; email: string; created_at: Date; last_seen_at: Date | null; mfa_enrolled_at: Date | null }[]>`
      select id, name, email, created_at, last_seen_at, mfa_enrolled_at
      from users
      where is_superadmin and status = 'active' and deleted_at is null
      order by created_at`;
    return rows.map((r) => ({
      id: r.id, name: r.name, email: r.email, createdAt: r.created_at.toISOString(),
      lastSeenAt: r.last_seen_at?.toISOString() ?? null, mfaEnrolled: r.mfa_enrolled_at != null,
    }));
  },

  /**
   * Grant superadmin. `existingEmail` promotes an account that already exists;
   * otherwise a new login is made in the granting admin's own firm and role
   * (how the original console login was set up). Login creation and the grant
   * are one statement, so no login with a known password is left behind.
   */
  async grant(input: { existingEmail: string } | { name: string; loginId: string; password: string }, actor: Actor): Promise<AdminTeamMember> {
    const sql = db();
    if (!sql) throw new Error('Database not configured');
    let userId: string;
    if ('existingEmail' in input) {
      const [row] = await sql<{ id: string }[]>`
        update users set is_superadmin = true
        where lower(email) = ${input.existingEmail.trim().toLowerCase()} and status = 'active' and deleted_at is null
        returning id`;
      if (!row) throw httpError(404, 'No active DifAi account uses this email');
      userId = row.id;
    } else {
      if (passwordProblem(input.password)) throw httpError(422, PASSWORD_RULE);
      const loginId = input.loginId.trim();
      const [taken] = await sql`select 1 from users where lower(email) = ${loginId.toLowerCase()}`;
      if (taken) throw httpError(409, 'This login id is already used. To promote that account, choose "Existing DifAi account".');
      const hash = await bcrypt.hash(input.password, 10);
      const [row] = await sql<{ id: string }[]>`
        insert into users (firm_id, name, email, role, role_id, is_superadmin, password_hash, status)
        select a.firm_id, ${input.name.trim()}, ${loginId}, a.role, a.role_id, true, ${hash}, 'active'::user_status
        from users a where a.id = ${actor.id}::uuid
        returning id`;
      if (!row) throw httpError(403, 'Your own account was not found');
      userId = row.id;
    }
    dropSuperadminCache(userId);
    invalidatePermissionsCache(userId);
    invalidateTenantCache(userId);
    await auditService.write({
      actorUserId: actor.id, actorEmail: actor.email, action: 'superadmin.grant', targetType: 'user', targetId: userId,
      payload: { via: 'existingEmail' in input ? 'existing_account' : 'new_login' },
    });
    const member = (await this.list()).find((m) => m.id === userId);
    if (!member) throw httpError(409, 'That account is not active');
    return member;
  },

  async revoke(targetId: string, actor: Actor): Promise<void> {
    const sql = db();
    if (!sql) throw new Error('Database not configured');
    await sql.begin(async (tx) => {
      const [row] = await tx<{ is_superadmin: boolean }[]>`select is_superadmin from users where id = ${targetId}::uuid`;
      if (!row?.is_superadmin) throw httpError(404, 'This account is not a superadmin');
      await assertSuperadminRemovable(tx, targetId, actor.id);
      await tx`update users set is_superadmin = false where id = ${targetId}::uuid`;
    });
    dropSuperadminCache(targetId);
    invalidatePermissionsCache(targetId);
    invalidateTenantCache(targetId);
    await auditService.write({
      actorUserId: actor.id, actorEmail: actor.email, action: 'superadmin.revoke', targetType: 'user', targetId, payload: null,
    });
  },
};
