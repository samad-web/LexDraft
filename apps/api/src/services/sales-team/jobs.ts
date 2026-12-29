/**
 * Sales team background work, every minute (jobs.service 'sales.team'):
 * accept timeouts, "meeting in 15 minutes", overdue tasks and the
 * round-robin backstop. Each step claims its rows, so a second run at the
 * same time does nothing twice.
 */
import { logger } from '../../logger';
import { formatTime } from '../../lib/sales/rules';
import { sqlOrThrow } from '../sales/leads.repo';
import { alertSales } from './alerts';
import { expireAccepts, roundRobinSweep } from './assignment';

const MIN = 60_000;
const MODE_LABEL: Record<string, string> = { VISIT: 'Visit', VIDEO: 'Video call', PHONE: 'Phone call', WHATSAPP: 'WhatsApp call', EVENT: 'Event' };

/** The rep's alert 15 minutes before a meeting (60 before a visit: travel time). Once per meeting and time. */
export async function alertMeetingsSoon(now = new Date()): Promise<number> {
  const sql = sqlOrThrow();
  const rows = await sql<{ id: string; lead_id: string; assigned_to_id: string; mode: string; starts_at: Date; lead_name: string; address: string | null }[]>`
    update crm_meetings m set rep_alerted_at = ${now}
    from crm_leads l
    where l.id = m.lead_id and m.status = 'SCHEDULED' and m.rep_alerted_at is null and m.assigned_to_id is not null
      and m.starts_at > ${new Date(now.getTime() - 5 * MIN)}
      and m.starts_at <= ${now}::timestamptz + make_interval(mins => case when m.mode = 'VISIT' then 60 else 15 end)
    returning m.id, m.lead_id, m.assigned_to_id, m.mode, m.starts_at, l.name as lead_name, m.address`;
  for (const m of rows) {
    await alertSales([m.assigned_to_id], {
      kind: 'meeting_soon', leadId: m.lead_id, meetingId: m.id,
      title: `${MODE_LABEL[m.mode] ?? 'Meeting'} with ${m.lead_name} at ${formatTime(m.starts_at)}`,
      body: m.mode === 'VISIT' && m.address ? m.address : null,
    });
  }
  return rows.length;
}

/**
 * Once per task: "overdue" to its sales staff assignee. There is no column
 * for it (no migration in Phase 1): an alert of kind task_overdue for the
 * same person, lead and title made after the due time counts as sent.
 * Only tasks due in the last day, so old admin tasks are not dug up.
 */
export async function alertOverdueTasks(now = new Date()): Promise<number> {
  const sql = sqlOrThrow();
  const rows = await sql<{ id: string; lead_id: string | null; assigned_to_id: string; title: string; due_at: Date }[]>`
    select t.id, t.lead_id, t.assigned_to_id, t.title, t.due_at
    from crm_tasks t join users u on u.id = t.assigned_to_id
    where not t.done and t.due_at < ${now} and t.due_at > ${new Date(now.getTime() - 24 * 60 * MIN)}
      and u.sales_role is not null and u.status = 'active'
      and not exists (
        select 1 from crm_notifications n
        where n.user_id = t.assigned_to_id and n.kind = 'task_overdue' and n.created_at >= t.due_at
          and n.lead_id is not distinct from t.lead_id and n.title = ${'Task overdue: '} || left(t.title, 100))
    order by t.due_at limit 100`;
  for (const t of rows) {
    await alertSales([t.assigned_to_id], {
      kind: 'task_overdue', leadId: t.lead_id, title: `Task overdue: ${t.title.slice(0, 100)}`, body: `It was due at ${formatTime(t.due_at)}.`,
    });
  }
  return rows.length;
}

export async function runSalesTeamJobs(now = new Date()) {
  const step = async (name: string, fn: () => Promise<number>) => {
    try { return await fn(); } catch (err) { logger.error({ err }, `sales team: ${name} failed`); return -1; }
  };
  return {
    acceptTimeouts: await step('accept timeout', () => expireAccepts(now)),
    meetingsSoon: await step('meeting alerts', () => alertMeetingsSoon(now)),
    overdueTasks: await step('overdue tasks', () => alertOverdueTasks(now)),
    roundRobin: await step('round-robin', () => roundRobinSweep(now)),
  };
}
