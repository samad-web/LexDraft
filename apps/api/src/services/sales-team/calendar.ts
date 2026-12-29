/**
 * The team calendar (sales-team.md Phase 2): meetings and time off for a
 * range of IST days. Reps get their own; managers and the owner get the
 * whole team, or one person with ?assigned=.
 */
import type { SalesCalendar, SalesViewerRole } from '@lexdraft/types';
import { BadRequestError } from '../../lib/errors';
import { sqlOrThrow } from '../sales/leads.repo';
import { timeOffBetween } from './availability';
import { addDays, daysBetween, istDate, istMidnightOf, isYmd } from './hours';
import { listMeetings } from './meetings';
import { assignedFilter, isManager, type Viewer } from './scope';

export const MAX_CALENDAR_DAYS = 42;

/**
 * Everyone shown in the calendar, in a fixed order (colour = index on the
 * web): staff by when they joined, then the superadmins. A rep: only themselves.
 */
async function people(v: Viewer): Promise<SalesCalendar['people']> {
  const sql = sqlOrThrow();
  const rows = await sql<{ id: string; name: string; sales_role: 'rep' | 'manager' | null }[]>`
    select u.id, u.name, u.sales_role
    from users u left join sales_staff s on s.user_id = u.id
    where ${isManager(v)
      ? sql`((u.sales_role is not null and s.user_id is not null and s.removed_at is null) or (u.is_superadmin and u.status = 'active'))`
      : sql`u.id = ${v.id}::uuid`}
    order by (u.sales_role is null), coalesce(s.created_at, u.created_at), u.id`;
  return rows.map((r) => ({ id: r.id, name: r.name, role: (r.sales_role ?? (v.id === r.id ? v.role : 'owner')) as SalesViewerRole }));
}

/** GET /calendar?from&to&assigned. Dates are IST (YYYY-MM-DD), both included, at most 42 days. Default: today and 6 more days. */
export async function calendar(v: Viewer, q: { from?: string; to?: string; assigned?: string }, now = new Date()): Promise<SalesCalendar> {
  const from = q.from ?? istDate(now);
  const to = q.to ?? addDays(from, 6);
  if (!isYmd(from) || !isYmd(to)) throw new BadRequestError('Use dates like 2027-01-02.', { code: 'bad_range' });
  if (to < from) throw new BadRequestError('The end date must be on or after the start date.', { code: 'bad_range' });
  if (daysBetween(from, to) + 1 > MAX_CALENDAR_DAYS) throw new BadRequestError(`Show at most ${MAX_CALENDAR_DAYS} days at once.`, { code: 'bad_range' });

  const who = assignedFilter(v, q.assigned);
  const [meetings, timeOff, team] = await Promise.all([
    listMeetings(v, { from: istMidnightOf(from).toISOString(), to: istMidnightOf(addDays(to, 1)).toISOString(), assigned: q.assigned }),
    who === 'none' ? Promise.resolve([]) : timeOffBetween(who ? [who] : null, from, to),
    people(v),
  ]);
  return { from, to, meetings, timeOff, people: team };
}
