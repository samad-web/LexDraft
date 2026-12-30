/**
 * The one "Sign-ups" set for the admin (admin-accuracy.md, fix round 3): the
 * Overview "Sign-ups" tile, the sign-up channels, the visit → paying funnel,
 * the Billing "Sign-ups" chip and its rows, "Sign-ups by plan" and the weekly
 * sign-up funnel all read these fragments, so they are the same people.
 *
 * A sign-up = a firm whose FIRST user (the person who signed it up; invited
 * members are not sign-ups) was created in the window, where the firm:
 *   - is not internal / test (lib/internal-accounts),
 *   - is not on the free launch plan (firms.free_plan),
 *   - still has at least one member (firms with no users are left out of firm totals),
 *   - was not created by DifAi itself (createdByDifai below).
 * Windows are India calendar days: [start of the first IST day, start of the
 * day after the last).
 *
 * A free (complimentary) account given LATER to someone who signed up
 * themselves stays a sign-up: only accounts DifAi created are left out.
 */
import type { PendingQuery, Row } from 'postgres';
import type { db } from '../db/client';
import { internalFirm, internalLists, type InternalLists } from './internal-accounts';
import { firmHasUsers } from './firm-status';

type Sql = NonNullable<ReturnType<typeof db>>;
type Frag = PendingQuery<Row[]>;

/** A free account given within this long of the firm being made means DifAi made the firm. */
export const CREATED_BY_DIFAI_WINDOW_MIN = 10;

/**
 * SQL boolean on firms (alias, e.g. 'f'): DifAi made this account itself, so it
 * is not a sign-up. Explicit markers first, then the time rule for accounts the
 * old server script made (it left no audit row):
 *   - an audit row `firm.create` (the admin "Create firm" form) for the firm;
 *   - an audit row `firm.complimentary.grant` with mode 'new' (the Free
 *     accounts page made the account);
 *   - a free account given within 10 minutes of the firm being created
 *     (firms.complimentary_granted_at, or its first 'complimentary' billing event).
 */
export function createdByDifai(sql: Sql, alias = 'f'): Frag {
  const a = sql(alias);
  return sql`coalesce((
    exists (select 1 from audit_log cda where cda.target_type = 'firm' and cda.target_id = ${a}.id
            and (cda.action = 'firm.create' or (cda.action = 'firm.complimentary.grant' and cda.payload->>'mode' = 'new')))
    or ${a}.complimentary_granted_at <= ${a}.created_at + make_interval(mins => ${CREATED_BY_DIFAI_WINDOW_MIN})
    or exists (select 1 from billing_events cde where cde.firm_id = ${a}.id and cde.kind = 'complimentary'
               and cde.created_at <= ${a}.created_at + make_interval(mins => ${CREATED_BY_DIFAI_WINDOW_MIN}))), false)`;
}

/** createdByDifai in code (unit tests, rows already read). */
export function isCreatedByDifai(f: {
  createdAt: Date | string; auditCreated?: boolean | null; complimentaryGrantedAt?: Date | string | null;
  firstComplimentaryEventAt?: Date | string | null;
}): boolean {
  if (f.auditCreated) return true;
  const made = new Date(f.createdAt).getTime();
  const soon = (d: Date | string | null | undefined) =>
    d != null && new Date(d).getTime() <= made + CREATED_BY_DIFAI_WINDOW_MIN * 60_000;
  return soon(f.complimentaryGrantedAt) || soon(f.firstComplimentaryEventAt);
}

/** SQL boolean on firms (alias 'f' only: firmHasUsers reads `f`): the firm counts as a sign-up
 *  (not internal, not the free launch plan, has members, not made by DifAi). The window is the caller's. */
export function signupFirm(sql: Sql, l: InternalLists = internalLists()): Frag {
  return sql`(not ${internalFirm(sql, 'f', l)} and not coalesce(f.free_plan, false) and ${firmHasUsers(sql)}
    and not ${createdByDifai(sql, 'f')})`;
}

/** FROM addition on `firms f`: the firm's first user as `su` (id, created_at, came_from, email). */
export function founderJoin(sql: Sql): Frag {
  return sql`join lateral (select su0.id, su0.created_at, su0.came_from, su0.email from users su0
    where su0.firm_id = f.id order by su0.created_at asc, su0.id asc limit 1) su on true`;
}

/**
 * SQL rows: the sign-ups whose founder was created in [start, end):
 * firm_id, user_id, at (the founder's created_at), selected_plan, came_from.
 */
export function signupsIn(sql: Sql, start: Date, end: Date, l: InternalLists = internalLists()): Frag {
  return sql`select f.id as firm_id, su.id as user_id, su.created_at as at, f.selected_plan, su.came_from, su.email
    from firms f ${founderJoin(sql)}
    where su.created_at >= ${start} and su.created_at < ${end} and ${signupFirm(sql, l)}`;
}

/** The last `days` India calendar days, today included: [start of the first day, start of tomorrow). */
export function istLastDays(days: number, now = new Date()): { start: Date; end: Date; from: string; to: string } {
  const IST = 5.5 * 3600_000;
  const local = new Date(now.getTime() + IST);
  const dayStart = (offset: number) => new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() + offset) - IST);
  const day = (d: Date) => new Date(d.getTime() + IST).toISOString().slice(0, 10);
  const start = dayStart(-(days - 1));
  const end = dayStart(1);
  return { start, end, from: day(start), to: day(dayStart(0)) };
}
