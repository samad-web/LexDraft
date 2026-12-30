/**
 * Automation engine: WHEN a trigger fires, IF the conditions match, THEN run
 * the actions (build-docs/features/sales-pipeline.md).
 *
 * Rules that must hold:
 *  - a rule run is claimed by a unique (rule_id, ref_key) row before any action,
 *    so retries, double clicks and overlapping jobs never run it twice;
 *  - an automation failure never fails the user's action: it is recorded on the rule;
 *  - automated messages respect opt-out and are never sent with an empty variable.
 */
import type { AutomationRule as RuleDto, SalesAction, SalesCondition, SalesTrigger } from '@lexdraft/types';
import { db } from '../../db/client';
import { logger } from '../../logger';
import { evaluateConditions, formatDate, formatTime, inQuietHours } from '../../lib/sales/rules';
import { CLOSED_STAGES } from '../../lib/sales/stages';
import { isDifaiMarketingSkip } from '../../lib/sales/consent';
import { addActivity, conditionContextFor, findLead, managerIds, sqlOrThrow, type LeadRow } from './leads.repo';
import { flowMessagedRecently, grantWhatsappConsent, notifyAssignee, notifyUsers, sendToLead, stopMarketing, type Vars } from './messaging';
import { startFlowsForTrigger } from './flows.engine';

/** Flows and rules can trigger each other (a flow moves a stage...). Stop after this many hops. */
export const MAX_DEPTH = 3;

export interface FireContext {
  leadId: string;
  /** Identifies the event. The same rule never runs twice for the same refKey. */
  refKey: string;
  /** Extra fields for conditions, e.g. { previousStage: 'NEW' }. */
  extra?: Record<string, unknown>;
  /** Extra {{variables}} for message templates. */
  vars?: Vars;
  /** How many automation hops led here (0 = a person or the system). */
  depth?: number;
  /** For MESSAGE_RECEIVED: the customer's text (keyword flows). */
  text?: string;
  /** The event was already handled by a flow (a reply it was waiting for): start no new flow. */
  skipFlows?: boolean;
  /** The customer just wrote: flow messages may go out in quiet hours. */
  replying?: boolean;
}

/** Triggers whose rule messages give way to a flow that just messaged the lead. */
const YIELD_TO_FLOWS = new Set<SalesTrigger>(['LEAD_CREATED', 'TEMPERATURE_CHANGED', 'NO_RESPONSE', 'MESSAGE_RECEIVED']);

interface RuleRow {
  id: string; name: string; description: string | null; trigger: SalesTrigger; conditions: SalesCondition[]; actions: SalesAction[];
  delay_minutes: number; active: boolean; run_count: number; last_run_at: Date | null; created_at: Date;
}

/**
 * Call after the business change is saved, never inside its transaction.
 * Starts matching flows, then runs every active matching rule. Never throws.
 */
export async function fireTrigger(trigger: SalesTrigger, ctx: FireContext): Promise<number> {
  const sql = db();
  if (!sql) return 0;
  if ((ctx.depth ?? 0) > MAX_DEPTH) {
    logger.warn({ trigger, refKey: ctx.refKey }, 'sales: automation depth limit reached');
    return 0;
  }
  let ran = 0;
  try {
    ran += await startFlowsForTrigger(trigger, ctx);
  } catch (err) {
    logger.error({ err, trigger, refKey: ctx.refKey }, 'sales: starting flows failed');
  }
  try {
    const rules = await sql<RuleRow[]>`select * from automation_rules where trigger = ${trigger} and active order by created_at`;
    for (const rule of rules) if (await runRule(rule, ctx)) ran++;
  } catch (err) {
    logger.error({ err, trigger, refKey: ctx.refKey }, 'sales: automation failed');
  }
  return ran;
}

async function runRule(rule: RuleRow, ctx: FireContext): Promise<boolean> {
  const sql = sqlOrThrow();
  // Read again for each rule: an earlier rule may have changed the lead.
  const lead = await findLead(ctx.leadId);
  if (!lead || !evaluateConditions(rule.conditions, await conditionContextFor(lead, ctx.extra, rule.conditions))) return false;

  // Claim the event before acting. A second caller hits the unique key and stops here.
  const [claim] = await sql<{ id: string }[]>`
    insert into automation_runs (rule_id, ref_key) values (${rule.id}::uuid, ${ctx.refKey})
    on conflict (rule_id, ref_key) do nothing returning id`;
  if (!claim) return false;

  const errors: string[] = [];
  for (const action of rule.actions) {
    try {
      await runAction(action, lead, ctx, rule);
    } catch (err) {
      errors.push(`${action.type}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  const detail = errors.join('; ').slice(0, 1000) || null;
  if (detail) await sql`update automation_runs set status = 'ERROR', detail = ${detail} where id = ${claim.id}::uuid`;
  await sql`update automation_rules set run_count = run_count + 1, last_run_at = now() where id = ${rule.id}::uuid`;
  await addActivity(lead.id, { type: 'AUTOMATION', title: `Automation: ${rule.name}`, body: detail });
  return true;
}

/** One rule action. Also used by flow Action steps. */
export async function runAction(action: SalesAction, lead: LeadRow, ctx: Pick<FireContext, 'vars'>, source: { name: string; trigger?: SalesTrigger }): Promise<void> {
  const sql = sqlOrThrow();
  const inHours = (h: number) => new Date(Date.now() + h * 3_600_000);
  const alertBody = `${lead.name} · ${lead.code} (${source.name})`;
  switch (action.type) {
    case 'SEND_MESSAGE':
      if (!lead.message_opt_in) return; // opted out: nothing is sent, and that is not an error
      if (source.trigger && YIELD_TO_FLOWS.has(source.trigger) && await flowMessagedRecently(lead.id)) return;
      try {
        // A rule cannot wait for the caps to free up: over them, the message is skipped.
        await sendToLead(lead, { templateKey: action.templateKey, vars: ctx.vars, automated: true, checkCap: true });
      } catch (err) {
        // No consent, stopped promotions, over the caps (MARKETING only): like an opt-out, not an error.
        // Wasi refusals, a template Meta has not approved, and any UTILITY failure stay errors (automation_runs ERROR).
        if (!isDifaiMarketingSkip(err)) throw err;
        await addActivity(lead.id, { type: 'AUTOMATION', title: `Message "${action.templateKey}" skipped (${source.name})`, body: err.message });
      }
      return;
    case 'SET_WHATSAPP_CONSENT':
      if (action.granted) await grantWhatsappConsent(lead, action.source, { log: true, wasi: { method: 'whatsapp_reply', note: `DifAi: ${source.name}` } });
      else await stopMarketing(lead, action.source, { log: true });
      return;
    case 'CREATE_TASK':
      await sql`
        insert into crm_tasks (lead_id, assigned_to_id, title, due_at, priority)
        values (${lead.id}::uuid, ${lead.assigned_to_id}, ${`${action.title} · ${lead.name}`.slice(0, 200)}, ${inHours(action.dueInHours)}, ${action.priority ?? 'NORMAL'})`;
      return;
    case 'NOTIFY_ASSIGNEE':
      await notifyAssignee(lead, action.title, alertBody);
      return;
    case 'NOTIFY_MANAGERS':
      await notifyUsers(await managerIds(), { title: action.title, body: alertBody, leadId: lead.id });
      return;
    case 'SET_FOLLOW_UP':
      await sql`update crm_leads set next_follow_up_at = ${inHours(action.inHours)} where id = ${lead.id}::uuid`;
      return;
  }
}

const PAGE = 200;

/** Time-based rules. Called by the job every 5 minutes. Overlapping calls are safe. */
export async function runScheduledAutomations(now = new Date()) {
  const summary = { reminders: 0, noResponse: 0, failed: 0 };
  const sql = db();
  if (!sql) return summary;
  const rules = await sql<RuleRow[]>`select * from automation_rules where active and trigger in ('APPOINTMENT_REMINDER', 'NO_RESPONSE')`;
  for (const rule of rules) {
    try {
      // Each rule has its own delay, so run only this rule here: fireTrigger would run every rule with the same trigger.
      if (rule.trigger === 'APPOINTMENT_REMINDER') summary.reminders += await runReminders(rule, now);
      // Nudges wait for the morning rather than arriving at night.
      else if (!inQuietHours(now)) summary.noResponse += await runNoResponse(rule, now);
    } catch (err) {
      summary.failed++;
      logger.error({ err, ruleId: rule.id }, 'sales: scheduled rule failed');
    }
  }
  await sql`delete from automation_runs where created_at < ${new Date(now.getTime() - 365 * 86_400_000)}`;
  return summary;
}

/** Demo calls starting within the rule's delay. */
async function runReminders(rule: RuleRow, now: Date) {
  const sql = sqlOrThrow();
  let ran = 0;
  const calls = await sql<{ id: string; scheduled_at: Date; lead_id: string }[]>`
    select d.id, d.scheduled_at, l.id as lead_id
    from demo_requests d join crm_leads l on l.demo_request_id = d.id
    where d.status in ('new', 'contacted') and d.scheduled_at > ${now}
      and d.scheduled_at <= ${new Date(now.getTime() + rule.delay_minutes * 60_000)}
    order by d.scheduled_at`;
  for (const c of calls) {
    const ok = await runRule(rule, {
      leadId: c.lead_id,
      refKey: `appt:${c.id}:${c.scheduled_at.toISOString()}`, // a rescheduled call is reminded again
      vars: { date: formatDate(c.scheduled_at), time: formatTime(c.scheduled_at) },
    });
    if (ok) ran++;
  }
  return ran;
}

/** Open leads nobody has spoken to for the rule's delay: one run per silence. */
async function runNoResponse(rule: RuleRow, now: Date) {
  const sql = sqlOrThrow();
  let ran = 0;
  const cutoff = new Date(now.getTime() - rule.delay_minutes * 60_000);
  for (let after = '00000000-0000-0000-0000-000000000000'; ;) {
    // Last spoken = the later of a person contacting them and them writing in
    // (greatest() skips nulls), else when the lead came in. Since 0162 an
    // inbound message sets only last_inbound_at, so both are read: the rule
    // behaves as before and the dedupe key keeps the same value.
    const leads = await sql<{ id: string; last_spoken_at: Date; created_at: Date }[]>`
      select id, coalesce(greatest(last_contact_at, last_inbound_at), created_at) as last_spoken_at, created_at from crm_leads
      where stage <> all(${CLOSED_STAGES}::text[])
        and coalesce(greatest(last_contact_at, last_inbound_at), created_at) < ${cutoff}
        and id > ${after}::uuid
      order by id limit ${PAGE}`;
    // Skip leads this rule already handled, in one query instead of one failed insert each.
    const key = (l: (typeof leads)[number]) => `stale:${l.id}:${l.last_spoken_at.toISOString()}`;
    const keys = leads.map(key);
    const done = new Set((await sql<{ ref_key: string }[]>`
      select ref_key from automation_runs where rule_id = ${rule.id}::uuid and ref_key = any(${keys}::text[])`).map((r) => r.ref_key));
    for (const l of leads) if (!done.has(key(l)) && (await runRule(rule, { leadId: l.id, refKey: key(l) }))) ran++;
    if (leads.length < PAGE) return ran;
    after = leads[leads.length - 1]!.id;
  }
}

export function toRuleDto(r: RuleRow & { last_error?: string | null; last_error_at?: Date | null }): RuleDto {
  return {
    id: r.id, name: r.name, description: r.description, trigger: r.trigger, conditions: r.conditions, actions: r.actions,
    delayMinutes: r.delay_minutes, active: r.active, runCount: r.run_count, lastRunAt: r.last_run_at?.toISOString() ?? null,
    lastError: r.last_error_at ? { detail: r.last_error ?? null, createdAt: r.last_error_at.toISOString() } : null,
    createdAt: r.created_at.toISOString(),
  };
}
export type { RuleRow };
