/**
 * Giving a lead to someone (sales-team.md): manual, round-robin, demo
 * booking, accept, return and accept timeout. Every hand-over is a
 * crm_lead_assignments row. A sales staff member must accept within the
 * team's working minutes (10:00-19:00 Mon-Sat IST), or the lead goes back
 * to the managers (jobs.ts). It is never passed from rep to rep by itself.
 */
import type { SalesAssignmentEntry } from '@lexdraft/types';
import { logger } from '../../logger';
import { BadRequestError, ForbiddenError, NotFoundError } from '../../lib/errors';
import { addWorkingMinutes, formatReplyBy } from '../../lib/sales/working-hours';
import { STAGES } from '../../lib/sales/stages';
import { addActivity, sqlOrThrow, type Sql } from '../sales/leads.repo';
import { alertSales, publishSales, salesManagerIds } from './alerts';
import { timeOffByPerson } from './availability';
import { addDays, addOwnWorkingMinutes, hoursOrCompany, istDate, parseWorkHours, pickRoundRobin } from './hours';
import { readTeamSettings, type Viewer } from './scope';

export type AssignReason = SalesAssignmentEntry['reason'];

const OPEN_STAGES = (Object.keys(STAGES) as Array<keyof typeof STAGES>).filter((k) => STAGES[k].kind === 'open');

export const RETURN_REASONS: Array<{ key: string; label: string }> = [
  { key: 'too_busy', label: 'Too many leads right now' },
  { key: 'language', label: "Speaks a language I don't" },
  { key: 'too_far', label: 'Too far from me' },
  { key: 'knows_me', label: 'I know this person' },
  { key: 'wrong_lead', label: 'Not a real lead' },
  { key: 'other', label: 'Other' },
];

export interface Assignee { id: string; name: string; staff: boolean }

/** Someone a lead may be given to: active sales staff (not removed) or an active superadmin. */
export async function assignable(userId: string, tx?: Sql): Promise<Assignee | null> {
  const sql = tx ?? sqlOrThrow();
  const [u] = await sql<{ id: string; name: string; staff: boolean }[]>`
    select u.id, u.name, (u.sales_role is not null) as staff
    from users u left join sales_staff s on s.user_id = u.id
    where u.id = ${userId}::uuid and u.status = 'active'
      and ((u.sales_role is not null and s.user_id is not null and s.removed_at is null) or u.is_superadmin)`;
  return u ?? null;
}

const nameOf = async (sql: Sql, id: string | null) =>
  id ? ((await sql<{ name: string }[]>`select name from users where id = ${id}::uuid`)[0]?.name ?? null) : null;

/**
 * The lead's open tasks and SCHEDULED meetings follow the lead (from the old
 * assignee, or unowned, to the new one). A meeting stays put when the new
 * person already has one at that time.
 */
async function moveOpenWork(tx: Sql, leadId: string, from: string | null, to: string | null): Promise<void> {
  await tx`
    update crm_tasks set assigned_to_id = ${to}
    where lead_id = ${leadId}::uuid and not done
      and (assigned_to_id is null or assigned_to_id = ${from}::uuid)`;
  await tx`
    update crm_meetings m set assigned_to_id = ${to}
    where m.lead_id = ${leadId}::uuid and m.status = 'SCHEDULED'
      and (m.assigned_to_id is null or m.assigned_to_id = ${from}::uuid)
      and (${to}::uuid is null or not exists (
        select 1 from crm_meetings x where x.assigned_to_id = ${to}::uuid and x.starts_at = m.starts_at and x.status = 'SCHEDULED' and x.id <> m.id))`;
}

/**
 * The accept deadline: `minutes` of the person's own working time, starting
 * at their next working minute (their hours, skipping their days off). With
 * company hours and no time off it is the company clock, as before.
 */
async function acceptDueAt(tx: Sql, userId: string, now: Date, minutes: number): Promise<Date> {
  const [s] = await tx<{ work_hours: unknown }[]>`select work_hours from sales_staff where user_id = ${userId}::uuid`;
  const today = istDate(now);
  const off = (await timeOffByPerson([userId], today, addDays(today, 400), tx)).get(userId) ?? [];
  if (!parseWorkHours(s?.work_hours) && !off.length) return addWorkingMinutes(now, minutes);
  return addOwnWorkingMinutes(hoursOrCompany(s?.work_hours), off, now, minutes);
}

interface Applied { leadId: string; leadName: string; leadCode: string; fromId: string | null; toId: string | null; toName: string | null; dueAt: Date | null }

/**
 * The hand-over itself, inside the caller's transaction (the lead row is
 * locked). Accept is needed when the new person is sales staff and did not
 * take it themselves; superadmins have it at once.
 */
async function apply(tx: Sql, o: {
  leadId: string; toId: string | null; byId: string | null; reason: AssignReason; note?: string | null; now?: Date;
}): Promise<Applied> {
  const now = o.now ?? new Date();
  const [lead] = await tx<{ id: string; name: string; code: string; assigned_to_id: string | null }[]>`
    select id, name, code, assigned_to_id from crm_leads where id = ${o.leadId}::uuid for update`;
  if (!lead) throw new NotFoundError('Lead not found');
  let to: Assignee | null = null;
  if (o.toId) {
    to = await assignable(o.toId, tx);
    if (!to) throw new BadRequestError('Choose an active member of the sales team.', { code: 'not_assignable' });
  }
  const needsAccept = !!to && to.staff && to.id !== o.byId;
  const dueAt = needsAccept ? await acceptDueAt(tx, to!.id, now, (await readTeamSettings()).acceptMinutes) : null;
  await tx`
    update crm_leads set
      assigned_to_id = ${to?.id ?? null},
      assigned_at = ${to ? now : null},
      accepted_at = ${to && !needsAccept ? now : null},
      accept_due_at = ${dueAt}
    where id = ${lead.id}::uuid`;
  await tx`
    insert into crm_lead_assignments (lead_id, from_user_id, to_user_id, by_user_id, reason, note)
    values (${lead.id}::uuid, ${lead.assigned_to_id}, ${to?.id ?? null}, ${o.byId}, ${o.reason}, ${o.note?.slice(0, 500) ?? null})`;
  if (lead.assigned_to_id !== (to?.id ?? null)) {
    await moveOpenWork(tx, lead.id, lead.assigned_to_id, to?.id ?? null);
    // The old person's "New deal for you" pop-up for this lead is over: it is not theirs now.
    if (lead.assigned_to_id) await closeAssignedAlerts(tx, lead.assigned_to_id, lead.id);
  }
  const how = o.reason === 'round_robin' ? ' (round-robin)' : o.reason === 'demo_booking' ? ' (demo booking)' : '';
  await addActivity(lead.id, {
    type: 'SYSTEM', userId: o.byId,
    title: to ? `Given to ${to.name}${how}` : 'Moved to Unassigned',
    body: o.note ?? null,
  }, tx);
  return { leadId: lead.id, leadName: lead.name, leadCode: lead.code, fromId: lead.assigned_to_id, toId: to?.id ?? null, toName: to?.name ?? null, dueAt };
}

/** After the commit: the pop-up for the new person, and a refresh for everyone watching. */
async function announce(a: Applied, byId: string | null): Promise<void> {
  try {
    if (a.toId && a.dueAt) {
      await alertSales([a.toId], {
        kind: 'assigned', ackRequired: true, leadId: a.leadId,
        title: `New lead for you: ${a.leadName}`,
        body: `${a.leadCode}. Accept by ${formatReplyBy(a.dueAt, new Date())}, or it goes back to the manager.`,
      });
    } else if (a.toId && a.toId !== byId) {
      await alertSales([a.toId], { kind: 'info', leadId: a.leadId, title: `Lead given to you: ${a.leadName}`, body: a.leadCode });
    }
    // The old person too, so an open Accept pop-up for this lead closes.
    await publishSales([...new Set([a.toId, a.fromId, ...(await salesManagerIds())].filter((x): x is string => !!x))], { type: 'lead.updated', leadId: a.leadId });
  } catch (err) {
    logger.warn({ err, leadId: a.leadId }, 'sales team: assignment alert failed');
  }
}

/** Give a lead to someone (or to nobody). Manual from /sales or /admin, or by the demo booker. */
export async function assignLead(o: { leadId: string; toId: string | null; byId: string | null; reason: AssignReason; note?: string | null }): Promise<Applied> {
  const sql = sqlOrThrow();
  const a = await sql.begin((tx) => apply(tx as unknown as Sql, o)) as Applied;
  await announce(a, o.byId);
  return a;
}

/**
 * Round-robin (when switched on): an unassigned open lead goes to an
 * available rep. One at a time (advisory lock), so two new leads never pick
 * the same "next" rep. Phase 2: people working now first; when nobody is
 * (night, Sunday, a day everyone is off), whoever works first next, whose
 * accept clock starts when they begin. Among those, with matchCityLanguage
 * on, the same city first, then the lead's language, then the rep whose last
 * new lead is the oldest (hours.ts pickRoundRobin). Returns the rep, or null
 * only when round-robin is off, the lead is taken, no rep is available, or
 * nobody works in the next 14 days (the lead then waits in Unassigned).
 */
export async function roundRobinAssign(leadId: string, now = new Date()): Promise<string | null> {
  const settings = await readTeamSettings();
  if (!settings.roundRobin) return null;
  const sql = sqlOrThrow();
  const a = await sql.begin(async (txx) => {
    const tx = txx as unknown as Sql;
    await tx`select pg_advisory_xact_lock(hashtext('sales_team:round_robin'))`;
    const [lead] = await tx<{ id: string; city: string | null; language: string | null }[]>`
      select id, city, language from crm_leads where id = ${leadId}::uuid and assigned_to_id is null and stage = any(${OPEN_STAGES}::text[])`;
    if (!lead) return null;
    const reps = await tx<{ id: string; city: string | null; languages: string[] | null; work_hours: unknown; created_at: Date; last_at: Date | null }[]>`
      select u.id, s.city, s.languages, s.work_hours, s.created_at,
        (select max(a.created_at) from crm_lead_assignments a
          where a.to_user_id = u.id and a.reason in ('manual', 'round_robin', 'demo_booking')) as last_at
      from users u join sales_staff s on s.user_id = u.id
      where u.sales_role = 'rep' and u.status = 'active' and s.removed_at is null and s.available`;
    if (!reps.length) return null;
    const today = istDate(now);
    const off = await timeOffByPerson(reps.map((r) => r.id), today, addDays(today, 15), tx);
    const pick = pickRoundRobin(reps.map((r) => ({
      id: r.id, workHours: hoursOrCompany(r.work_hours), timeOff: off.get(r.id) ?? [], city: r.city, languages: r.languages ?? [],
      lastAssignedAt: r.last_at, createdAt: r.created_at,
    })), lead, now, settings.matchCityLanguage);
    if (!pick) return null;
    return apply(tx, { leadId, toId: pick.id, byId: null, reason: 'round_robin', now });
  }) as Applied | null;
  if (!a) return null;
  await announce(a, null);
  return a.toId;
}

/** Fire-and-forget round-robin for the places that create leads (never breaks sign-up or booking). */
export function roundRobinSoon(leadId: string): void {
  void roundRobinAssign(leadId).catch((err) => logger.error({ err, leadId }, 'sales team: round-robin failed'));
}

/** Marks the caller's "assigned" pop-ups for this lead as answered. */
/**
 * Someone's unanswered "assigned" pop-ups for a lead, marked answered: used
 * whenever the lead is given away from them (manual, round-robin, demo
 * booking, accept timeout, given back, staff removed), so no stale Accept
 * pop-up is left behind.
 */
export async function closeAssignedAlerts(tx: Sql, userId: string, leadId: string | string[]): Promise<void> {
  const ids = Array.isArray(leadId) ? leadId : [leadId];
  if (!ids.length) return;
  await tx`
    update crm_notifications set acked_at = now(), read = true
    where user_id = ${userId}::uuid and lead_id = any(${ids}::uuid[]) and kind = 'assigned' and acked_at is null`;
}

async function ackAssigned(tx: Sql, userId: string, leadId: string): Promise<void> {
  await tx`
    update crm_notifications set acked_at = now(), read = true
    where user_id = ${userId}::uuid and lead_id = ${leadId}::uuid and kind = 'assigned' and acked_at is null`;
}

async function lockOwnLead(tx: Sql, v: Viewer, leadId: string) {
  const [lead] = await tx<{ id: string; name: string; code: string; assigned_to_id: string | null; accepted_at: Date | null }[]>`
    select id, name, code, assigned_to_id, accepted_at from crm_leads where id = ${leadId}::uuid for update`;
  // A rep only ever sees their own leads; a manager sees it but it is not theirs to answer.
  if (!lead || (v.role === 'rep' && lead.assigned_to_id !== v.id)) throw new NotFoundError('Lead not found');
  if (lead.assigned_to_id !== v.id) throw new ForbiddenError('Only the person this lead was given to can do this.', { code: 'not_assignee' });
  return lead;
}

/** The assignee takes the lead. Accepting twice is harmless. */
export async function acceptLead(v: Viewer, leadId: string): Promise<void> {
  const sql = sqlOrThrow();
  await sql.begin(async (txx) => {
    const tx = txx as unknown as Sql;
    const lead = await lockOwnLead(tx, v, leadId);
    await ackAssigned(tx, v.id, leadId);
    if (lead.accepted_at) return;
    await tx`update crm_leads set accepted_at = now(), accept_due_at = null where id = ${leadId}::uuid`;
    await tx`
      insert into crm_lead_assignments (lead_id, from_user_id, to_user_id, by_user_id, reason)
      values (${leadId}::uuid, ${v.id}::uuid, ${v.id}::uuid, ${v.id}::uuid, 'accepted')`;
    await addActivity(leadId, { type: 'SYSTEM', userId: v.id, title: `Accepted by ${await nameOf(tx, v.id) ?? 'the assignee'}` }, tx);
  });
  await publishSales(await salesManagerIds(), { type: 'lead.updated', leadId }).catch(() => undefined);
}

/** The assignee gives the lead back: Unassigned, and the managers are told. */
export async function returnLead(v: Viewer, leadId: string, reason: string, note?: string | null): Promise<void> {
  const sql = sqlOrThrow();
  const label = RETURN_REASONS.find((r) => r.key === reason)?.label ?? reason;
  const text = note?.trim() ? `${label}: ${note.trim()}` : label;
  const out = await sql.begin(async (txx) => {
    const tx = txx as unknown as Sql;
    const lead = await lockOwnLead(tx, v, leadId);
    await ackAssigned(tx, v.id, leadId);
    await tx`update crm_leads set assigned_to_id = null, assigned_at = null, accepted_at = null, accept_due_at = null where id = ${leadId}::uuid`;
    await tx`
      insert into crm_lead_assignments (lead_id, from_user_id, to_user_id, by_user_id, reason, note)
      values (${leadId}::uuid, ${v.id}::uuid, null, ${v.id}::uuid, 'returned', ${text.slice(0, 500)})`;
    await moveOpenWork(tx, leadId, v.id, null);
    const name = await nameOf(tx, v.id) ?? 'The assignee';
    await addActivity(leadId, { type: 'SYSTEM', userId: v.id, title: `Given back by ${name}`, body: text }, tx);
    return { lead, name };
  }) as { lead: { name: string; code: string }; name: string };
  const managers = await salesManagerIds();
  await alertSales(managers, {
    kind: 'returned', leadId,
    title: `${out.name} gave back ${out.lead.name}`,
    body: `${out.lead.code}: ${text}. It is in Unassigned now.`,
  });
  await publishSales(managers, { type: 'lead.updated', leadId }).catch(() => undefined);
}

/**
 * Accept timeout (jobs.ts): leads not accepted in time go back to Unassigned
 * and the managers are told. Never passed to another rep by itself.
 */
export async function expireAccepts(now = new Date()): Promise<number> {
  const sql = sqlOrThrow();
  const due = await sql<{ id: string }[]>`
    select id from crm_leads where accept_due_at < ${now} and accepted_at is null and assigned_to_id is not null
    order by accept_due_at limit 200`;
  let n = 0;
  for (const { id } of due) {
    try {
      const out = await sql.begin(async (txx) => {
        const tx = txx as unknown as Sql;
        const [lead] = await tx<{ id: string; name: string; code: string; assigned_to_id: string }[]>`
          select id, name, code, assigned_to_id from crm_leads
          where id = ${id}::uuid and accept_due_at < ${now} and accepted_at is null and assigned_to_id is not null
          for update skip locked`;
        if (!lead) return null;
        await tx`update crm_leads set assigned_to_id = null, assigned_at = null, accept_due_at = null where id = ${id}::uuid`;
        await tx`
          insert into crm_lead_assignments (lead_id, from_user_id, to_user_id, by_user_id, reason)
          values (${id}::uuid, ${lead.assigned_to_id}::uuid, null, null, 'accept_timeout')`;
        await tx`
          update crm_notifications set read = true, acked_at = now()
          where user_id = ${lead.assigned_to_id}::uuid and lead_id = ${id}::uuid and kind = 'assigned' and acked_at is null`;
        await moveOpenWork(tx, id, lead.assigned_to_id, null);
        const rep = await nameOf(tx, lead.assigned_to_id) ?? 'The rep';
        await addActivity(id, { type: 'SYSTEM', title: `${rep} did not accept in time: moved to Unassigned` }, tx);
        return { lead, rep };
      }) as { lead: { id: string; name: string; code: string; assigned_to_id: string }; rep: string } | null;
      if (!out) continue;
      n++;
      const managers = await salesManagerIds();
      await alertSales(managers, {
        kind: 'accept_timeout', leadId: id,
        title: `${out.rep} did not accept ${out.lead.name} in time`,
        body: `${out.lead.code} is back in Unassigned. Give it to someone else.`,
      });
      await publishSales([...managers, out.lead.assigned_to_id], { type: 'lead.updated', leadId: id }).catch(() => undefined);
    } catch (err) {
      logger.error({ err, leadId: id }, 'sales team: accept timeout failed');
    }
  }
  return n;
}

/**
 * Backstop for round-robin: new unassigned leads that nobody has handled yet
 * (WhatsApp first messages are created in inbound.service). Only leads from
 * the last 6 hours, so switching round-robin on never hands out the backlog.
 * Phase 2: the pick no longer waits for someone to be working (nobody
 * working now -> whoever starts first next), so a lead is only left here
 * when no rep is available, or nobody works in the next 14 days; managers
 * see it in Unassigned and Missed.
 */
export async function roundRobinSweep(now = new Date()): Promise<number> {
  if (!(await readTeamSettings()).roundRobin) return 0;
  const sql = sqlOrThrow();
  const rows = await sql<{ id: string }[]>`
    select l.id from crm_leads l
    where l.assigned_to_id is null and l.stage = any(${OPEN_STAGES}::text[])
      and l.created_at > ${new Date(now.getTime() - 6 * 3_600_000)}
      and not exists (select 1 from crm_lead_assignments a where a.lead_id = l.id)
    order by l.created_at limit 50`;
  let n = 0;
  for (const r of rows) {
    if (await roundRobinAssign(r.id, now).catch((err) => { logger.error({ err, leadId: r.id }, 'sales team: round-robin failed'); return null; })) n++;
  }
  return n;
}

/** History for the lead page, newest first. */
export async function assignmentHistory(leadId: string): Promise<SalesAssignmentEntry[]> {
  const sql = sqlOrThrow();
  const rows = await sql<{ id: string; from_name: string | null; to_name: string | null; by_name: string | null; reason: AssignReason; note: string | null; created_at: Date }[]>`
    select a.id, f.name as from_name, t.name as to_name, b.name as by_name, a.reason, a.note, a.created_at
    from crm_lead_assignments a
    left join users f on f.id = a.from_user_id left join users t on t.id = a.to_user_id left join users b on b.id = a.by_user_id
    where a.lead_id = ${leadId}::uuid order by a.created_at desc, a.id limit 100`;
  return rows.map((r) => ({ id: r.id, fromName: r.from_name, toName: r.to_name, byName: r.by_name, reason: r.reason, note: r.note, createdAt: r.created_at.toISOString() }));
}
