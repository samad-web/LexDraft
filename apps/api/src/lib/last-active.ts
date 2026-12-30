/**
 * "Last active" for the admin (admin-accuracy.md). users.last_seen_at and
 * user_activity_days only started on ACTIVITY_TRACKING_SINCE (29 Dec 2026), so
 * people who used DifAi before then read "never". The last activity is the latest of:
 *   - users.last_seen_at (signed-in heartbeat, a moment),
 *   - the user's latest AI use (ai_token_usage.created_at, a moment),
 *   - the user's latest signed-in day (user_activity_days, a DAY only: read as
 *     the start of that India day).
 * When the latest of them is the day-only record, the admin shows the day only
 * (never "12:00 am", a time nobody saw): the `...DayOnly` fragments say so.
 * Used by the Users list, the Free accounts page and the firm customer summary.
 */
import type { PendingQuery, Row } from 'postgres';
import type { db } from '../db/client';

type Sql = NonNullable<ReturnType<typeof db>>;
type Frag = PendingQuery<Row[]>;

/**
 * The day activity tracking (users.last_seen_at, user_activity_days) started:
 * earlier days use AI use only. The one date for every "tracking started" note
 * (Overview, Users page, firm page). Migration 0142 created the tables on this
 * day and backfilled nothing; any earlier user_activity_days row is test / seed data.
 */
export const ACTIVITY_TRACKING_SINCE = '2026-12-29';

/** The moments (last seen, AI use) and the day-only record of a user (alias 'u'). */
function userParts(sql: Sql, alias: string): { timed: Frag; day: Frag } {
  const a = sql(alias);
  return {
    timed: sql`greatest(${a}.last_seen_at, (select max(lat.created_at) from ai_token_usage lat where lat.user_id = ${a}.id))`,
    day: sql`(select max(lad.day)::timestamp at time zone 'Asia/Kolkata' from user_activity_days lad where lad.user_id = ${a}.id)`,
  };
}

function firmParts(sql: Sql, alias: string): { timed: Frag; day: Frag } {
  const a = sql(alias);
  return {
    timed: sql`greatest((select max(flu.last_seen_at) from users flu where flu.firm_id = ${a}.id),
      (select max(fat.created_at) from ai_token_usage fat where fat.firm_id = ${a}.id))`,
    day: sql`(select max(fad.day)::timestamp at time zone 'Asia/Kolkata' from user_activity_days fad join users fau on fau.id = fad.user_id where fau.firm_id = ${a}.id)`,
  };
}

/** SQL boolean: the latest activity is the day-only record (no moment on or after that day). */
const dayOnlyOf = (sql: Sql, p: { timed: Frag; day: Frag }) =>
  sql`coalesce(${p.day} is not null and (${p.timed} is null or ${p.timed} < ${p.day}), false)`;

/** SQL timestamptz: the user's (alias, e.g. 'u') last activity, null when none is recorded. */
export function userLastActive(sql: Sql, alias = 'u'): Frag {
  const p = userParts(sql, alias);
  return sql`greatest(${p.timed}, ${p.day})`;
}

/** SQL boolean: userLastActive is a day-only record (show the day, not a time). */
export function userLastActiveDayOnly(sql: Sql, alias = 'u'): Frag {
  return dayOnlyOf(sql, userParts(sql, alias));
}

/** SQL timestamptz: the last activity of any member of the firm (alias, e.g. 'f'). */
export function firmLastActive(sql: Sql, alias = 'f'): Frag {
  const p = firmParts(sql, alias);
  return sql`greatest(${p.timed}, ${p.day})`;
}

/** SQL boolean: firmLastActive is a day-only record. */
export function firmLastActiveDayOnly(sql: Sql, alias = 'f'): Frag {
  return dayOnlyOf(sql, firmParts(sql, alias));
}

/** Pure mirror for rows already read and the unit tests: the latest activity
 *  and whether it is day-only. `day` is "YYYY-MM-DD" (India). */
export function lastActiveOf(timed: Array<Date | string | null | undefined>, day: string | null | undefined):
  { at: string | null; dayOnly: boolean } {
  const t = timed.filter((x): x is Date | string => x != null).map((x) => new Date(x).getTime()).filter((n) => !Number.isNaN(n));
  const best = t.length ? Math.max(...t) : null;
  const dayStart = day ? new Date(`${day}T00:00:00+05:30`).getTime() : null;
  if (dayStart != null && (best == null || best < dayStart)) return { at: new Date(dayStart).toISOString(), dayOnly: true };
  return { at: best == null ? null : new Date(best).toISOString(), dayOnly: false };
}

/** API shape: the ISO moment and, for a day-only record, its India day. */
export function lastActiveFields(at: Date | null | undefined, dayOnly: boolean | null | undefined):
  { lastActiveAt: string | null; lastActiveDayOnly: boolean } {
  if (!at) return { lastActiveAt: null, lastActiveDayOnly: false };
  return { lastActiveAt: at.toISOString(), lastActiveDayOnly: !!dayOnly };
}
