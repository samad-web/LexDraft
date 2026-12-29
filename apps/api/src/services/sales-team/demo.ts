/**
 * Demo bookings and the sales team (sales-team.md, migration 0170). A slot
 * holds as many bookings as there are staff free to take it (at least 1, the
 * owner, when there are no staff). Each booking becomes a crm_meetings row
 * given to a free rep, who must accept the lead like any other hand-over.
 *
 * Phase 2 (0172): "free" also means working then: not on time off that day
 * and the whole call inside their hours (hours.ts). When nobody works at a
 * time the owner takes it (capacity 1, as with no staff), so difai.in never
 * loses its slots. The lead's city and language are preferred when the team
 * setting is on.
 */
import type { SalesViewerRole } from '@lexdraft/types';
import { logger } from '../../logger';
import { formatDate, formatTime } from '../../lib/sales/rules';
import { sqlOrThrow, type Sql } from '../sales/leads.repo';
import { syncDemoBooking } from '../sales/pipeline.service';
import { alertSales, publishSales, salesManagerIds } from './alerts';
import { assignLead } from './assignment';
import { timeOffByPerson } from './availability';
import { awayReason, byFairness, hoursOrCompany, istDate, matchOrder, type Candidate } from './hours';
import { readTeamSettings } from './scope';

/** Staff who can take a demo: active, set up (password set), not removed, available. */
const STAFF_FREE = (sql: Sql) => sql`
  u.sales_role is not null and u.status = 'active' and s.removed_at is null and s.available and s.password_set_at is not null`;

interface FreeStaff extends Candidate { role: SalesViewerRole; name: string }

/** Those staff, with their hours and the time off touching [from, to]. */
async function freeStaff(sql: Sql, from: Date, to: Date, busyAt?: { start: Date; end: Date }): Promise<FreeStaff[]> {
  const rows = await sql<{ id: string; name: string; role: 'rep' | 'manager'; city: string | null; languages: string[] | null; work_hours: unknown; created_at: Date; last_at: Date | null }[]>`
    select u.id, u.name, u.sales_role as role, s.city, s.languages, s.work_hours, s.created_at,
      (select max(a.created_at) from crm_lead_assignments a
        where a.to_user_id = u.id and a.reason in ('manual', 'round_robin', 'demo_booking')) as last_at
    from users u join sales_staff s on s.user_id = u.id
    where ${STAFF_FREE(sql)}
      ${busyAt ? sql`and not exists (
        select 1 from crm_meetings m where m.assigned_to_id = u.id and m.status = 'SCHEDULED'
          and m.starts_at < ${busyAt.end} and m.starts_at + make_interval(mins => m.duration_min) > ${busyAt.start})` : sql``}`;
  if (!rows?.length) return [];
  const off = await timeOffByPerson(rows.map((r) => r.id), istDate(from), istDate(to), sql);
  return rows.map((r) => ({
    id: r.id, name: r.name, role: r.role, city: r.city, languages: r.languages ?? [], workHours: hoursOrCompany(r.work_hours),
    timeOff: off.get(r.id) ?? [], lastAssignedAt: r.last_at, createdAt: r.created_at,
  }));
}

/** Working for the whole call: not off that day, inside their hours. */
const worksDuring = (p: FreeStaff, start: Date, end: Date) => awayReason(p, start, end) === null;

/** Staff who can take demos at all; with a slot, only those working then. */
export async function availableStaffCount(tx?: Sql, slot?: { start: Date; end: Date }): Promise<number> {
  const now = new Date();
  const people = await freeStaff(tx ?? sqlOrThrow(), slot?.start ?? now, slot?.end ?? now);
  return slot ? people.filter((p) => worksDuring(p, slot.start, slot.end)).length : people.length;
}

/**
 * Bookings one slot can take: one per staff member working then. `staff` is
 * everyone who takes demos (any time). When nobody works then (no staff at
 * all, or everyone off or outside their hours) the owner takes it: capacity
 * 1, and `owner` is true so the owner's Google busy times count. Such a
 * booking gets no rep and the managers are told (afterDemoBooked).
 * Without a slot: one per staff member, at least one.
 */
export async function slotCapacity(tx?: Sql, slot?: { start: Date; end: Date }): Promise<{ staff: number; capacity: number; owner: boolean }> {
  const now = new Date();
  const people = await freeStaff(tx ?? sqlOrThrow(), slot?.start ?? now, slot?.end ?? now);
  const staff = people.length;
  if (!slot) return { staff, capacity: Math.max(1, staff), owner: !staff };
  const working = people.filter((p) => worksDuring(p, slot.start, slot.end)).length;
  return { staff, capacity: Math.max(1, working), owner: working === 0 };
}

/** For the slot list: one load for the whole range, then the capacity of each time (same rule as slotCapacity). */
export async function slotPlanner(from: Date, to: Date, tx?: Sql): Promise<{
  staff: number; capacityAt: (start: Date, end: Date) => number; ownerAt: (start: Date, end: Date) => boolean;
}> {
  const people = await freeStaff(tx ?? sqlOrThrow(), from, to);
  const working = (start: Date, end: Date) => people.filter((p) => worksDuring(p, start, end)).length;
  return {
    staff: people.length,
    capacityAt: (start, end) => Math.max(1, working(start, end)),
    ownerAt: (start, end) => working(start, end) === 0,
  };
}

/** Reps before managers, then whoever had a new lead longest ago. */
const demoTie = (a: FreeStaff, b: FreeStaff) => Number(b.role === 'rep') - Number(a.role === 'rep') || byFairness(a, b);

/**
 * After a booking is saved: the lead (pipeline sync), then a free person for
 * that time (the lead's own rep first, then reps before managers, then who
 * had a lead longest ago), and the meeting. Never throws: the booking stands.
 */
export async function afterDemoBooked(demoRequestId: string, b: { start: Date; minutes: number; meetUrl: string | null }): Promise<void> {
  try {
    await syncDemoBooking(demoRequestId);
    const sql = sqlOrThrow();
    const [lead] = await sql<{ id: string; name: string; assigned_to_id: string | null; city: string | null; language: string | null }[]>`
      select id, name, assigned_to_id, city, language from crm_leads where demo_request_id = ${demoRequestId}::uuid`;
    if (!lead) return;
    const end = new Date(b.start.getTime() + b.minutes * 60_000);
    const { matchCityLanguage } = await readTeamSettings();
    const placed = await sql.begin(async (txx) => {
      const tx = txx as unknown as Sql;
      // One pick at a time, so two bookings never get the same person.
      await tx`select pg_advisory_xact_lock(hashtext('sales_team:demo_pick'))`;
      const [already] = await tx<{ id: string }[]>`select id from crm_meetings where demo_request_id = ${demoRequestId}::uuid limit 1`;
      if (already) return null;
      // Free then (no other meeting), working then (hours, time off); the lead's own
      // rep first, then city and language, then reps before managers, then fairness.
      const free = (await freeStaff(tx, b.start, end, { start: b.start, end })).filter((p) => worksDuring(p, b.start, end));
      const rep = free.find((p) => p.id === lead.assigned_to_id) ?? matchOrder(free, lead, matchCityLanguage, demoTie)[0];
      const [m] = await tx<{ id: string }[]>`
        insert into crm_meetings (lead_id, assigned_to_id, demo_request_id, mode, starts_at, duration_min, join_url, note)
        values (${lead.id}::uuid, ${rep?.id ?? null}, ${demoRequestId}::uuid, ${b.meetUrl ? 'VIDEO' : 'PHONE'}, ${b.start},
                ${b.minutes}, ${b.meetUrl}, 'Booked on difai.in')
        returning id`;
      return { meetingId: m!.id, repId: rep?.id ?? null, staff: await availableStaffCount(tx) };
    }) as { meetingId: string; repId: string | null; staff: number } | null;
    if (!placed) return;
    const when = `${formatDate(b.start)}, ${formatTime(b.start)}`;
    if (placed.repId && placed.repId !== lead.assigned_to_id) {
      await assignLead({ leadId: lead.id, toId: placed.repId, byId: null, reason: 'demo_booking', note: `Demo ${when}` });
    } else if (placed.repId) {
      await alertSales([placed.repId], { kind: 'info', leadId: lead.id, meetingId: placed.meetingId, title: `Demo booked: ${lead.name}`, body: when });
    } else if (placed.staff > 0) {
      // Staff exist but all are busy, off or outside their hours then: a manager must find someone.
      await alertSales(await salesManagerIds(), {
        kind: 'info', leadId: lead.id, meetingId: placed.meetingId, title: `Demo booked, nobody free: ${lead.name}`, body: `${when}. Give the meeting to someone.`,
      });
    }
    const ids = [placed.repId, ...(await salesManagerIds())].filter((x): x is string => !!x);
    await publishSales([...new Set(ids)], { type: 'meeting.updated', meetingId: placed.meetingId, leadId: lead.id }).catch(() => undefined);
  } catch (err) {
    logger.error({ err, demoRequestId }, 'sales team: demo booking hand-over failed');
  }
}
