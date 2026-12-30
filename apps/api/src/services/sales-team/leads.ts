/**
 * Leads for the sales dashboard (/api/sales, sales-team.md). Every query goes
 * through scope.ts: a rep sees only their own leads. Cards never carry the
 * full phone number (reveal-phone gives it, logged), nor firm, user, billing
 * or plan value fields.
 */
import type {
  SalesActivity, SalesCallOutcome, SalesMessage, SalesMessagePreview, SalesNewLeadInput, SalesStage, SalesTask, SalesTeamBoardColumn,
  SalesTeamLeadCard, SalesTeamLeadDetail, SalesTeamLeadList, SalesTeamLeadQuery, SalesTemperature, SalesThread,
} from '@lexdraft/types';
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from '../../lib/errors';
import { hasMarketingConsent, templateCategory } from '../../lib/sales/consent';
import { BOARD_STAGES, STAGES, STAGE_KEYS } from '../../lib/sales/stages';
import { auditService } from '../audit.service';
import { normalizePhone } from '../phone-otp.service';
import { addActivity, sqlOrThrow, toCard, type LeadRow, type Sql } from '../sales/leads.repo';
import { readSettings } from '../sales/messaging';
import * as pipeline from '../sales/pipeline.service';
import { publishSales, salesManagerIds } from './alerts';
import { assignable, assignLead, assignmentHistory } from './assignment';
import { listMeetingsForLead } from './meetings';
import {
  assignedFilter, canSeeLead, isManager, type Frag, leadScope, maskPhone, requireManager, taskScope, visibleLead, type Viewer,
} from './scope';

export const OPEN_STAGES = STAGE_KEYS.filter((k) => STAGES[k].kind === 'open');
const BOARD_OPEN = BOARD_STAGES.filter((s) => STAGES[s].kind === 'open');
const PER_COLUMN = 50;

/** A 409 whose extra fields go at the top of the JSON body (routes/sales.routes.ts). */
export class SalesConflict extends ConflictError {
  constructor(message: string, override readonly code: string, readonly extra: Record<string, unknown> = {}) {
    super(message, { code, details: extra });
  }
}

export interface CardRow extends LeadRow {
  assigned_to_name: string | null;
  assigned_at: Date | null;
  accepted_at: Date | null;
  accept_due_at: Date | null;
  nm_id: string | null;
  nm_mode: string | null;
  nm_starts_at: Date | null;
  outcome_missing: boolean;
}

const iso = (d: Date | null | undefined) => (d ? new Date(d).toISOString() : null);

/** Ended (start + length in the past, or checked out of), still SCHEDULED, no form yet. On meetings `m`. Same rule as toMeeting's outcomeMissing. */
export const MEETING_ENDED_NO_OUTCOME = (sql: Sql) =>
  sql`m.status = 'SCHEDULED' and m.outcome is null and (m.starts_at + make_interval(mins => m.duration_min) < now() or m.checkout_at is not null)`;

/** The card select: lead + assignee name + next meeting + "outcome missing". Use with `where`. */
export const cardSelect = (sql: Sql) => sql`
  select l.*, u.came_from, a.name as assigned_to_name,
    nm.id as nm_id, nm.mode as nm_mode, nm.starts_at as nm_starts_at,
    exists (select 1 from crm_meetings m where m.lead_id = l.id and ${MEETING_ENDED_NO_OUTCOME(sql)}) as outcome_missing
  from crm_leads l
  left join users u on u.id = l.user_id
  left join users a on a.id = l.assigned_to_id
  left join lateral (
    select m.id, m.mode, m.starts_at from crm_meetings m
    where m.lead_id = l.id and m.status = 'SCHEDULED' and m.starts_at + make_interval(mins => m.duration_min) >= now()
    order by m.starts_at limit 1
  ) nm on true`;

export function toTeamCard(r: CardRow): SalesTeamLeadCard {
  return {
    ...toCard(r),
    // The lead's expected value comes from the firm's plan / MRR: owner-only.
    value: null,
    phoneMasked: maskPhone(r.phone),
    assignedToName: r.assigned_to_name,
    assignedAt: iso(r.assigned_at),
    acceptedAt: iso(r.accepted_at),
    acceptDueAt: r.accepted_at ? null : iso(r.accept_due_at),
    lastInboundAt: iso(r.last_inbound_at),
    nextMeeting: r.nm_id ? { id: r.nm_id, mode: r.nm_mode as never, startsAt: iso(r.nm_starts_at)! } : null,
    outcomeMissing: !!r.outcome_missing,
  };
}

/** Conditions on `l` for the assignee filter (a user id, 'none', or null = all). */
const assigneeCond = (sql: Sql, assigned: string | null) =>
  assigned === null ? sql`true`
    : assigned === 'none' ? sql`l.assigned_to_id is null`
      : sql`l.assigned_to_id::text = ${assigned}`;

export async function listLeads(v: Viewer, f: SalesTeamLeadQuery): Promise<SalesTeamLeadList> {
  const sql = sqlOrThrow();
  const q = (f.q ?? '').trim();
  const term = `%${q.replace(/[%_\\]/g, (c) => `\\${c}`)}%`;
  const digits = q.replace(/\D/g, '');
  const stage = f.stage ?? 'open';
  const pageSize = Math.min(Math.max(f.pageSize ?? 50, 1), 200);
  const page = Math.max(f.page ?? 1, 1);
  const where = sql`${leadScope(sql, v)} and ${assigneeCond(sql, assignedFilter(v, f.assigned))}
    and (${stage === 'all'} or (${stage === 'open'} and l.stage = any(${OPEN_STAGES}::text[])) or l.stage = ${stage})
    and (${f.temperature ?? null}::text is null or l.temperature = ${f.temperature ?? null})
    and (${q === ''} or l.name ilike ${term} or l.code ilike ${term} or coalesce(l.email, '') ilike ${term} or coalesce(l.city, '') ilike ${term}
      or (${digits.length >= 4} and l.phone like ${`%${digits}%`}))`;
  const [rows, [count]] = await Promise.all([
    sql<CardRow[]>`
      ${cardSelect(sql)} where ${where}
      order by l.next_follow_up_at asc nulls last, l.updated_at desc, l.id
      limit ${pageSize} offset ${(page - 1) * pageSize}`,
    sql<{ n: number }[]>`select count(*)::int as n from crm_leads l where ${where}`,
  ]);
  const total = count?.n ?? 0;
  return { leads: rows.map(toTeamCard), total, page, pageSize };
}

export async function board(v: Viewer, assigned?: string | null): Promise<SalesTeamBoardColumn[]> {
  const sql = sqlOrThrow();
  const where = sql`l.stage = any(${BOARD_OPEN}::text[]) and ${leadScope(sql, v)} and ${assigneeCond(sql, assignedFilter(v, assigned))}`;
  const totals = await sql<{ stage: string; count: number }[]>`select l.stage, count(*)::int as count from crm_leads l where ${where} group by l.stage`;
  const cards = await sql<CardRow[]>`
    select * from (
      select c.*, row_number() over (partition by c.stage order by (c.temperature = 'HOT') desc, (c.temperature = 'WARM') desc, c.updated_at desc, c.id) as rn
      from (${cardSelect(sql)} where ${where}) c
    ) t where rn <= ${PER_COLUMN} order by rn`;
  return BOARD_OPEN.map((stage) => ({
    stage,
    leads: cards.filter((c) => c.stage === stage).map(toTeamCard),
    count: totals.find((t) => t.stage === stage)?.count ?? 0,
  }));
}

/** Cards by id (scoped), in any order. */
export async function cardsWhere(v: Viewer, cond: Frag, limit = 100): Promise<SalesTeamLeadCard[]> {
  const sql = sqlOrThrow();
  const rows = await sql<CardRow[]>`${cardSelect(sql)} where ${leadScope(sql, v)} and ${cond} order by l.updated_at desc limit ${limit}`;
  return rows.map(toTeamCard);
}

async function cardOf(v: Viewer, id: string): Promise<CardRow> {
  const sql = sqlOrThrow();
  const [r] = await sql<CardRow[]>`${cardSelect(sql)} where l.id = ${id}::uuid and ${leadScope(sql, v)}`;
  if (!r) throw new NotFoundError('Lead not found');
  return r;
}

// ---- tasks ------------------------------------------------------------------

interface TaskRow {
  id: string; lead_id: string | null; lead_name: string | null; lead_phone: string | null; assigned_to_id: string | null; title: string; due_at: Date;
  priority: SalesTask['priority']; done: boolean; created_at: Date; kind: SalesTask['kind'] | null; message: string | null; flow_name: string | null; flow_waiting: boolean | null;
}

const taskSelect = (sql: Sql) => sql`
  select t.id, t.lead_id, l.name as lead_name, l.phone as lead_phone, t.assigned_to_id, t.title, t.due_at, t.priority, t.done, t.created_at,
    t.kind, t.message, f.name as flow_name,
    (t.flow_resumed_at is null and r.status = 'ACTIVE' and r.current_node_id = t.flow_node_id) as flow_waiting
  from crm_tasks t left join crm_leads l on l.id = t.lead_id
  left join wa_flow_runs r on r.id = t.flow_run_id left join wa_flows f on f.id = r.flow_id`;

/** Like pipeline.listTasks, but the phone is masked and no firm id goes out. */
export const toTask = (t: TaskRow): SalesTask => ({
  id: t.id, leadId: t.lead_id, leadName: t.lead_name, leadPhone: t.lead_phone ? maskPhone(t.lead_phone) : null, firmId: null,
  assignedToId: t.assigned_to_id, title: t.title, dueAt: t.due_at.toISOString(), priority: t.priority, done: t.done,
  createdAt: t.created_at.toISOString(), kind: t.kind ?? 'TASK', message: t.message, flowName: t.flow_name, flowWaiting: !!t.flow_waiting,
});

export async function tasksWhere(v: Viewer, cond: Frag, limit = 300): Promise<SalesTask[]> {
  const sql = sqlOrThrow();
  const rows = await sql<TaskRow[]>`${taskSelect(sql)} where ${taskScope(sql, v)} and ${cond} order by t.done, t.due_at limit ${limit}`;
  return rows.map(toTask);
}

export async function listTasks(v: Viewer, f: { open?: boolean; assigned?: string | null }): Promise<SalesTask[]> {
  const sql = sqlOrThrow();
  const who = assignedFilter(v, f.assigned);
  const cond = sql`(${!f.open} or not t.done) and (${who}::text is null
    or (${who} = 'none' and t.assigned_to_id is null) or t.assigned_to_id::text = ${who}
    or (${!isManager(v)} and t.assigned_to_id is null))`;
  return tasksWhere(v, cond);
}

async function visibleTask(v: Viewer, id: string): Promise<SalesTask> {
  const sql = sqlOrThrow();
  const [t] = await tasksWhere(v, sql`t.id = ${id}::uuid`, 1);
  if (!t) throw new NotFoundError('Task not found');
  return t;
}

export async function createTask(v: Viewer, input: { leadId: string; title: string; dueAt: string; priority?: SalesTask['priority']; assignedToId?: string | null }): Promise<SalesTask> {
  const sql = sqlOrThrow();
  const lead = await visibleLead(v, input.leadId);
  let to = lead.assigned_to_id ?? v.id;
  if (input.assignedToId !== undefined && input.assignedToId !== null && input.assignedToId !== to) {
    if (!isManager(v) && input.assignedToId !== v.id) throw new ForbiddenError('Only a manager can give a task to someone else.', { code: 'manager_only' });
    if (!(await assignable(input.assignedToId))) throw new BadRequestError('Choose an active member of the sales team.');
    to = input.assignedToId;
  }
  if (!isManager(v)) to = v.id;
  const [row] = await sql<{ id: string }[]>`
    insert into crm_tasks (lead_id, assigned_to_id, title, due_at, priority)
    values (${lead.id}::uuid, ${to}::uuid, ${input.title.trim().slice(0, 200)}, ${new Date(input.dueAt)}, ${input.priority ?? 'NORMAL'})
    returning id`;
  return visibleTask(v, row!.id);
}

export async function setTaskDone(v: Viewer, id: string, done: boolean): Promise<SalesTask> {
  await visibleTask(v, id);
  await pipeline.setTaskDone(id, done, v.id);
  return visibleTask(v, id);
}

// ---- detail -------------------------------------------------------------------

async function facts(lead: LeadRow): Promise<SalesTeamLeadDetail['facts']> {
  if (!lead.user_id) return null;
  const sql = sqlOrThrow();
  const [f] = await sql<{ drafts: number; cases: number }[]>`
    select
      (select count(*)::int from drafts d where ${lead.firm_id}::uuid is not null and d.firm_id = ${lead.firm_id}::uuid and d.deleted_at is null) as drafts,
      (select count(*)::int from cases c where ${lead.firm_id}::uuid is not null and c.firm_id = ${lead.firm_id}::uuid and c.deleted_at is null) as cases`;
  return { drafts: f?.drafts ?? 0, cases: f?.cases ?? 0, signedUp: true, paid: !!lead.won_at };
}

export async function leadDetail(v: Viewer, id: string): Promise<SalesTeamLeadDetail> {
  const sql = sqlOrThrow();
  const card = await cardOf(v, id);
  const [activities, meetings, tasks, assignments, f] = await Promise.all([
    sql<{ id: string; type: SalesActivity['type']; title: string; body: string | null; user_name: string | null; created_at: Date }[]>`
      select a.id, a.type, a.title, a.body, u.name as user_name, a.created_at
      from crm_activities a left join users u on u.id = a.user_id
      where a.lead_id = ${id}::uuid order by a.created_at desc, a.id limit 200`,
    listMeetingsForLead(id, v),
    tasksWhere({ id: v.id, role: 'owner' }, sql`t.lead_id = ${id}::uuid`, 100),
    assignmentHistory(id),
    facts(card),
  ]);
  return {
    ...toTeamCard(card),
    email: card.email,
    language: (card as { language?: string | null }).language ?? null,
    messageOptIn: card.message_opt_in,
    tipsConsent: hasMarketingConsent(card),
    note: card.note,
    lostReason: card.lost_reason,
    createdAt: card.created_at.toISOString(),
    activities: activities.map((a) => ({ id: a.id, type: a.type, title: a.title, body: a.body, userName: a.user_name, createdAt: a.created_at.toISOString() })),
    meetings,
    tasks,
    assignments,
    facts: f,
  };
}

// ---- changes ------------------------------------------------------------------

const ORIGIN_LABEL: Record<NonNullable<SalesNewLeadInput['origin']>, string> = {
  event: 'Met at an event', walk_in: 'Walked in', referral: 'Referred by someone', other: 'Other',
};

/** Names for the activity line (the web has the same list). */
const LANGUAGE_NAMES: Record<string, string> = {
  en: 'English', ta: 'Tamil', hi: 'Hindi', te: 'Telugu', kn: 'Kannada', ml: 'Malayalam', mr: 'Marathi', bn: 'Bengali', gu: 'Gujarati',
};

export async function createLead(v: Viewer, input: SalesNewLeadInput): Promise<SalesTeamLeadDetail> {
  const sql = sqlOrThrow();
  const phone = normalizePhone(input.phone);
  const [dup] = await sql<{ id: string }[]>`select id from crm_leads where phone = ${phone}`;
  if (dup) {
    // Tell a rep where it is only if it is theirs: no peeking at other leads by number.
    const extra = (await canSeeLead(v, dup.id)) ? { leadId: dup.id } : {};
    throw new SalesConflict('A lead with this WhatsApp number already exists.', 'lead_exists', extra);
  }
  if (input.assignedToId && !isManager(v) && input.assignedToId !== v.id) {
    throw new ForbiddenError('Only a manager can give a lead to someone else.', { code: 'manager_only' });
  }
  let lead;
  try {
    lead = await pipeline.createLead({
      name: input.name, phone, email: input.email ?? null, city: input.city ?? null, source: input.source, note: input.note ?? null,
    } as never, v.id);
  } catch (err) {
    if (err instanceof ConflictError) throw new SalesConflict('A lead with this WhatsApp number already exists.', 'lead_exists');
    throw err;
  }
  // Phase 2: the lead's language, for round-robin and the Tamil templates.
  if (input.language) await sql`update crm_leads set language = ${input.language} where id = ${lead.id}::uuid`;
  if (input.origin) await addActivity(lead.id, { type: 'SYSTEM', userId: v.id, title: `Where they came from: ${ORIGIN_LABEL[input.origin]}` });
  // A rep's own lead is theirs at once (accepted); a manager may give it to someone, or leave it unassigned.
  const to = isManager(v) ? input.assignedToId ?? null : v.id;
  if (to) await assignLead({ leadId: lead.id, toId: to, byId: v.id, reason: 'manual' });
  await auditService.write({ actorUserId: v.id, actorEmail: v.email ?? '', action: 'sales.lead.create', targetType: 'lead', targetId: lead.id, payload: { via: 'sales' } });
  return leadDetail(v, lead.id);
}

export async function patchLead(v: Viewer, id: string, patch: {
  nextFollowUpAt?: string | null; note?: string | null; temperature?: SalesTemperature; language?: string | null;
}): Promise<SalesTeamLeadDetail> {
  const before = await visibleLead(v, id);
  const { language, ...rest } = patch;
  if (Object.prototype.hasOwnProperty.call(patch, 'language')) {
    const next = language ?? null;
    const old = (before as LeadRow & { language?: string | null }).language ?? null;
    if (old !== next) {
      const sql = sqlOrThrow();
      await sql`update crm_leads set language = ${next} where id = ${id}::uuid`;
      await addActivity(id, { type: 'SYSTEM', userId: v.id, title: next ? `Language set to ${LANGUAGE_NAMES[next] ?? next}` : 'Language cleared' });
    }
  }
  if (Object.keys(rest).length) await pipeline.updateLead(id, rest, v.id);
  await touched(id);
  return leadDetail(v, id);
}

/** Stages a deal can't reach while a meeting still waits for its after-meeting form. */
const NEEDS_OUTCOME: ReadonlySet<SalesStage> = new Set(['DEMO_DONE', 'PLAN_CHOSEN', 'WON', 'LOST', 'DISQUALIFIED']);

export async function moveStage(v: Viewer, id: string, stage: SalesStage, lostReason?: string | null): Promise<SalesTeamLeadDetail> {
  const sql = sqlOrThrow();
  await visibleLead(v, id);
  if (stage === 'LOST' && !lostReason?.trim()) throw new BadRequestError('Please record why the lead was lost', { code: 'lost_reason_required' });
  if (NEEDS_OUTCOME.has(stage)) {
    const [m] = await sql<{ id: string }[]>`
      select m.id from crm_meetings m where m.lead_id = ${id}::uuid and ${MEETING_ENDED_NO_OUTCOME(sql)} order by m.starts_at limit 1`;
    if (m) throw new SalesConflict('Fill in the after-meeting form first.', 'outcome_required', { meetingId: m.id });
  }
  await pipeline.moveStage({ leadId: id, to: stage, actorId: v.id, lostReason });
  await touched(id);
  return leadDetail(v, id);
}

export async function revealPhone(v: Viewer, id: string): Promise<{ phone: string }> {
  const lead = await visibleLead(v, id);
  await addActivity(id, { type: 'SYSTEM', userId: v.id, title: 'Phone number viewed' });
  await auditService.write({ actorUserId: v.id, actorEmail: v.email ?? '', action: 'sales.phone.reveal', targetType: 'lead', targetId: id });
  return { phone: lead.phone };
}

export async function logContact(v: Viewer, id: string, input: { outcome: SalesCallOutcome; note?: string | null; callBackAt?: string | null }): Promise<SalesTeamLeadDetail> {
  const sql = sqlOrThrow();
  const lead = await visibleLead(v, id);
  const callBack = input.outcome === 'call_back' && input.callBackAt ? new Date(input.callBackAt) : null;
  await pipeline.logContact(id, input.note ?? '', v.id, { outcome: input.outcome, ...(callBack ? { nextFollowUpAt: callBack.toISOString() } : {}) });
  // Review round 5: a logged call is audited, as on the admin lead page.
  await auditService.write({ actorUserId: v.id, actorEmail: v.email ?? '', action: 'sales.contact.log', targetType: 'lead', targetId: id,
    payload: { outcome: input.outcome, name: lead.name, via: 'sales' } });
  if (callBack) {
    // The reminder comes 15 minutes before the time they asked for.
    await sql`
      insert into crm_tasks (lead_id, assigned_to_id, title, due_at, priority)
      values (${id}::uuid, ${lead.assigned_to_id ?? v.id}::uuid, ${`Call back ${lead.name}`.slice(0, 200)}, ${new Date(callBack.getTime() - 15 * 60_000)}, 'HIGH')`;
  }
  await touched(id);
  return leadDetail(v, id);
}

export async function addNote(v: Viewer, id: string, body: string): Promise<SalesTeamLeadDetail> {
  await visibleLead(v, id);
  await pipeline.addNote(id, body, v.id);
  return leadDetail(v, id);
}

// ---- WhatsApp -------------------------------------------------------------------

const WINDOW_MS = 24 * 3_600_000;

interface MessageRow { id: string; direction: 'OUT' | 'IN'; body: string; template_key: string | null; status: SalesMessage['status']; error: string | null; automated: boolean; created_at: Date }
const toMessage = (m: MessageRow): SalesMessage => ({
  id: m.id, direction: m.direction, body: m.body, templateKey: m.template_key, status: m.status, error: m.error, automated: m.automated, createdAt: m.created_at.toISOString(),
});

export async function thread(v: Viewer, id: string): Promise<SalesThread> {
  const sql = sqlOrThrow();
  const lead = await visibleLead(v, id);
  const rows = await sql<MessageRow[]>`
    select * from (
      select id, direction, body, template_key, status, error, automated, created_at
      from crm_messages where lead_id = ${id}::uuid order by created_at desc, id desc limit 500
    ) x order by created_at, id`;
  const until = lead.last_inbound_at ? new Date(lead.last_inbound_at.getTime() + WINDOW_MS) : null;
  return {
    messages: rows.map(toMessage),
    windowOpenUntil: until && until.getTime() > Date.now() ? until.toISOString() : null,
    sendMode: (await readSettings()).sendMode,
  };
}

export async function sendMessage(v: Viewer, id: string, input: { templateKey?: string | null; text?: string | null }): Promise<SalesMessage> {
  const sql = sqlOrThrow();
  const lead = await visibleLead(v, id);
  // The 24-hour rule, consent, opt-out and send mode are all checked in there.
  const out = await pipeline.sendManual(id, input, v.id);
  const [m] = await sql<MessageRow[]>`
    select id, direction, body, template_key, status, error, automated, created_at from crm_messages where id = ${out.messageId}::uuid`;
  const ids = [lead.assigned_to_id, v.id].filter((x): x is string => !!x);
  await publishSales(ids, { type: 'message.created', leadId: id, messageId: out.messageId }).catch(() => undefined);
  return toMessage(m!);
}

export async function previewMessage(v: Viewer, id: string, input: { templateKey?: string | null; text?: string | null }): Promise<SalesMessagePreview> {
  await visibleLead(v, id);
  return pipeline.previewMessage(id, input);
}

export async function sentByHand(v: Viewer, id: string, text: string): Promise<void> {
  await visibleLead(v, id);
  await pipeline.markSentByHand(id, { body: text }, v.id);
}

/** Active templates, read-only (editing stays in /admin/sales). */
export async function templates(): Promise<Array<{ key: string; name: string; body: string; approved: boolean; marketing: boolean }>> {
  const sql = sqlOrThrow();
  const rows = await sql<{ key: string; name: string; body: string; category: string | null; wasi_status: string | null }[]>`
    select key, name, body, category, wasi_status from crm_message_templates where active order by name`;
  return rows.map((t) => ({ key: t.key, name: t.name, body: t.body, approved: t.wasi_status === 'approved', marketing: templateCategory(t) === 'MARKETING' }));
}

/** Managers' screens refresh when a lead changes. */
async function touched(leadId: string): Promise<void> {
  const sql = sqlOrThrow();
  const [l] = await sql<{ assigned_to_id: string | null }[]>`select assigned_to_id from crm_leads where id = ${leadId}::uuid`;
  const ids = [l?.assigned_to_id ?? null, ...(await salesManagerIds())].filter((x): x is string => !!x);
  await publishSales([...new Set(ids)], { type: 'lead.updated', leadId }).catch(() => undefined);
}

export { requireManager };
