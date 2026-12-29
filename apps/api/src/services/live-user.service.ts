import { db } from '../db/client';
import { logger } from '../logger';

/**
 * phase3: the account as it is now, not as the 7-day token remembers it.
 *
 * A token keeps its claims until it expires, so a member who was suspended,
 * deactivated or removed kept full access for up to 7 days, and a role
 * change only took effect at their next sign-in. requireAuth asks this on
 * every request (cached briefly) so both take effect within seconds.
 */
export interface LiveUser {
  active: boolean;
  role: string;
  /** DifAi sales staff (sales-team.md, migration 0170); null for everyone else. */
  salesRole: 'rep' | 'manager' | null;
}

const TTL_MS = 30_000;
const cache = new Map<string, { at: number; user: LiveUser | null }>();

export function dropLiveUserCache(userId?: string): void {
  if (userId) cache.delete(userId);
  else cache.clear();
}

/**
 * null when the account no longer exists. Throws when the database can't
 * answer, so the caller can decide (requireAuth then trusts the token rather
 * than signing everybody out during a database blip).
 */
export async function liveUser(userId: string): Promise<LiveUser | null> {
  const hit = cache.get(userId);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.user;
  const sql = db();
  if (!sql) throw new Error('Database not configured');
  const [row] = await sql<Array<{ status: string; deleted: boolean; role: string; sales_role: string | null; sales_removed: boolean }>>`
    select status::text as status, (to_jsonb(u) ->> 'deleted_at') is not null as deleted, role,
           (to_jsonb(u) ->> 'sales_role') as sales_role,
           exists (select 1 from sales_staff s where s.user_id = u.id and s.removed_at is not null) as sales_removed
    from users u where id = ${userId}::uuid`;
  const salesRole: LiveUser['salesRole'] = row?.sales_role === 'rep' || row?.sales_role === 'manager' ? row.sales_role : null;
  const user = row
    ? { active: row.status === 'active' && !row.deleted && !row.sales_removed, role: row.role, salesRole }
    : null;
  cache.set(userId, { at: Date.now(), user });
  if (cache.size > 5_000) {
    const old = Date.now() - TTL_MS;
    for (const [k, v] of cache) if (v.at < old) cache.delete(k);
  }
  return user;
}

/** The same check without throwing: true unless we know the account is off. */
export async function accountIsOff(userId: string): Promise<boolean> {
  try {
    const u = await liveUser(userId);
    return !u || !u.active;
  } catch (err) {
    logger.warn({ err }, 'live-user: could not check the account; trusting the token');
    return false;
  }
}
