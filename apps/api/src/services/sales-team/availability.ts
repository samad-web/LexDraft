/**
 * Each person's working hours and time off (sales-team.md Phase 2, migration
 * 0172). Round-robin, the demo pick, demo slot capacity and meeting booking
 * use these to skip people who are off or outside their hours.
 *
 * Who may change what: yourself, or a manager / the owner for anyone on the
 * team. A rep asking about someone else gets 404 (as for leads). Superadmins
 * have no staff row: they are never listed and never "away".
 * The rules themselves are pure, in hours.ts.
 */
import type { SalesAvailability, SalesTimeOff, SalesTimeOffInput, SalesViewerRole, SalesWorkHours } from '@lexdraft/types';
import { logger } from '../../logger';
import { BadRequestError, HttpError, NotFoundError } from '../../lib/errors';
import { sqlOrThrow, type Sql } from '../sales/leads.repo';
import { alertSales, publishSales, salesManagerIds } from './alerts';
import {
  addDays, awayReason, COMPANY_HOURS, dayRangeLabel, hoursOrCompany, hoursProblem, istDate, istMidnightOf, isOffOn, isWorkingAt,
  parseWorkHours, timeOffProblem, type DayRange,
} from './hours';
import { isManager, type Viewer } from './scope';

interface StaffRow {
  id: string;
  name: string;
  role: 'rep' | 'manager';
  available: boolean;
  work_hours: unknown;
}

interface TimeOffRow {
  id: string;
  user_id: string;
  user_name: string;
  starts_on: string;
  ends_on: string;
  note: string | null;
  created_at: Date;
}

const toTimeOff = (r: TimeOffRow): SalesTimeOff => ({
  id: r.id, userId: r.user_id, userName: r.user_name, startsOn: r.starts_on, endsOn: r.ends_on, note: r.note, createdAt: r.created_at.toISOString(),
});

/** Time off (not cancelled) touching [from, to] (YYYY-MM-DD), for these people or everyone (null). Soonest first. */
export async function timeOffBetween(userIds: string[] | null, from: string, to: string, tx?: Sql): Promise<SalesTimeOff[]> {
  const sql = tx ?? sqlOrThrow();
  if (userIds && !userIds.length) return [];
  const rows = await sql<TimeOffRow[]>`
    select t.id, t.user_id, u.name as user_name, t.starts_on::text as starts_on, t.ends_on::text as ends_on, t.note, t.created_at
    from sales_time_off t join users u on u.id = t.user_id
    join sales_staff s on s.user_id = t.user_id and s.removed_at is null
    where t.cancelled_at is null and t.ends_on >= ${from}::date and t.starts_on <= ${to}::date
      and (${userIds === null} or t.user_id = any(${userIds ?? []}::uuid[]))
    order by t.starts_on, t.ends_on, u.name, t.id`;
  return rows.map(toTimeOff);
}

/** A person on the team (staff, not removed), or 404. */
async function staffRow(userId: string, tx?: Sql): Promise<StaffRow> {
  const sql = tx ?? sqlOrThrow();
  const [r] = await sql<StaffRow[]>`
    select u.id, u.name, u.sales_role as role, s.available, s.work_hours
    from users u join sales_staff s on s.user_id = u.id
    where u.id = ${userId}::uuid and u.sales_role is not null and s.removed_at is null`;
  if (!r) throw new NotFoundError('Person not found');
  return r;
}

/** Yourself, or anyone for a manager / the owner. A rep asking about someone else: 404. */
async function changeable(v: Viewer, userId: string): Promise<StaffRow> {
  if (!isManager(v) && userId !== v.id) throw new NotFoundError('Person not found');
  return staffRow(userId);
}

function toAvailability(r: StaffRow, timeOff: SalesTimeOff[], now: Date): SalesAvailability {
  const own = parseWorkHours(r.work_hours);
  const workHours = own ?? COMPANY_HOURS;
  const today = istDate(now);
  return {
    userId: r.id, name: r.name, role: r.role as SalesViewerRole,
    workHours, usesCompanyHours: !own,
    timeOff,
    offToday: isOffOn(timeOff, today),
    workingNow: r.available && isWorkingAt(workHours, timeOff, now),
  };
}

/** GET /availability: managers and the owner get everyone on the team, a rep only themselves. */
export async function listAvailability(v: Viewer, now = new Date()): Promise<SalesAvailability[]> {
  const sql = sqlOrThrow();
  const rows = await sql<StaffRow[]>`
    select u.id, u.name, u.sales_role as role, s.available, s.work_hours
    from users u join sales_staff s on s.user_id = u.id
    where u.sales_role is not null and s.removed_at is null
      and (${isManager(v)} or u.id = ${v.id}::uuid)
    order by u.name, u.id`;
  if (!rows.length) return [];
  // Current and coming time off (up to a year ahead).
  const today = istDate(now);
  const off = await timeOffBetween(rows.map((r) => r.id), today, addDays(today, 366));
  return rows.map((r) => toAvailability(r, off.filter((t) => t.userId === r.id), now));
}

async function availabilityOf(userId: string, now = new Date()): Promise<SalesAvailability> {
  const r = await staffRow(userId);
  const today = istDate(now);
  return toAvailability(r, await timeOffBetween([userId], today, addDays(today, 366)), now);
}

/** The managers and the person: their calendar and person pages refresh. */
async function announce(userId: string): Promise<void> {
  try {
    await publishSales([...new Set([userId, ...(await salesManagerIds())])], { type: 'availability.updated', userId });
  } catch (err) {
    logger.warn({ err, userId }, 'sales team: availability event failed');
  }
}

/** PATCH /availability/:userId/hours. null = the company's hours. */
export async function setWorkHours(v: Viewer, userId: string, workHours: SalesWorkHours | null, now = new Date()): Promise<SalesAvailability> {
  await changeable(v, userId);
  let clean: SalesWorkHours | null = null;
  if (workHours) {
    const problem = hoursProblem(workHours);
    if (problem) throw new BadRequestError(problem, { code: 'bad_hours' });
    clean = { days: [...workHours.days].sort((a, b) => a - b), from: workHours.from, to: workHours.to };
  }
  const sql = sqlOrThrow();
  await sql`update sales_staff set work_hours = ${clean ? sql.json(clean as never) : null} where user_id = ${userId}::uuid`;
  await announce(userId);
  return availabilityOf(userId, now);
}

/**
 * POST /availability/:userId/time-off. Saved even when meetings are booked
 * in those days: the managers get a 'time_off' alert so they can move them.
 */
export async function addTimeOff(v: Viewer, userId: string, input: SalesTimeOffInput, now = new Date()): Promise<SalesTimeOff> {
  const person = await changeable(v, userId);
  const range: DayRange = { startsOn: input.startsOn, endsOn: input.endsOn };
  const problem = timeOffProblem(range, istDate(now));
  if (problem) throw new BadRequestError(problem, { code: 'bad_time_off' });
  const sql = sqlOrThrow();
  const row = await sql.begin(async (txx) => {
    const tx = txx as unknown as Sql;
    // One add at a time per person, so two quick taps can't both pass the overlap check.
    await tx`select pg_advisory_xact_lock(hashtext(${`sales_team:time_off:${userId}`}))`;
    const [clash] = await tx<{ starts_on: string; ends_on: string }[]>`
      select starts_on::text as starts_on, ends_on::text as ends_on from sales_time_off
      where user_id = ${userId}::uuid and cancelled_at is null
        and starts_on <= ${range.endsOn}::date and ends_on >= ${range.startsOn}::date
      order by starts_on limit 1`;
    if (clash) {
      const both: DayRange = {
        startsOn: clash.starts_on > range.startsOn ? clash.starts_on : range.startsOn,
        endsOn: clash.ends_on < range.endsOn ? clash.ends_on : range.endsOn,
      };
      throw new HttpError(409, `${person.name} already has time off on ${dayRangeLabel(both)}`, { code: 'time_off_overlap' });
    }
    const [r] = await tx<TimeOffRow[]>`
      insert into sales_time_off (user_id, starts_on, ends_on, note, created_by_id)
      values (${userId}::uuid, ${range.startsOn}::date, ${range.endsOn}::date, ${input.note?.trim() || null}, ${v.id}::uuid)
      returning id, user_id, ${person.name}::text as user_name, starts_on::text as starts_on, ends_on::text as ends_on, note, created_at`;
    return r;
  });
  const [{ n } = { n: 0 }] = await sql<{ n: number }[]>`
    select count(*)::int as n from crm_meetings
    where assigned_to_id = ${userId}::uuid and status = 'SCHEDULED'
      and starts_at >= ${istMidnightOf(range.startsOn)} and starts_at < ${istMidnightOf(addDays(range.endsOn, 1))}`;
  if (n > 0) {
    await alertSales(await salesManagerIds(), {
      kind: 'time_off', leadId: null,
      title: `${person.name} is off ${dayRangeLabel(range)} with ${n} meeting${n === 1 ? '' : 's'} booked`,
      body: 'Give those meetings to someone else, or move them to another day.',
    });
  }
  await announce(userId);
  return toTimeOff(row!);
}

/** POST /time-off/:id/cancel. */
export async function cancelTimeOff(v: Viewer, id: string): Promise<void> {
  const sql = sqlOrThrow();
  const [row] = await sql<{ user_id: string }[]>`
    select t.user_id from sales_time_off t join sales_staff s on s.user_id = t.user_id and s.removed_at is null
    where t.id = ${id}::uuid and t.cancelled_at is null`;
  if (!row || (!isManager(v) && row.user_id !== v.id)) throw new NotFoundError('Time off not found');
  await sql`update sales_time_off set cancelled_at = now() where id = ${id}::uuid and cancelled_at is null`;
  await announce(row.user_id);
}

// ---- used by meetings, round-robin and the demo pick -------------------------

/**
 * Why a meeting at [start, end] can't go to this person (off that day, or
 * outside their hours), or null. Null for superadmins and anyone without a
 * staff row: they are never away.
 */
export async function awayFor(userId: string, start: Date, end: Date, tx?: Sql): Promise<string | null> {
  const sql = tx ?? sqlOrThrow();
  const [r] = await sql<{ name: string; work_hours: unknown }[]>`
    select u.name, s.work_hours from users u join sales_staff s on s.user_id = u.id
    where u.id = ${userId}::uuid and u.sales_role is not null and s.removed_at is null`;
  if (!r) return null;
  const day = istDate(start);
  const off = await timeOffBetween([userId], day, day, sql);
  return awayReason({ name: r.name, workHours: hoursOrCompany(r.work_hours), timeOff: off }, start, end);
}

/** Refuse a booking for someone away then (409 rep_away), unless allowAway. */
export async function assertNotAway(userId: string | null, start: Date, durationMin: number, allowAway?: boolean): Promise<void> {
  if (!userId || allowAway) return;
  const reason = await awayFor(userId, start, new Date(start.getTime() + durationMin * 60_000));
  if (reason) throw new HttpError(409, reason, { code: 'rep_away' });
}

/** Time off grouped by person, for a few people over [from, to]. */
export async function timeOffByPerson(userIds: string[], from: string, to: string, tx?: Sql): Promise<Map<string, DayRange[]>> {
  const out = new Map<string, DayRange[]>();
  for (const t of await timeOffBetween(userIds, from, to, tx)) out.set(t.userId, [...(out.get(t.userId) ?? []), { startsOn: t.startsOn, endsOn: t.endsOn }]);
  return out;
}
