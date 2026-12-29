/**
 * Tenant-context helpers.
 *
 * Resolves the caller's firm_id from a userId so domain services can scope
 * their queries. Used by every read/write path that returns or mutates
 * tenant-owned rows. The result is cached briefly per userId - short
 * enough that a role/firm mutation propagates quickly, long enough that
 * the dashboard pipeline doesn't issue 5 redundant lookups per request.
 *
 * Mutation paths that change a user's role or firm membership (role
 * change, transfer, demote) MUST call `invalidateTenantCache(userId)` so
 * the caller's next request sees fresh state without waiting for TTL.
 *
 * Returns `null` for users with no firm attachment (e.g. partially
 * provisioned platform admins). Callers MUST treat null as "no tenant" and
 * return empty results rather than skipping the WHERE clause.
 */

import { db } from '../db/client';
import { cacheBroadcaster } from './cache-broadcaster';
import { dropLiveUserCache } from './live-user.service';
import { caseVisible } from './case-access';

// 15 seconds. Long enough to amortise the dashboard fan-out (which makes
// 5-6 firm-scoped queries off one user), short enough that a stale cache
// after a role/firm mutation self-heals quickly even if a caller forgot
// to invalidate.
const CACHE_TTL_MS = 15_000;
const cache = new Map<string, { firmId: string | null; expiresAt: number }>();

// User ids are Postgres `uuid`s. A token minted by the in-memory demo store (or
// any stale/tampered session) can carry a non-UUID `sub`; feeding that to a
// `${userId}::uuid` cast makes Postgres throw "invalid input syntax for type
// uuid", turning every tenant-scoped read into a 500. Such an id can never
// match a real user, so we treat it as "no tenant" (null) — the same safe
// default as an unattached user — instead of letting the cast blow up.
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function isUuid(value: string | undefined | null): value is string {
  return typeof value === 'string' && UUID_RE.test(value);
}

// Cross-replica invalidation. Other replicas' invalidateTenantCache
// calls will arrive here via the broadcaster and drop our local entry.
// Subscribing at module-load time is safe - the broadcaster buffers
// NOTIFYs until its LISTEN connection opens, but since this handler is
// registered before the API starts accepting traffic, no mutation can
// race ahead of it.
cacheBroadcaster.subscribe('tenant', (userId) => {
  if (userId === null) cache.clear();
  else cache.delete(userId);
});

export function invalidateTenantCache(userId?: string): void {
  // 1. Local invalidation - immediate, in-process.
  if (userId === undefined) cache.clear();
  else cache.delete(userId);
  // phase3: the account's live status / role (requireAuth) follows too.
  dropLiveUserCache(userId);
  // 2. Cross-replica broadcast - fire-and-forget. A failed broadcast
  //    logs a warning but never throws; in the worst case, sister
  //    replicas serve stale state until their own TTL expires.
  void cacheBroadcaster.publish('tenant', userId ?? null);
}

export async function firmIdForUser(userId: string | undefined): Promise<string | null> {
  if (!userId) return null;
  // Guard the `${userId}::uuid` cast below: a non-UUID sub (stale demo-mode
  // token) would otherwise throw at the DB and surface as a 500 on every
  // tenant route. No real user has a non-UUID id, so this is "no tenant".
  if (!isUuid(userId)) return null;
  const now = Date.now();
  const hit = cache.get(userId);
  if (hit && hit.expiresAt > now) return hit.firmId;

  const sql = db();
  if (!sql) return null;

  const [row] = await sql<Array<{ firm_id: string | null }>>`
    select firm_id from users where id = ${userId}::uuid limit 1
  `;
  const firmId = row?.firm_id ?? null;
  cache.set(userId, { firmId, expiresAt: now + CACHE_TTL_MS });
  return firmId;
}

/**
 * Verify a `caseId` belongs to the caller's `firmId`. Used by every endpoint
 * that accepts a client-supplied caseId without going through the cases
 * service first — primarily the presigned-upload routes, which previously
 * signed URLs containing a caseId that hadn't been ownership-checked.
 *
 * Returns false in demo mode (no DB) so the safe-default behaviour is to
 * reject; demo-mode callers never get presigned URLs anyway.
 */
export async function caseBelongsToFirm(firmId: string, caseId: string): Promise<boolean> {
  const sql = db();
  if (!sql) return false;
  if (!isUuid(caseId) || !isUuid(firmId)) return false;
  // 0144: and the signed-in user may see it (a private case, or "own cases
  // only"). Callers answer false with 404, so a hidden case is never confirmed.
  const [row] = await sql<{ id: string }[]>`
    select c.id from cases c
    where c.id = ${caseId}::uuid and c.firm_id = ${firmId}::uuid
      and ${caseVisible(sql, 'c')}
    limit 1
  `;
  return !!row;
}

/**
 * Cross-firm co-counsel access check. True when `userId` holds an active
 * `case_guest_grants` row for `caseId` (migration 0073) - i.e. they were
 * handed this one case by another firm and aren't a member of it.
 *
 * This is deliberately separate from `caseBelongsToFirm`: a guest's own
 * `firmIdForUser` resolves to their own firm (or none), so the normal
 * firm-scoped WHERE clause on case-linked tables will never match them.
 * Callers that want to support guest access check both conditions
 * explicitly rather than folding this into the tenant resolver itself.
 */
export async function hasCaseAccess(userId: string, caseId: string): Promise<boolean> {
  if (!isUuid(userId)) return false;
  const sql = db();
  if (!sql) return false;
  const [row] = await sql<{ id: string }[]>`
    select id from case_guest_grants
    where case_id = ${caseId}::uuid and guest_user_id = ${userId}::uuid and status = 'active'
    limit 1
  `;
  return !!row;
}
