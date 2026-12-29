/**
 * Demo bookings and the sales team (sales-team.md, migration 0170). A slot
 * holds as many bookings as there are available staff (at least 1, the
 * owner, as before staff). Each booking becomes a crm_meetings row given to
 * a free rep, who must accept the lead like any other hand-over.
 */
import { logger } from '../../logger';
import { formatDate, formatTime } from '../../lib/sales/rules';
import { sqlOrThrow, type Sql } from '../sales/leads.repo';
import { syncDemoBooking } from '../sales/pipeline.service';
import { alertSales, publishSales, salesManagerIds } from './alerts';
import { assignLead } from './assignment';

/** Staff who can take a demo now: active, set up (password set), not removed, available. */
const STAFF_FREE = (sql: Sql) => sql`
  u.sales_role is not null and u.status = 'active' and s.removed_at is null and s.available and s.password_set_at is not null`;

export async function availableStaffCount(tx?: Sql): Promise<number> {
  const sql = tx ?? sqlOrThrow();
  const [r] = await sql<{ n: number }[]>`
    select count(*)::int as n from users u join sales_staff s on s.user_id = u.id where ${STAFF_FREE(sql)}`;
  return r?.n ?? 0;
}

/** Bookings one slot can take: one per available staff member, at least one. */
export async function slotCapacity(tx?: Sql): Promise<{ staff: number; capacity: number }> {
  const staff = await availableStaffCount(tx);
  return { staff, capacity: Math.max(1, staff) };
}

/**
 * After a booking is saved: the lead (pipeline sync), then a free person for
 * that time (the lead's own rep first, then reps before managers, then who
 * had a lead longest ago), and the meeting. Never throws: the booking stands.
 */
export async function afterDemoBooked(demoRequestId: string, b: { start: Date; minutes: number; meetUrl: string | null }): Promise<void> {
  try {
    await syncDemoBooking(demoRequestId);
    const sql = sqlOrThrow();
    const [lead] = await sql<{ id: string; name: string; assigned_to_id: string | null }[]>`
      select id, name, assigned_to_id from crm_leads where demo_request_id = ${demoRequestId}::uuid`;
    if (!lead) return;
    const end = new Date(b.start.getTime() + b.minutes * 60_000);
    const placed = await sql.begin(async (txx) => {
      const tx = txx as unknown as Sql;
      // One pick at a time, so two bookings never get the same person.
      await tx`select pg_advisory_xact_lock(hashtext('sales_team:demo_pick'))`;
      const [already] = await tx<{ id: string }[]>`select id from crm_meetings where demo_request_id = ${demoRequestId}::uuid limit 1`;
      if (already) return null;
      const [rep] = await tx<{ id: string }[]>`
        select u.id from users u join sales_staff s on s.user_id = u.id
        where ${STAFF_FREE(tx)}
          and not exists (
            select 1 from crm_meetings m where m.assigned_to_id = u.id and m.status = 'SCHEDULED'
              and m.starts_at < ${end} and m.starts_at + make_interval(mins => m.duration_min) > ${b.start})
        order by (u.id = ${lead.assigned_to_id}::uuid) desc nulls last, (u.sales_role = 'rep') desc,
          (select max(a.created_at) from crm_lead_assignments a
            where a.to_user_id = u.id and a.reason in ('manual', 'round_robin', 'demo_booking')) asc nulls first,
          u.id
        limit 1`;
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
      // Staff exist but all are busy then: a manager must find someone.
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
