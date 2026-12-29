/**
 * "Last active" for the admin (admin-accuracy.md). users.last_seen_at and
 * user_activity_days only started on 29 Dec 2026, so people who used DifAi
 * before then read "never". The last activity is the latest of:
 *   - users.last_seen_at (signed-in heartbeat),
 *   - the user's latest AI use (ai_token_usage.created_at),
 *   - the user's latest signed-in day (user_activity_days, as the start of that India day).
 * Used by the Users list, the Free accounts page and the firm customer summary.
 */
import type { PendingQuery, Row } from 'postgres';
import type { db } from '../db/client';

type Sql = NonNullable<ReturnType<typeof db>>;

/** The day activity tracking (users.last_seen_at, user_activity_days) started: earlier days use AI use only. */
export const ACTIVITY_TRACKING_SINCE = '2026-12-29';

/** SQL timestamptz: the user's (alias, e.g. 'u') last activity, null when none is recorded. */
export function userLastActive(sql: Sql, alias = 'u'): PendingQuery<Row[]> {
  const a = sql(alias);
  return sql`greatest(${a}.last_seen_at,
    (select max(lat.created_at) from ai_token_usage lat where lat.user_id = ${a}.id),
    (select max(lad.day)::timestamp at time zone 'Asia/Kolkata' from user_activity_days lad where lad.user_id = ${a}.id))`;
}

/** SQL timestamptz: the last activity of any member of the firm (alias, e.g. 'f'). */
export function firmLastActive(sql: Sql, alias = 'f'): PendingQuery<Row[]> {
  const a = sql(alias);
  return sql`greatest(
    (select max(flu.last_seen_at) from users flu where flu.firm_id = ${a}.id),
    (select max(fat.created_at) from ai_token_usage fat where fat.firm_id = ${a}.id),
    (select max(fad.day)::timestamp at time zone 'Asia/Kolkata' from user_activity_days fad join users fau on fau.id = fad.user_id where fau.firm_id = ${a}.id))`;
}
