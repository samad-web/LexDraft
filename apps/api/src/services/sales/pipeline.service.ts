/**
 * Sales pipeline (build-docs/features/sales-pipeline.md): every lead has one
 * stage. moveStage is the only code that writes crm_leads.stage: any other
 * write would skip the history and the automations.
 */
import type {
  SalesActivity, SalesBoardColumn, SalesLead, SalesLeadDetail, SalesLeadInput, SalesLeadPatch, SalesMessage, SalesStage,
  SalesTask, SalesTemperature, FlowRunSummary,
} from '@lexdraft/types';
import { db } from '../../db/client';
import { logger } from '../../logger';
import { BadRequestError, ConflictError, NotFoundError } from '../../lib/errors';
import { BOARD_STAGES, PLAN_VALUE, STAGES, isForward, stageLabel } from '../../lib/sales/stages';
import { formatDate, formatTime } from '../../lib/sales/rules';
import { sourceSnapshot } from '../../lib/sales/lead-source';
import { normalizePhone } from '../phone-otp.service';
import { addActivity, findLead, sqlOrThrow, toCard, toLead, type LeadRow } from './leads.repo';
import { fireTrigger } from './engine';
import { askConsent, grantWhatsappConsent, sendToLead, stopMarketing } from './messaging';
import { stopRunsForLead } from './flows.engine';

const PER_COLUMN = 50;
const CLOSED_DAYS = 30;

export interface MoveStage {
  leadId: string;
  to: SalesStage;
  actorId?: string | null;
  lostReason?: string | null;
  dealValue?: number | null;
  /** For moves made by the system (demo booked, plan chosen): never move a lead backwards. */
  forwardOnly?: boolean;
  /** Automation hops that led here (flows can move a stage). */
  depth?: number;
}

/** The only function allowed to write crm_leads.stage. The caller checks who may do it. */
export async function moveStage(m: MoveStage): Promise<SalesLead> {
  const sql = sqlOrThrow();
  const lead = await findLead(m.leadId);
  if (!lead) throw new NotFoundError('Lead not found');
  if (lead.stage === m.to || (m.forwardOnly && !isForward(lead.stage, m.to))) return toLead(lead);
  const lostReason = m.lostReason?.trim() || null;
  if (m.to === 'LOST' && !lostReason) throw new BadRequestError('Please record why the lead was lost');

  const activityId = await sql.begin(async (tx) => {
    // Matching the old stage means two people moving the same card can't silently overwrite each other.
    const moved = await tx`
      update crm_leads set
        stage = ${m.to},
        lost_reason = ${m.to === 'LOST' ? lostReason : null},
        won_at = ${m.to === 'WON' ? new Date() : null},
        deal_value = case when ${m.to === 'WON'} then coalesce(${m.dealValue ?? null}::numeric, deal_value, value) else deal_value end
      where id = ${lead.id}::uuid and stage = ${lead.stage}
      returning id`;
    if (!moved.length) throw new ConflictError('Someone else just moved this lead. Refresh and try again.');
    return addActivity(lead.id, {
      type: 'STAGE_CHANGE', userId: m.actorId ?? null,
      title: `Stage ${stageLabel(lead.stage)} → ${STAGES[m.to].label}`, body: lostReason,
    }, tx as never);
  });

  // Flows that end at this stage stop before anything new starts.
  await stopRunsForLead(lead.id, { stage: m.to, reason: `Lead moved to ${STAGES[m.to].label}` }).catch((err) =>
    logger.error({ err, leadId: lead.id }, 'sales: stopping flows failed'));
  // The timeline row's id identifies this one move, so the same lead can re-enter a stage and fire again.
  await fireTrigger('STAGE_CHANGED', { leadId: lead.id, refKey: `stage:${activityId}`, extra: { previousStage: lead.stage }, depth: m.depth ?? 0 });
  return toLead((await findLead(lead.id))!);
}

/** Temperature is set by a person or a flow; a change fires TEMPERATURE_CHANGED. */
export async function setTemperature(leadId: string, temperature: SalesTemperature, actorId: string | null, depth = 0): Promise<void> {
  const sql = sqlOrThrow();
  const [row] = await sql<{ old: string }[]>`
    update crm_leads l set temperature = ${temperature}
    from (select id, temperature as old from crm_leads where id = ${leadId}::uuid for update) o
    where l.id = o.id and o.old <> ${temperature}
    returning o.old`;
  if (!row) return;
  const activityId = await addActivity(leadId, { type: 'SYSTEM', userId: actorId, title: `Temperature ${row.old} → ${temperature}` });
  await fireTrigger('TEMPERATURE_CHANGED', { leadId, refKey: `temp:${activityId}`, depth });
}

export async function getBoard(filter: { assignedToId?: string | null } = {}): Promise<SalesBoardColumn[]> {
  const sql = sqlOrThrow();
  const since = new Date(Date.now() - CLOSED_DAYS * 86_400_000);
  const mine = filter.assignedToId ?? null;
  const open = BOARD_STAGES.filter((s) => STAGES[s].kind === 'open');
  // Open columns show every lead; Paid and Lost only the last 30 days.
  const where = sql`stage = any(${BOARD_STAGES}::text[]) and (stage = any(${open}::text[]) or updated_at >= ${since})
    and (${mine}::uuid is null or assigned_to_id = ${mine}::uuid)`;
  const totals = await sql<{ stage: string; count: number; value: string | null }[]>`
    select stage, count(*)::int as count, sum(value) as value from crm_leads where ${where} group by stage`;
  const cards = await sql<LeadRow[]>`
    select * from (
      select *, row_number() over (partition by stage order by (temperature = 'HOT') desc, (temperature = 'WARM') desc, updated_at desc, id) as rn
      from crm_leads where ${where}
    ) t where rn <= ${PER_COLUMN} order by rn`;
  return BOARD_STAGES.map((stage) => {
    const t = totals.find((x) => x.stage === stage);
    return { stage, leads: cards.filter((c) => c.stage === stage).map(toCard), count: t?.count ?? 0, value: Number(t?.value ?? 0) };
  });
}

export async function searchLeads(q: string, limit = 50): Promise<SalesLead[]> {
  const sql = sqlOrThrow();
  const term = `%${q.trim().replace(/[%_\\]/g, (c) => `\\${c}`)}%`;
  const digits = q.replace(/\D/g, '');
  const rows = await sql<LeadRow[]>`
    select * from crm_leads
    where ${q.trim() === ''} or name ilike ${term} or code ilike ${term} or coalesce(email, '') ilike ${term} or coalesce(city, '') ilike ${term}
       or (${digits.length >= 4} and phone like ${`%${digits}%`})
    order by updated_at desc limit ${Math.min(Math.max(limit, 1), 200)}`;
  return rows.map(toLead);
}

export async function createLead(input: SalesLeadInput, actorId: string | null): Promise<SalesLead> {
  const sql = sqlOrThrow();
  const phone = normalizePhone(input.phone);
  const [row] = await sql<LeadRow[]>`
    insert into crm_leads (name, phone, email, city, source, account_type, temperature, value, assigned_to_id, note, last_contact_at)
    values (${input.name.trim()}, ${phone}, ${input.email?.trim() || null}, ${input.city?.trim() || null}, ${input.source ?? 'MANUAL'},
            ${input.accountType ?? null}, ${input.temperature ?? 'COLD'}, ${input.value ?? null}, ${input.assignedToId ?? null},
            ${input.note?.trim() || null}, null)
    on conflict (phone) do nothing returning *`;
  if (!row) throw new ConflictError('A lead with this WhatsApp number already exists.');
  await addActivity(row.id, { type: 'SYSTEM', userId: actorId, title: 'Lead added by hand' });
  await fireTrigger('LEAD_CREATED', { leadId: row.id, refKey: `created:${row.id}` });
  return toLead((await findLead(row.id))!);
}

export async function updateLead(id: string, patch: SalesLeadPatch, actorId: string | null): Promise<SalesLead> {
  const sql = sqlOrThrow();
  const lead = await findLead(id);
  if (!lead) throw new NotFoundError('Lead not found');
  const has = (k: keyof SalesLeadPatch) => Object.prototype.hasOwnProperty.call(patch, k);
  await sql`
    update crm_leads set
      name = ${has('name') ? patch.name!.trim() : lead.name},
      email = ${has('email') ? patch.email?.trim() || null : lead.email},
      city = ${has('city') ? patch.city?.trim() || null : lead.city},
      source = ${has('source') ? patch.source! : lead.source},
      account_type = ${has('accountType') ? patch.accountType ?? null : lead.account_type},
      value = ${has('value') ? patch.value ?? null : lead.value},
      assigned_to_id = ${has('assignedToId') ? patch.assignedToId ?? null : lead.assigned_to_id},
      note = ${has('note') ? patch.note?.trim() || null : lead.note},
      next_follow_up_at = ${has('nextFollowUpAt') ? (patch.nextFollowUpAt ? new Date(patch.nextFollowUpAt) : null) : lead.next_follow_up_at},
      message_opt_in = ${has('messageOptIn') ? !!patch.messageOptIn : lead.message_opt_in}
    where id = ${id}::uuid`;
  if (has('messageOptIn') && patch.messageOptIn !== lead.message_opt_in) {
    await addActivity(id, { type: 'SYSTEM', userId: actorId, title: patch.messageOptIn ? 'WhatsApp messages switched back on' : 'WhatsApp messages switched off' });
    if (!patch.messageOptIn) await stopRunsForLead(id, { reason: 'Opted out of WhatsApp messages' });
  }
  if (has('temperature') && patch.temperature) await setTemperature(id, patch.temperature, actorId);
  return toLead((await findLead(id))!);
}

export async function deleteLead(id: string): Promise<void> {
  const sql = sqlOrThrow();
  const rows = await sql`delete from crm_leads where id = ${id}::uuid returning id`;
  if (!rows.length) throw new NotFoundError('Lead not found');
}

export async function leadDetail(id: string): Promise<SalesLeadDetail> {
  const sql = sqlOrThrow();
  const lead = await findLead(id);
  if (!lead) throw new NotFoundError('Lead not found');
  const [activities, messages, tasks, runs] = await Promise.all([
    sql<{ id: string; type: SalesActivity['type']; title: string; body: string | null; user_name: string | null; created_at: Date }[]>`
      select a.id, a.type, a.title, a.body, u.name as user_name, a.created_at
      from crm_activities a left join users u on u.id = a.user_id
      where a.lead_id = ${id}::uuid order by a.created_at desc limit 200`,
    sql<{ id: string; direction: 'OUT' | 'IN'; body: string; template_key: string | null; status: SalesMessage['status']; error: string | null; automated: boolean; created_at: Date }[]>`
      select id, direction, body, template_key, status, error, automated, created_at
      from crm_messages where lead_id = ${id}::uuid order by created_at desc limit 200`,
    listTasks({ leadId: id, includeDone: true }),
    listRuns({ leadId: id }),
  ]);
  return {
    lead: toLead(lead),
    activities: activities.map((a) => ({ id: a.id, type: a.type, title: a.title, body: a.body, userName: a.user_name, createdAt: a.created_at.toISOString() })),
    messages: messages.map((m) => ({ id: m.id, direction: m.direction, body: m.body, templateKey: m.template_key, status: m.status, error: m.error, automated: m.automated, createdAt: m.created_at.toISOString() })),
    tasks,
    runs,
  };
}

/**
 * A person spoke to the customer (call, meeting). Sets last contact, and a
 * first successful call moves a new lead to Contacted.
 */
export async function logContact(id: string, note: string, actorId: string | null): Promise<SalesLead> {
  const sql = sqlOrThrow();
  const lead = await findLead(id);
  if (!lead) throw new NotFoundError('Lead not found');
  await sql`update crm_leads set last_contact_at = now() where id = ${id}::uuid`;
  await addActivity(id, { type: 'CALL', userId: actorId, title: 'Spoke to the customer', body: note.trim() || null });
  return moveStage({ leadId: id, to: 'CONTACTED', actorId, forwardOnly: true });
}

export async function addNote(id: string, note: string, actorId: string | null): Promise<void> {
  if (!(await findLead(id))) throw new NotFoundError('Lead not found');
  await addActivity(id, { type: 'NOTE', userId: actorId, title: 'Note', body: note.trim().slice(0, 2000) });
}

/** A person sends a WhatsApp message from the lead page. Counts as contact. */
export async function sendManual(id: string, input: { templateKey?: string | null; text?: string | null }, actorId: string): Promise<{ status: string }> {
  const sql = sqlOrThrow();
  const lead = await findLead(id);
  if (!lead) throw new NotFoundError('Lead not found');
  if (!lead.message_opt_in) throw new BadRequestError('This customer opted out of WhatsApp messages.');
  try {
    const r = await sendToLead(lead, { templateKey: input.templateKey ?? null, text: input.text ?? null, automated: false, sentBy: actorId });
    await sql`update crm_leads set last_contact_at = now() where id = ${id}::uuid`;
    await addActivity(id, { type: 'MESSAGE', userId: actorId, title: r.status === 'SIMULATED' ? 'WhatsApp message stored (simulated)' : 'WhatsApp message sent' });
    // A person answered a lead with no consent yet: ask once whether DifAi may send tips (inside the 24-hour window only).
    await askConsent(id, { sentBy: actorId }).catch((err) => logger.warn({ err, leadId: id }, 'sales: consent question not sent'));
    return { status: r.status };
  } catch (err) {
    throw new BadRequestError(`Not sent: ${err instanceof Error ? err.message : String(err)}`);
  }
}

// ---- tasks, notifications, runs -------------------------------------------

export async function listTasks(f: { leadId?: string; assignedToId?: string | null; includeDone?: boolean }): Promise<SalesTask[]> {
  const sql = sqlOrThrow();
  const rows = await sql<{ id: string; lead_id: string | null; lead_name: string | null; assigned_to_id: string | null; title: string; due_at: Date; priority: SalesTask['priority']; done: boolean; created_at: Date }[]>`
    select t.id, t.lead_id, l.name as lead_name, t.assigned_to_id, t.title, t.due_at, t.priority, t.done, t.created_at
    from crm_tasks t left join crm_leads l on l.id = t.lead_id
    where (${f.leadId ?? null}::uuid is null or t.lead_id = ${f.leadId ?? null}::uuid)
      and (${f.assignedToId ?? null}::uuid is null or t.assigned_to_id = ${f.assignedToId ?? null}::uuid)
      and (${!!f.includeDone} or not t.done)
    order by t.done, t.due_at limit 300`;
  return rows.map((t) => ({ id: t.id, leadId: t.lead_id, leadName: t.lead_name, assignedToId: t.assigned_to_id, title: t.title, dueAt: t.due_at.toISOString(), priority: t.priority, done: t.done, createdAt: t.created_at.toISOString() }));
}

export async function setTaskDone(id: string, done: boolean): Promise<void> {
  const sql = sqlOrThrow();
  const rows = await sql`update crm_tasks set done = ${done}, done_at = ${done ? new Date() : null} where id = ${id}::uuid returning id`;
  if (!rows.length) throw new NotFoundError('Task not found');
}

export async function listRuns(f: { leadId?: string; flowId?: string; limit?: number }): Promise<FlowRunSummary[]> {
  const sql = sqlOrThrow();
  const rows = await sql<{ id: string; flow_id: string; flow_name: string; lead_id: string; lead_name: string; status: FlowRunSummary['status']; current_node_id: string | null; next_run_at: Date | null; stop_reason: string | null; started_at: Date; ended_at: Date | null }[]>`
    select r.id, r.flow_id, f.name as flow_name, r.lead_id, l.name as lead_name, r.status, r.current_node_id, r.next_run_at, r.stop_reason, r.started_at, r.ended_at
    from wa_flow_runs r join wa_flows f on f.id = r.flow_id join crm_leads l on l.id = r.lead_id
    where (${f.leadId ?? null}::uuid is null or r.lead_id = ${f.leadId ?? null}::uuid)
      and (${f.flowId ?? null}::uuid is null or r.flow_id = ${f.flowId ?? null}::uuid)
    order by r.started_at desc limit ${f.limit ?? 100}`;
  return rows.map((r) => ({
    id: r.id, flowId: r.flow_id, flowName: r.flow_name, leadId: r.lead_id, leadName: r.lead_name, status: r.status,
    currentNodeId: r.current_node_id, nextRunAt: r.next_run_at?.toISOString() ?? null, stopReason: r.stop_reason,
    startedAt: r.started_at.toISOString(), endedAt: r.ended_at?.toISOString() ?? null,
  }));
}

// ---- where leads come from --------------------------------------------------

interface OwnerRow {
  user_id: string; firm_id: string; name: string; email: string; phone: string | null; city: string | null;
  account_type: string | null; selected_plan: string | null; paid: boolean; mrr_inr: number | null; created_at: Date; is_owner: boolean; excluded: boolean;
  came_from: unknown;
}

function accountTypeOf(o: Pick<OwnerRow, 'account_type' | 'selected_plan'>): LeadRow['account_type'] {
  if (o.account_type === 'student') return 'student';
  if (o.selected_plan === 'chambers') return 'chambers';
  if (o.selected_plan === 'law_firm' || o.selected_plan === 'enterprise') return 'firm';
  if (o.selected_plan === 'advocate' || o.account_type === 'advocate') return 'advocate';
  if (o.account_type === 'firm') return 'firm';
  return null;
}

/**
 * Keeps an account owner's lead in step with their account: creates it at
 * sign-up (LEAD_CREATED), and moves it to Plan chosen / Paid. Idempotent:
 * called right after sign-up, plan choice and payment, and by the job as a backstop.
 */
export async function syncAccountOwner(userId: string): Promise<void> {
  const sql = db();
  if (!sql) return;
  const [o] = await sql<OwnerRow[]>`
    select u.id as user_id, u.firm_id, u.name, u.email, u.phone, u.city, u.account_type, f.selected_plan, f.mrr_inr, u.created_at, u.came_from,
      (f.plan_status = 'active' and not coalesce(f.free_plan, false) and coalesce(f.mrr_inr, 0) > 0) as paid,
      not exists (select 1 from users x where x.firm_id = u.firm_id and x.created_at < u.created_at) as is_owner,
      (u.is_superadmin or coalesce(f.is_demo, false)) as excluded
    from users u join firms f on f.id = u.firm_id where u.id = ${userId}::uuid`;
  if (!o || !o.is_owner || o.excluded || !o.phone || !/^\+[1-9]\d{7,14}$/.test(o.phone)) return;

  const accountType = accountTypeOf(o);
  const value = o.mrr_inr || PLAN_VALUE[o.selected_plan ?? ''] || null;
  // A number that was a demo or WhatsApp lead before signing up keeps its lead.
  const [before] = await sql<{ user_id: string | null }[]>`select user_id from crm_leads where phone = ${o.phone}`;
  const [lead] = await sql<(LeadRow & { inserted: boolean })[]>`
    insert into crm_leads (name, phone, email, city, source, account_type, user_id, firm_id, value)
    values (${o.name}, ${o.phone}, ${o.email}, ${o.city}, 'SIGNUP', ${accountType}, ${o.user_id}::uuid, ${o.firm_id}::uuid, ${value})
    on conflict (phone) do update set
      user_id = excluded.user_id, firm_id = excluded.firm_id,
      email = coalesce(crm_leads.email, excluded.email), city = coalesce(crm_leads.city, excluded.city),
      account_type = coalesce(excluded.account_type, crm_leads.account_type),
      value = coalesce(excluded.value, crm_leads.value)
    returning *, (xmax = 0) as inserted`;
  if (!lead) return;
  const linkedNow = lead.inserted || (!!before && before.user_id !== o.user_id);
  if (linkedNow) {
    // Fixed at sign-up: where they came from, and the WhatsApp choice they made (if any).
    const snap = sourceSnapshot(o.came_from);
    await sql`update crm_leads set channel = coalesce(channel, ${snap.channel}), topic = coalesce(topic, ${snap.topic}) where id = ${lead.id}::uuid`;
    await copyConsentFromLog(lead.id, o.user_id);
  }
  if (lead.inserted) {
    await addActivity(lead.id, { type: 'SYSTEM', title: 'Signed up on difai.in' });
    await fireTrigger('LEAD_CREATED', { leadId: lead.id, refKey: `created:${lead.id}` });
  } else if (before && before.user_id !== o.user_id) {
    await addActivity(lead.id, { type: 'SYSTEM', title: 'Signed up on difai.in' });
  }
  // Nurture v2: the sign-up flows start here (they wait 30 minutes for onboarding themselves).
  if (linkedNow) await fireTrigger('SIGNED_UP', { leadId: lead.id, refKey: `signup:${o.user_id}` });
  if (o.paid) await moveStage({ leadId: lead.id, to: 'WON', dealValue: o.mrr_inr, forwardOnly: true });
  else if (o.selected_plan && o.selected_plan !== 'free') await moveStage({ leadId: lead.id, to: 'PLAN_CHOSEN', forwardOnly: true });
}

/**
 * The user's latest 'whatsapp_updates' choice in consent_log, copied to their
 * lead: granted -> consent (source 'signup'), withdrawn -> no more marketing.
 * Nothing recorded = nothing changes.
 */
export async function copyConsentFromLog(leadId: string, userId: string): Promise<void> {
  const sql = db();
  if (!sql) return;
  const [c] = await sql<{ granted: boolean; user_agent: string | null }[]>`
    select granted, user_agent from consent_log where user_id = ${userId}::uuid and consent_type = 'whatsapp_updates'
    order by created_at desc limit 1`;
  if (!c) return;
  const lead = await findLead(leadId);
  if (!lead) return;
  if (c.granted && !lead.whatsapp_consent_at) {
    await grantWhatsappConsent(lead, 'signup', { wasi: { method: 'website_form', note: 'DifAi sign-up' } });
  } else if (!c.granted && !lead.marketing_opt_out_at) {
    await stopMarketing(lead, 'withdrawn in the app');
  }
}

/**
 * The account owner changed their WhatsApp choice in the app (dpdp.service,
 * POST /me/dpdp/consent). Copies it to their lead. Withdrawal is DifAi-only:
 * Wasi's opted_out would also block their demo and payment messages.
 */
export async function syncWhatsappConsent(userId: string, granted: boolean, source = 'settings'): Promise<void> {
  const sql = db();
  if (!sql) return;
  const leadOf = async () => {
    const [row] = await sql<{ id: string }[]>`select id from crm_leads where user_id = ${userId}::uuid`;
    return row ? findLead(row.id) : null;
  };
  let lead = await leadOf();
  // At sign-up the lead may not exist yet: create it (it reads consent_log itself).
  if (!lead) { await syncAccountOwner(userId); lead = await leadOf(); }
  if (!lead) return;
  if (granted && !(lead.whatsapp_consent_at && !lead.marketing_opt_out_at)) {
    await grantWhatsappConsent(lead, source, { wasi: { method: 'website_form', note: source === 'signup' ? 'DifAi sign-up' : 'DifAi settings' } });
  } else if (!granted && !lead.marketing_opt_out_at) {
    await stopMarketing(lead, `withdrawn in ${source}`);
  }
}

/** A demo call booked on difai.in: the lead (new or not) moves to Demo booked. */
export async function syncDemoBooking(demoRequestId: string): Promise<void> {
  const sql = db();
  if (!sql) return;
  const [d] = await sql<{ id: string; name: string; email: string; phone: string | null; city: string | null; scheduled_at: Date | null; status: string }[]>`
    select id, name, email, phone, city, scheduled_at, status from demo_requests where id = ${demoRequestId}::uuid`;
  if (!d?.phone || !/^\+[1-9]\d{7,14}$/.test(d.phone)) return;
  const [lead] = await sql<(LeadRow & { inserted: boolean })[]>`
    insert into crm_leads (name, phone, email, city, source, demo_request_id)
    values (${d.name}, ${d.phone}, ${d.email}, ${d.city}, 'DEMO', ${d.id}::uuid)
    on conflict (phone) do update set demo_request_id = excluded.demo_request_id,
      email = coalesce(crm_leads.email, excluded.email), city = coalesce(crm_leads.city, excluded.city)
    returning *, (xmax = 0) as inserted`;
  if (!lead) return;
  const when = d.scheduled_at ? `${formatDate(d.scheduled_at)}, ${formatTime(d.scheduled_at)}` : 'no time given';
  await addActivity(lead.id, { type: 'SYSTEM', title: `Demo call booked (${when})` });
  if (lead.inserted) await fireTrigger('LEAD_CREATED', { leadId: lead.id, refKey: `created:${lead.id}` });
  await moveStage({ leadId: lead.id, to: 'DEMO_BOOKED', forwardOnly: true });
  if (d.scheduled_at) {
    await fireTrigger('APPOINTMENT_BOOKED', {
      leadId: lead.id, refKey: `booked:${d.id}:${d.scheduled_at.toISOString()}`,
      vars: { date: formatDate(d.scheduled_at), time: formatTime(d.scheduled_at) },
    });
  }
}

/** Sales marked the demo request done / lost in Admin > Demo requests. */
export async function syncDemoStatus(demoRequestId: string, status: string): Promise<void> {
  const sql = db();
  if (!sql) return;
  const [lead] = await sql<{ id: string }[]>`select id from crm_leads where demo_request_id = ${demoRequestId}::uuid`;
  if (!lead) return;
  if (status === 'demoed') await moveStage({ leadId: lead.id, to: 'DEMO_DONE', forwardOnly: true });
  if (status === 'contacted') await moveStage({ leadId: lead.id, to: 'CONTACTED', forwardOnly: true });
  if (status === 'missed') {
    // The call nobody answered: one event per booked time (a rebooked call can be missed again).
    const [d] = await sql<{ scheduled_at: Date | null }[]>`select scheduled_at from demo_requests where id = ${demoRequestId}::uuid`;
    await addActivity(lead.id, { type: 'SYSTEM', title: 'Demo call missed' });
    await fireTrigger('DEMO_MISSED', {
      leadId: lead.id, refKey: `missed:${demoRequestId}:${d?.scheduled_at?.toISOString() ?? 'unscheduled'}`,
      vars: d?.scheduled_at ? { date: formatDate(d.scheduled_at), time: formatTime(d.scheduled_at) } : {},
    });
  }
}

const rupees = (paise: number) => (paise / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/**
 * A plan checkout was opened (billing.service, real Razorpay orders only):
 * CHECKOUT_STARTED for the owner's lead, with {{plan_name}} and {{amount}}
 * (incl. GST, "824.82").
 */
export async function syncCheckoutStarted(userId: string, e: { orderId: string; planName: string; amountPaise: number }): Promise<void> {
  const sql = db();
  if (!sql) return;
  let [row] = await sql<{ id: string }[]>`select id from crm_leads where user_id = ${userId}::uuid`;
  if (!row) {
    await syncAccountOwner(userId);
    [row] = await sql<{ id: string }[]>`select id from crm_leads where user_id = ${userId}::uuid`;
  }
  if (!row) return;
  await fireTrigger('CHECKOUT_STARTED', {
    leadId: row.id, refKey: `checkout:${e.orderId}`,
    vars: { plan_name: e.planName, amount: rupees(e.amountPaise) },
  });
}

/** Backstop for the hooks: owners who signed up or changed plan in the last two days. */
export async function syncRecentAccounts(now = new Date()): Promise<number> {
  const sql = db();
  if (!sql) return 0;
  const rows = await sql<{ id: string }[]>`
    select u.id from users u join firms f on f.id = u.firm_id
    left join crm_leads l on l.user_id = u.id
    where u.phone is not null and not u.is_superadmin
      and (u.created_at > ${new Date(now.getTime() - 2 * 86_400_000)} or f.updated_at > ${new Date(now.getTime() - 2 * 86_400_000)})
      and (l.id is null
        or (l.stage <> 'WON' and f.plan_status = 'active' and not coalesce(f.free_plan, false) and coalesce(f.mrr_inr, 0) > 0)
        or (l.stage in ('NEW', 'CONTACTED', 'QUALIFIED', 'DEMO_BOOKED', 'DEMO_DONE') and f.selected_plan is not null and f.selected_plan <> 'free'))
    limit 200`;
  for (const r of rows) await syncAccountOwner(r.id).catch((err) => logger.error({ err, userId: r.id }, 'sales: sync failed'));
  return rows.length;
}

/** Fire-and-forget wrappers for the rest of DifAi: a sales failure never breaks sign-up or payment. */
export const salesHooks = {
  accountChanged(userId: string) {
    void syncAccountOwner(userId).catch((err) => logger.error({ err, userId }, 'sales: account sync failed'));
  },
  async firmChanged(firmId: string) {
    try {
      const sql = db();
      if (!sql) return;
      const [o] = await sql<{ id: string }[]>`select id from users where firm_id = ${firmId}::uuid order by created_at limit 1`;
      if (o) await syncAccountOwner(o.id);
    } catch (err) { logger.error({ err, firmId }, 'sales: firm sync failed'); }
  },
  demoBooked(demoRequestId: string) {
    void syncDemoBooking(demoRequestId).catch((err) => logger.error({ err, demoRequestId }, 'sales: demo sync failed'));
  },
  demoStatus(demoRequestId: string, status: string) {
    void syncDemoStatus(demoRequestId, status).catch((err) => logger.error({ err, demoRequestId }, 'sales: demo status sync failed'));
  },
  checkoutStarted(userId: string, e: { orderId: string; planName: string; amountPaise: number }) {
    void syncCheckoutStarted(userId, e).catch((err) => logger.error({ err, userId }, 'sales: checkout sync failed'));
  },
  whatsappConsent(userId: string, granted: boolean, source?: string) {
    void syncWhatsappConsent(userId, granted, source).catch((err) => logger.error({ err, userId }, 'sales: consent sync failed'));
  },
};
