/**
 * Sales pipeline (build-docs/features/sales-pipeline.md): every lead has one
 * stage. moveStage is the only code that writes crm_leads.stage: any other
 * write would skip the history and the automations.
 */
import type {
  SalesActivity, SalesBoardColumn, SalesCallOutcome, SalesLead, SalesLeadDetail, SalesLeadInput, SalesLeadList, SalesLeadListQuery,
  SalesLeadOrigin, SalesLeadRow, SalesLeadPatch, SalesMessage, SalesMessagePreview, SalesStage, SalesTask, SalesTemperature,
  FlowRunSummary, SalesLeadInternalReason,
} from '@lexdraft/types';
import { db } from '../../db/client';
import { logger } from '../../logger';
import { BadRequestError, ConflictError, NotFoundError } from '../../lib/errors';
import { BOARD_STAGES, PLAN_VALUE, STAGES, STAGE_KEYS, isForward, stageLabel } from '../../lib/sales/stages';

const STAGE_KEYS_OPEN = STAGE_KEYS.filter((k) => STAGES[k].kind === 'open');
import { formatDate, formatTime } from '../../lib/sales/rules';
import { SkipError } from '../../lib/sales/consent';
import { sourceSnapshot } from '../../lib/sales/lead-source';
import { CALL_OUTCOMES, compareLeads, fillTemplate, isFollowUpDue, nextActionOf, sendBlockReason } from '../../lib/sales/follow-up';
import { CHANNEL_LABELS, channelOfCameFrom, sourceName } from '../../lib/traffic-channel';
import { normalizePhone } from '../phone-otp.service';
import { internalLead, internalLeadReason } from '../../lib/internal-accounts';
import { demoContactTitle, isPersonContactStage, leadHasFreeAccount, leadNotContacted, leadPersonContacted, personContactActivity } from '../../lib/sales/person-contact';
import { auditService } from '../audit.service';
import { addActivity, findLead, leadCameFrom, leadCameFromJoins, sqlOrThrow, toCard, toLead, type LeadRow } from './leads.repo';
import { storedCameFrom } from '../../lib/came-from';
import { fireTrigger } from './engine';
import { askConsent, grantWhatsappConsent, leadVars, readSettings, sendToLead, stopMarketing, windowOpen } from './messaging';
import { advance, stopRunsForLead } from './flows.engine';
import { manualTaskDone } from './manual-step';
import { assignable, assignLead, roundRobinAssign } from '../sales-team/assignment';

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

  // A PERSON moving the lead to Contacted or later has reached them (admin-accuracy.md, review
  // round 5): last contact is set, and the timeline row below (with their user id) is the record.
  // Automations and system moves (no actorId) never count as contact.
  const personContact = !!m.actorId && isPersonContactStage(m.to);
  const activityId = await sql.begin(async (tx) => {
    // Matching the old stage means two people moving the same card can't silently overwrite each other.
    const moved = await tx`
      update crm_leads set
        stage = ${m.to},
        last_contact_at = case when ${personContact} then now() else last_contact_at end,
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

  // A person moving the lead back to New (e.g. undoing a mis-click): last contact is recomputed from
  // the real contact rows, so an undone contact-stage move no longer counts (review round 5b).
  if (m.actorId && m.to === 'NEW') {
    await sql`update crm_leads l set last_contact_at = (select max(a.created_at) from crm_activities a
      where a.lead_id = l.id and ${personContactActivity(sql, 'a')}) where l.id = ${lead.id}::uuid`;
  }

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

export async function getBoard(filter: { assignedToId?: string | null; showInternal?: boolean } = {}): Promise<SalesBoardColumn[]> {
  const sql = sqlOrThrow();
  const since = new Date(Date.now() - CLOSED_DAYS * 86_400_000);
  const mine = filter.assignedToId ?? null;
  const open = BOARD_STAGES.filter((s) => STAGES[s].kind === 'open');
  // Open columns show every lead; Paid and Lost only the last 30 days.
  // Internal / test leads (lib/internal-accounts) are left out of the cards and
  // the column counts unless asked for ("Show internal"); then they carry a badge.
  const where = sql`l.stage = any(${BOARD_STAGES}::text[]) and (l.stage = any(${open}::text[]) or l.updated_at >= ${since})
    and (${mine}::uuid is null or l.assigned_to_id = ${mine}::uuid)
    and (${!!filter.showInternal} or not ${internalLead(sql, 'l')})`;
  const totals = await sql<{ stage: string; count: number; value: string | null }[]>`
    select l.stage, count(*)::int as count, sum(l.value) as value from crm_leads l where ${where} group by l.stage`;
  const cards = await sql<LeadRow[]>`
    select * from (
      select l.*, ${leadCameFrom(sql)}, ${internalLead(sql, 'l')} as internal,
        row_number() over (partition by l.stage order by (l.temperature = 'HOT') desc, (l.temperature = 'WARM') desc, l.updated_at desc, l.id) as rn
      from crm_leads l ${leadCameFromJoins(sql)} where ${where}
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
  if (input.assignedToId && !(await assignable(input.assignedToId))) throw new BadRequestError('Choose an active member of the sales team.');
  const [row] = await sql<LeadRow[]>`
    insert into crm_leads (name, phone, email, city, source, account_type, temperature, value, note, last_contact_at)
    values (${input.name.trim()}, ${phone}, ${input.email?.trim() || null}, ${input.city?.trim() || null}, ${input.source ?? 'MANUAL'},
            ${input.accountType ?? null}, ${input.temperature ?? 'COLD'}, ${input.value ?? null},
            ${input.note?.trim() || null}, null)
    on conflict (phone) do nothing returning *`;
  if (!row) throw new ConflictError('A lead with this WhatsApp number already exists.');
  await addActivity(row.id, { type: 'SYSTEM', userId: actorId, title: 'Lead added by hand' });
  // Sales team (sales-team.md): the hand-over is recorded, and staff must accept it.
  if (input.assignedToId) await assignLead({ leadId: row.id, toId: input.assignedToId, byId: actorId, reason: 'manual' });
  await fireTrigger('LEAD_CREATED', { leadId: row.id, refKey: `created:${row.id}` });
  return toLead((await findLead(row.id))!);
}

export async function updateLead(id: string, patch: SalesLeadPatch, actorId: string | null): Promise<SalesLead> {
  const sql = sqlOrThrow();
  const lead = await findLead(id);
  if (!lead) throw new NotFoundError('Lead not found');
  const has = (k: keyof SalesLeadPatch) => Object.prototype.hasOwnProperty.call(patch, k);
  const reassign = has('assignedToId') && (patch.assignedToId ?? null) !== lead.assigned_to_id;
  if (reassign && patch.assignedToId && !(await assignable(patch.assignedToId))) throw new BadRequestError('Choose an active member of the sales team.');
  await sql`
    update crm_leads set
      name = ${has('name') ? patch.name!.trim() : lead.name},
      email = ${has('email') ? patch.email?.trim() || null : lead.email},
      city = ${has('city') ? patch.city?.trim() || null : lead.city},
      source = ${has('source') ? patch.source! : lead.source},
      account_type = ${has('accountType') ? patch.accountType ?? null : lead.account_type},
      value = ${has('value') ? patch.value ?? null : lead.value},
      note = ${has('note') ? patch.note?.trim() || null : lead.note},
      next_follow_up_at = ${has('nextFollowUpAt') ? (patch.nextFollowUpAt ? new Date(patch.nextFollowUpAt) : null) : lead.next_follow_up_at},
      message_opt_in = ${has('messageOptIn') ? !!patch.messageOptIn : lead.message_opt_in}
    where id = ${id}::uuid`;
  if (has('messageOptIn') && patch.messageOptIn !== lead.message_opt_in) {
    await addActivity(id, { type: 'SYSTEM', userId: actorId, title: patch.messageOptIn ? 'WhatsApp messages switched back on' : 'WhatsApp messages switched off' });
    if (!patch.messageOptIn) await stopRunsForLead(id, { reason: 'Opted out of WhatsApp messages' });
  }
  if (has('nextFollowUpAt')) {
    const next = patch.nextFollowUpAt ? new Date(patch.nextFollowUpAt) : null;
    if ((next?.getTime() ?? null) !== (lead.next_follow_up_at?.getTime() ?? null)) {
      await addActivity(id, { type: 'NOTE', userId: actorId, title: next ? `Next follow-up set for ${formatDate(next)}, ${formatTime(next)}` : 'Next follow-up cleared' });
    }
  }
  if (has('temperature') && patch.temperature) await setTemperature(id, patch.temperature, actorId);
  // Sales team (sales-team.md): assigned_at, accept time and the pop-up for staff.
  if (reassign) await assignLead({ leadId: id, toId: patch.assignedToId ?? null, byId: actorId, reason: 'manual' });
  return toLead((await findLead(id))!);
}

/** Mark / unmark a lead "Internal / test": left out of every admin number
 *  (lib/internal-accounts internalLead). Superadmin only; audited lead.internal. */
export async function setLeadInternal(id: string, internal: boolean, actor: { id: string; email: string }): Promise<SalesLead> {
  const sql = sqlOrThrow();
  const [before] = await sql<{ internal: boolean }[]>`select coalesce(internal, false) as internal from crm_leads where id = ${id}::uuid`;
  if (!before) throw new NotFoundError('Lead not found');
  await sql`update crm_leads set internal = ${internal}, internal_marked_by = ${actor.id}::uuid, internal_marked_at = now() where id = ${id}::uuid`;
  await auditService.write({
    actorUserId: actor.id, actorEmail: actor.email, action: 'lead.internal', targetType: 'lead', targetId: id,
    payload: { internal, before: before.internal },
  });
  return toLead((await findLead(id))!);
}

/** Deletes the lead; returns its name so the audit row can still say who it was. */
export async function deleteLead(id: string): Promise<{ name: string }> {
  const sql = sqlOrThrow();
  const rows = await sql<{ name: string }[]>`delete from crm_leads where id = ${id}::uuid returning name`;
  if (!rows.length) throw new NotFoundError('Lead not found');
  return { name: rows[0]!.name };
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
  const [mark] = await sql<{ internal: boolean; marked: boolean; reason: string | null }[]>`
    select ${internalLead(sql, 'l')} as internal, coalesce(l.internal, false) as marked, ${internalLeadReason(sql, 'l')} as reason
    from crm_leads l where l.id = ${id}::uuid`;
  return {
    lead: { ...toLead(lead), internal: !!mark?.internal },
    internal: { internal: !!mark?.internal, marked: !!mark?.marked, reason: (mark?.reason ?? null) as SalesLeadInternalReason | null },
    origin: originOf(lead),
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
export async function logContact(
  id: string, note: string, actorId: string | null,
  opts: { outcome?: SalesCallOutcome; nextFollowUpAt?: string | null } = {},
): Promise<SalesLead> {
  const sql = sqlOrThrow();
  const lead = await findLead(id);
  if (!lead) throw new NotFoundError('Lead not found');
  const outcome = CALL_OUTCOMES[opts.outcome ?? 'spoke'];
  // Only a call that reached them counts as contact (the no-contact rule reads it).
  if (outcome.contact) await sql`update crm_leads set last_contact_at = now() where id = ${id}::uuid`;
  await addActivity(id, { type: 'CALL', userId: actorId, title: opts.outcome ? `Call: ${outcome.label}` : 'Spoke to the customer', body: note.trim() || null });
  if (opts.nextFollowUpAt !== undefined) await updateLead(id, { nextFollowUpAt: opts.nextFollowUpAt }, actorId);
  if (!outcome.contact) return toLead((await findLead(id))!);
  return moveStage({ leadId: id, to: 'CONTACTED', actorId, forwardOnly: true });
}

export async function addNote(id: string, note: string, actorId: string | null): Promise<void> {
  if (!(await findLead(id))) throw new NotFoundError('Lead not found');
  await addActivity(id, { type: 'NOTE', userId: actorId, title: 'Note', body: note.trim().slice(0, 2000) });
}

/**
 * A person sends a WhatsApp message from the lead page (or a meeting button,
 * which passes the meeting's {{date}} / {{time}} / {{rep}} in `vars`). Counts
 * as contact. A refusal that is a decision (not approved, opted out...) keeps
 * its reason as the error code.
 */
export async function sendManual(
  id: string, input: { templateKey?: string | null; text?: string | null; vars?: Record<string, string | null | undefined> }, actorId: string,
): Promise<{ status: string; messageId: string }> {
  const sql = sqlOrThrow();
  const lead = await findLead(id);
  if (!lead) throw new NotFoundError('Lead not found');
  if (!lead.message_opt_in) throw new BadRequestError('This customer opted out of WhatsApp messages.');
  try {
    const r = await sendToLead(lead, { templateKey: input.templateKey ?? null, text: input.text ?? null, vars: input.vars, automated: false, sentBy: actorId });
    await sql`update crm_leads set last_contact_at = now() where id = ${id}::uuid`;
    await addActivity(id, { type: 'MESSAGE', userId: actorId, title: r.status === 'SIMULATED' ? 'WhatsApp message stored (simulated)' : 'WhatsApp message sent', body: input.templateKey ? `Template: ${input.templateKey}` : null });
    // A person answered a lead with no consent yet: ask once whether DifAi may send tips (inside the 24-hour window only).
    await askConsent(id, { sentBy: actorId }).catch((err) => logger.warn({ err, leadId: id }, 'sales: consent question not sent'));
    return { status: r.status, messageId: r.messageId };
  } catch (err) {
    throw new BadRequestError(`Not sent: ${err instanceof Error ? err.message : String(err)}`, err instanceof SkipError ? { code: err.reason } : undefined);
  }
}

/** Where the lead's account first came from, for the lead page. Null when not linked or not recorded. */
function originOf(lead: LeadRow): SalesLeadOrigin | null {
  const cf = storedCameFrom(lead.came_from);
  if (!cf) return null;
  const channel = channelOfCameFrom(cf);
  const src = sourceName(cf);
  return {
    channel, channelLabel: channel ? CHANNEL_LABELS[channel] : 'Not recorded',
    source: src === '(direct)' ? null : src, campaign: cf.utm_campaign ?? null, landing: cf.landing ?? null, firstSeen: cf.firstSeen ?? null,
  };
}

/** A template or own words, filled in for this lead, and whether "Send now" works. */
export async function previewMessage(id: string, input: { templateKey?: string | null; text?: string | null }): Promise<SalesMessagePreview> {
  const sql = sqlOrThrow();
  const lead = await findLead(id);
  if (!lead) throw new NotFoundError('Lead not found');
  let source = input.text ?? '';
  let hasWasiTemplate = false;
  if (input.templateKey) {
    const [t] = await sql<{ body: string; wasi_template: string | null; active: boolean }[]>`
      select body, wasi_template, active from crm_message_templates where key = ${input.templateKey}`;
    if (!t?.active) throw new BadRequestError('This template does not exist or is switched off.');
    source = t.body;
    hasWasiTemplate = !!t.wasi_template?.trim();
  }
  const { text, missing } = fillTemplate(source, await leadVars(lead));
  const settings = await readSettings();
  const open = windowOpen(lead);
  return {
    body: text, missing, windowOpen: open, sendMode: settings.sendMode,
    blocked: !source.trim() ? 'Write the message first.'
      : sendBlockReason({ optIn: lead.message_opt_in, windowOpen: open, isTemplate: !!input.templateKey, hasWasiTemplate, missing, sendMode: settings.sendMode }),
  };
}

/**
 * Someone sent a WhatsApp message from their own phone (Open in WhatsApp).
 * Logged on the timeline and counted as contact; nothing is sent by DifAi.
 */
export async function markSentByHand(id: string, input: { body: string; templateKey?: string | null }, actorId: string): Promise<SalesLead> {
  const sql = sqlOrThrow();
  const lead = await findLead(id);
  if (!lead) throw new NotFoundError('Lead not found');
  await sql`update crm_leads set last_contact_at = now() where id = ${id}::uuid`;
  await addActivity(id, {
    type: 'MESSAGE', userId: actorId, title: `WhatsApp sent from a phone${input.templateKey ? ` (${input.templateKey})` : ''}`, body: input.body.trim() || null,
  });
  return toLead((await findLead(id))!);
}

const LIST_CAP = 5000;


/** The leads list: filters in SQL, the "what to do next" order in code (lib/sales/follow-up.ts). */
export async function listLeads(f: SalesLeadListQuery, actorId: string, now = new Date()): Promise<SalesLeadList> {
  const sql = sqlOrThrow();
  const q = (f.q ?? '').trim();
  const term = `%${q.replace(/[%_\\]/g, (c) => `\\${c}`)}%`;
  const digits = q.replace(/\D/g, '');
  const open = STAGE_KEYS_OPEN;
  const stage = f.stage ?? 'open';
  const assigned = f.assigned === 'me' ? actorId : f.assigned ?? null;
  const showInternal = f.internal === 'show';
  const rows = await sql<(LeadRow & { free_account: boolean; person_contacted: boolean })[]>`
    select l.*, ${leadCameFrom(sql)}, ${internalLead(sql, 'l')} as internal,
      ${leadHasFreeAccount(sql, 'l')} as free_account, ${leadPersonContacted(sql, 'l')} as person_contacted
    from crm_leads l ${leadCameFromJoins(sql)}
    where (${stage === 'all'} or (${stage === 'open'} and l.stage = any(${open}::text[])) or l.stage = ${stage})
      and (${f.source ?? null}::text is null or l.source = ${f.source ?? null})
      and (${f.temperature ?? null}::text is null or l.temperature = ${f.temperature ?? null})
      and (${assigned}::text is null or (${assigned} = 'none' and l.assigned_to_id is null) or l.assigned_to_id::text = ${assigned})
      and (${f.optIn ?? null}::text is null or l.message_opt_in = ${f.optIn === 'yes'})
      and (${q === ''} or l.name ilike ${term} or l.code ilike ${term} or coalesce(l.email, '') ilike ${term} or coalesce(l.city, '') ilike ${term}
        or (${digits.length >= 4} and l.phone like ${`%${digits}%`}))
      -- ?contact=none: the "Leads nobody has contacted" rule (lib/sales/person-contact), same as the Overview bucket.
      and (${f.contact !== 'none'} or ${leadNotContacted(sql, 'l')})
    order by l.created_at desc limit ${LIST_CAP}`;
  // Internal / test leads are hidden (and left out of the total and the chip
  // counts) unless "Show internal" is on. hiddenInternal says how many internal leads
  // match the same filters (review round 5d: counted after ?channel= and ?followUp=).
  const internalIds = new Set(rows.filter((r) => r.internal).map((r) => r.id));
  const isHidden = (l: { id: string }) => !showInternal && internalIds.has(l.id);
  // A lead whose firm has a free account running counts as converted (lib/sales/person-contact
  // leadHasFreeAccount): it is not a follow-up due, the same as the Overview "Follow-ups due" card.
  const freeAccount = new Set(rows.filter((r) => r.free_account).map((r) => r.id));
  let leads: SalesLeadRow[] = rows.map((r) => {
    const l = toLead(r);
    return {
      ...toCard(r), phone: l.phone, email: l.email, messageOptIn: l.messageOptIn, lastInboundAt: l.lastInboundAt, createdAt: l.createdAt,
      next: nextActionOf({ stage: r.stage, temperature: r.temperature, nextFollowUpAt: r.next_follow_up_at, lastContactAt: r.last_contact_at }, now),
      // Review round 5c: a contact stage with no person contact (lib/sales/person-contact) was set automatically.
      stageSetAutomatically: isPersonContactStage(r.stage) && !r.person_contacted,
    };
  });
  if (f.channel) leads = leads.filter((l) => (f.channel === 'unknown' ? l.channel == null : l.channel === f.channel));
  // A follow-up counts on an open lead only, the same as the Overview card and ?followUp=due
  // (review round 5d: a Paid lead with an old date is not "overdue"), so Overdue + Due today = Due.
  const followUpLead = (l: SalesLeadRow) => !freeAccount.has(l.id) && isFollowUpDue(l, now);
  const shown = leads.filter((l) => !isHidden(l));
  const counts = {
    overdue: shown.filter((l) => l.next === 'overdue' && followUpLead(l)).length,
    // Due later today (IST), not overdue yet (review round 5c): Overdue + Due today = the Overview
    // "Follow-ups due" card's total ("N overdue, M due today").
    today: shown.filter((l) => l.next === 'today' && followUpLead(l)).length,
    hot: shown.filter((l) => l.next === 'hot').length,
    new: shown.filter((l) => l.next === 'new').length,
  };
  if (f.followUp === 'overdue') leads = leads.filter((l) => l.next === 'overdue' && followUpLead(l));
  else if (f.followUp === 'today') leads = leads.filter((l) => l.next === 'today' && followUpLead(l));
  // "Due or overdue" = the Overview "Follow-ups due" card exactly: open stage, follow-up before the
  // end of today (IST), not internal (hidden above), no free account running.
  else if (f.followUp === 'due') leads = leads.filter((l) => isFollowUpDue(l, now) && followUpLead(l));
  else if (f.followUp === 'none') leads = leads.filter((l) => !l.nextFollowUpAt);
  const hiddenInternal = leads.filter(isHidden).length;
  leads = leads.filter((l) => !isHidden(l));
  leads.sort(compareLeads(f.sort ?? 'next'));
  const pageSize = Math.min(Math.max(f.pageSize ?? 50, 1), 200);
  const page = Math.max(f.page ?? 1, 1);
  return { leads: leads.slice((page - 1) * pageSize, page * pageSize), total: leads.length, page, pageSize, counts, hiddenInternal };
}

// ---- tasks, notifications, runs -------------------------------------------

export async function listTasks(f: { leadId?: string; assignedToId?: string | null; includeDone?: boolean }): Promise<SalesTask[]> {
  const sql = sqlOrThrow();
  const rows = await sql<{
    id: string; lead_id: string | null; lead_name: string | null; lead_phone: string | null; firm_id: string | null; assigned_to_id: string | null; title: string; due_at: Date;
    priority: SalesTask['priority']; done: boolean; created_at: Date; kind: SalesTask['kind'] | null; message: string | null; flow_name: string | null; flow_waiting: boolean | null;
  }[]>`
    select t.id, t.lead_id, l.name as lead_name, l.phone as lead_phone, t.firm_id, t.assigned_to_id, t.title, t.due_at, t.priority, t.done, t.created_at,
      t.kind, t.message, f.name as flow_name,
      (t.flow_resumed_at is null and r.status = 'ACTIVE' and r.current_node_id = t.flow_node_id) as flow_waiting
    from crm_tasks t left join crm_leads l on l.id = t.lead_id
    left join wa_flow_runs r on r.id = t.flow_run_id left join wa_flows f on f.id = r.flow_id
    where (${f.leadId ?? null}::uuid is null or t.lead_id = ${f.leadId ?? null}::uuid)
      and (${f.assignedToId ?? null}::uuid is null or t.assigned_to_id = ${f.assignedToId ?? null}::uuid)
      and (${!!f.includeDone} or not t.done)
    order by t.done, t.due_at limit 300`;
  return rows.map((t) => ({
    id: t.id, leadId: t.lead_id, leadName: t.lead_name, leadPhone: t.lead_phone, firmId: t.firm_id ?? null, assignedToId: t.assigned_to_id, title: t.title,
    dueAt: t.due_at.toISOString(), priority: t.priority, done: t.done, createdAt: t.created_at.toISOString(),
    kind: t.kind ?? 'TASK', message: t.message, flowName: t.flow_name, flowWaiting: !!t.flow_waiting,
  }));
}

/**
 * Ticks a task. A Manual-step task (a flow's message sent by hand) is logged
 * on the lead's timeline and lets its flow carry on.
 */
export async function setTaskDone(id: string, done: boolean, actorId: string | null = null): Promise<void> {
  const sql = sqlOrThrow();
  // Only a change from open to done counts, so a double tap logs one message.
  const rows = await sql<{ id: string; was_done: boolean }[]>`
    update crm_tasks t set done = ${done}, done_at = ${done ? new Date() : null}
    from (select id, done as was_done from crm_tasks where id = ${id}::uuid for update) o
    where t.id = o.id returning t.id, o.was_done`;
  if (!rows.length) throw new NotFoundError('Task not found');
  if (!done || rows[0]!.was_done) return;
  const runId = await manualTaskDone(id, actorId);
  if (runId) await advance(runId, { depth: 0, replying: false }).catch((err) => logger.error({ err, runId }, 'sales: continuing after a manual step failed'));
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
  /** A free account given by DifAi (complimentary-accounts.md): never "Plan chosen" (that stage asks them to pay). */
  complimentary?: boolean;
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
      (u.is_superadmin or coalesce(f.is_demo, false)) as excluded,
      coalesce(f.complimentary, false) as complimentary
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
      -- A lead that belongs to another live account is not taken over (two accounts with
      -- one phone number flipped the lead between them every backstop run).
      user_id = case when crm_leads.user_id is null or crm_leads.user_id = excluded.user_id
                       or not exists (select 1 from users x where x.id = crm_leads.user_id)
                     then excluded.user_id else crm_leads.user_id end,
      firm_id = case when crm_leads.user_id is null or crm_leads.user_id = excluded.user_id
                       or not exists (select 1 from users x where x.id = crm_leads.user_id)
                     then excluded.firm_id else crm_leads.firm_id end,
      email = coalesce(crm_leads.email, excluded.email), city = coalesce(crm_leads.city, excluded.city),
      account_type = coalesce(excluded.account_type, crm_leads.account_type),
      value = coalesce(excluded.value, crm_leads.value)
    returning *, (xmax = 0) as inserted`;
  if (!lead) return;
  // The lead stayed with another account: nothing of it is this user's to change.
  if (!lead.inserted && lead.user_id !== o.user_id) return;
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
    // Sales team round-robin, when switched on (sales-team.md).
    await roundRobinAssign(lead.id).catch((err) => logger.error({ err, leadId: lead.id }, 'sales team: round-robin failed'));
  } else if (before && before.user_id !== o.user_id) {
    await addActivity(lead.id, { type: 'SYSTEM', title: 'Signed up on difai.in' });
  }
  // Nurture v2: the sign-up flows start here (they wait 30 minutes for onboarding themselves).
  if (linkedNow) await fireTrigger('SIGNED_UP', { leadId: lead.id, refKey: `signup:${o.user_id}` });
  if (o.paid) await moveStage({ leadId: lead.id, to: 'WON', dealValue: o.mrr_inr, forwardOnly: true });
  else if (o.selected_plan && o.selected_plan !== 'free' && !o.complimentary) await moveStage({ leadId: lead.id, to: 'PLAN_CHOSEN', forwardOnly: true });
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

/** Sales marked the demo request done / lost in Admin > Demo requests. `actorId`: the person who
 *  changed it. Contacted, done or won by a person means they reached the lead (review round 5): a
 *  timeline row "Demo request set to …" with their user id records it, and last contact is set. */
export async function syncDemoStatus(demoRequestId: string, status: string, actorId: string | null = null): Promise<void> {
  const sql = db();
  if (!sql) return;
  const [lead] = await sql<{ id: string }[]>`select id from crm_leads where demo_request_id = ${demoRequestId}::uuid`;
  if (!lead) return;
  const contactTitle = actorId ? demoContactTitle(status) : null;
  if (contactTitle) {
    await sql`update crm_leads set last_contact_at = now() where id = ${lead.id}::uuid`;
    await addActivity(lead.id, { type: 'SYSTEM', userId: actorId, title: contactTitle });
  }
  if (status === 'demoed') await moveStage({ leadId: lead.id, to: 'DEMO_DONE', forwardOnly: true, actorId });
  if (status === 'contacted') await moveStage({ leadId: lead.id, to: 'CONTACTED', forwardOnly: true, actorId });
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
        or (l.stage in ('NEW', 'CONTACTED', 'QUALIFIED', 'DEMO_BOOKED', 'DEMO_DONE') and f.selected_plan is not null and f.selected_plan <> 'free'
            and not coalesce(f.complimentary, false)))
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
  demoStatus(demoRequestId: string, status: string, actorId: string | null = null) {
    void syncDemoStatus(demoRequestId, status, actorId).catch((err) => logger.error({ err, demoRequestId }, 'sales: demo status sync failed'));
  },
  checkoutStarted(userId: string, e: { orderId: string; planName: string; amountPaise: number }) {
    void syncCheckoutStarted(userId, e).catch((err) => logger.error({ err, userId }, 'sales: checkout sync failed'));
  },
  whatsappConsent(userId: string, granted: boolean, source?: string) {
    void syncWhatsappConsent(userId, granted, source).catch((err) => logger.error({ err, userId }, 'sales: consent sync failed'));
  },
};
