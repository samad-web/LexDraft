/**
 * WhatsApp flows: multi-step conversations (build-docs/features/sales-pipeline.md).
 * Send, wait, branch on the reply, act. One wa_flow_runs row is one lead's
 * journey through one flow; every step is logged in wa_flow_steps.
 *
 * Rules kept:
 *  - at most 25 steps per pass; a loop without a wait is refused at activation;
 *  - nothing is sent 21:00-09:00 IST unless answering the customer;
 *  - a run stops when the lead reaches one of the flow's stop stages, or opts out;
 *  - an unexpected reply ends the run and tells the assigned person;
 *  - stage / temperature changes go through moveStage / setTemperature with a depth limit.
 *
 * Nurture v2 (whatsapp-nurture-v2.md), all opt-in per flow or step, so older
 * flows behave as before:
 *  - a message step with a `window` waits for its send window (lib/sales/send-window.ts);
 *  - automated MARKETING in such steps (a window, or a flow in an exclusive
 *    group) obeys the caps (lib/sales/caps.ts): the run waits for them, up to
 *    3 days, then the step is skipped;
 *  - onSendFail 'skip': a message that can't go is logged "skipped: <reason>"
 *    and the run goes on; without it, one that may not go (SkipError: no
 *    consent, stopped promotions, template not approved) stops the run, and a
 *    send error fails it as before;
 *  - settings.exclusiveGroup / priority: one flow of a group per lead;
 *  - settings.stopOnTriggers: a trigger ends this flow's live runs;
 *  - settings.pauseOnReplyHours: an unexpected reply pauses the run (and asks
 *    a person to answer) instead of ending it.
 */
import type {
  FlowAction, FlowEdge, FlowGraph, FlowMessageData, FlowNode, FlowSettings, FlowStartData, FlowWaitData, FlowWaitReplyData,
  FlowConditionData, FlowActionData, SalesTrigger,
} from '@lexdraft/types';
import { db } from '../../db/client';
import { logger } from '../../logger';
import { TRIGGERS, evaluateConditions, inQuietHours, matchReply, normaliseReply, quietHoursEnd } from '../../lib/sales/rules';
import { MAX_STEPS_PER_PASS } from '../../lib/sales/schema';
import { isSendWindow, nextAllowed, parseSkipDates } from '../../lib/sales/send-window';
import { MAX_CAP_DEFERRAL_MS, capFreeAt } from '../../lib/sales/caps';
import { isSkip, templateCategory } from '../../lib/sales/consent';
import { conditionContextFor, findLead, sqlOrThrow, type LeadRow } from './leads.repo';
import { loadTemplate, marketingSendTimes, notifyAssignee, sendToLead, type Vars } from './messaging';
import { MAX_DEPTH, runAction, type FireContext } from './engine';
import { moveStage, setTemperature } from './pipeline.service';
import { runManualStep } from './manual-step';

const LOCK_MS = 120_000;
const DEFAULT_STOP: FlowSettings['stopStages'] = ['WON', 'LOST', 'DISQUALIFIED'];

interface FlowRow { id: string; name: string; active: boolean; graph: FlowGraph; settings: Partial<FlowSettings> }
interface RunRow {
  id: string; flow_id: string; lead_id: string; ref_key: string; status: string; current_node_id: string | null;
  next_run_at: Date | null; stop_reason: string | null;
}

export const stopStagesOf = (f: Pick<FlowRow, 'settings'>) => f.settings?.stopStages ?? DEFAULT_STOP;
const startNode = (g: FlowGraph) => g.nodes.find((n) => n.type === 'start') ?? null;
const nextOf = (g: FlowGraph, nodeId: string, handle = 'next'): string | null =>
  g.edges.find((e: FlowEdge) => e.source === nodeId && (e.sourceHandle ?? 'next') === handle)?.target ?? null;

async function logStep(runId: string, node: Pick<FlowNode, 'id' | 'type'>, outcome: string, detail: string | null = null) {
  const sql = sqlOrThrow();
  await sql`insert into wa_flow_steps (run_id, node_id, node_type, outcome, detail)
    values (${runId}::uuid, ${node.id}, ${node.type}, ${outcome.slice(0, 200)}, ${detail?.slice(0, 1000) ?? null})`;
}

async function finish(runId: string, status: 'COMPLETED' | 'STOPPED' | 'FAILED', reason: string | null, atNodeId: string | null = null) {
  const sql = sqlOrThrow();
  // atNodeId: the End step reached, so the run list shows which end it took.
  await sql`update wa_flow_runs set status = ${status}, stop_reason = ${reason}, ended_at = now(), next_run_at = null, locked_until = null,
      current_node_id = coalesce(${atNodeId}, current_node_id)
    where id = ${runId}::uuid and status in ('ACTIVE', 'WAITING_REPLY')`;
}

/** Take the run for this worker, or null if another worker has it. */
async function lock(runId: string): Promise<RunRow | null> {
  const sql = sqlOrThrow();
  const [run] = await sql<RunRow[]>`
    update wa_flow_runs set locked_until = ${new Date(Date.now() + LOCK_MS)}
    where id = ${runId}::uuid and status in ('ACTIVE', 'WAITING_REPLY') and (locked_until is null or locked_until < now())
    returning id, flow_id, lead_id, ref_key, status, current_node_id, next_run_at, stop_reason`;
  return run ?? null;
}

async function loadFlow(id: string): Promise<FlowRow | null> {
  const sql = sqlOrThrow();
  const [f] = await sql<FlowRow[]>`select id, name, active, graph, settings from wa_flows where id = ${id}::uuid`;
  return f ?? null;
}

/** Why a lead may not be (or stay) in this flow, or null. */
function blocked(flow: FlowRow, lead: LeadRow | null): string | null {
  if (!lead) return 'Lead deleted';
  if (!lead.message_opt_in) return 'Opted out of WhatsApp messages';
  if (stopStagesOf(flow).includes(lead.stage)) return `Lead is at a stop stage (${lead.stage})`;
  return null;
}

export interface StartOptions { refKey: string; depth?: number; replying?: boolean; extra?: Record<string, unknown>; vars?: Vars }

const LIVE = ['ACTIVE', 'WAITING_REPLY'];
const groupOf = (f: Pick<FlowRow, 'settings'>) => (typeof f.settings?.exclusiveGroup === 'string' && f.settings.exclusiveGroup.trim()) || null;
/** Unset priority = the lowest (any flow with a number wins over it). */
const priorityOf = (f: Pick<FlowRow, 'settings'>) => (typeof f.settings?.priority === 'number' ? f.settings.priority : 1_000);

/** A live run of a flow in the same exclusive group that outranks `flow` (lower priority number), or null. */
async function outranked(flow: FlowRow, leadId: string): Promise<string | null> {
  const group = groupOf(flow);
  if (!group) return null;
  const sql = sqlOrThrow();
  const rows = await sql<{ name: string; settings: Partial<FlowSettings> }[]>`
    select f.name, f.settings from wa_flow_runs r join wa_flows f on f.id = r.flow_id
    where r.lead_id = ${leadId}::uuid and r.status = any(${LIVE}::text[]) and f.id <> ${flow.id}::uuid
      and f.settings ->> 'exclusiveGroup' = ${group}`;
  return rows.find((r) => priorityOf(r) < priorityOf(flow))?.name ?? null;
}

/** Stops the lead's live runs of the other flows in `flow`'s group (they rank the same or lower). */
async function replaceGroupRuns(flow: FlowRow, leadId: string, keepRunId: string): Promise<number> {
  const group = groupOf(flow);
  if (!group) return 0;
  const sql = sqlOrThrow();
  const rows = await sql`
    update wa_flow_runs r set status = 'STOPPED', stop_reason = ${`Replaced by ${flow.name}`.slice(0, 300)}, ended_at = now(), next_run_at = null, locked_until = null
    from wa_flows f
    where f.id = r.flow_id and r.lead_id = ${leadId}::uuid and r.status = any(${LIVE}::text[]) and r.id <> ${keepRunId}::uuid
      and f.id <> ${flow.id}::uuid and f.settings ->> 'exclusiveGroup' = ${group}
    returning r.id`;
  return rows.length;
}

/** Starts one lead on one flow. Returns the run id, or null when it did not start (already in it, blocked, outranked...). */
export async function startFlow(flowId: string, leadId: string, opts: StartOptions): Promise<string | null> {
  const sql = sqlOrThrow();
  const flow = await loadFlow(flowId);
  const start = flow ? startNode(flow.graph) : null;
  if (!flow || !start) return null;
  if (blocked(flow, await findLead(leadId))) return null;
  // Exclusive group: a higher-priority flow is already talking to this lead.
  if (await outranked(flow, leadId)) return null;
  // Unique keys: one run per event, and one live run per flow and lead.
  const [run] = await sql<{ id: string }[]>`
    insert into wa_flow_runs (flow_id, lead_id, ref_key, current_node_id, next_run_at)
    values (${flow.id}::uuid, ${leadId}::uuid, ${opts.refKey}, ${start.id}, now())
    on conflict do nothing returning id`;
  if (!run) return null;
  await replaceGroupRuns(flow, leadId, run.id);
  await advance(run.id, { depth: opts.depth ?? 0, replying: !!opts.replying, extra: opts.extra, vars: opts.vars });
  return run.id;
}

/** Live runs of active flows that list `trigger` in settings.stopOnTriggers end (never a flow this trigger starts). */
async function stopRunsOnTrigger(trigger: SalesTrigger, leadId: string, flows: FlowRow[]): Promise<number> {
  const ids = flows.filter((f) => Array.isArray(f.settings?.stopOnTriggers) && f.settings.stopOnTriggers.includes(trigger)
    && (startNode(f.graph)?.data as FlowStartData | undefined)?.trigger !== trigger).map((f) => f.id);
  if (!ids.length) return 0;
  const sql = sqlOrThrow();
  const rows = await sql`
    update wa_flow_runs set status = 'STOPPED', stop_reason = ${`Stopped: ${TRIGGERS[trigger]?.label ?? trigger}`.slice(0, 300)}, ended_at = now(), next_run_at = null, locked_until = null
    where lead_id = ${leadId}::uuid and status = any(${LIVE}::text[]) and flow_id = any(${ids}::uuid[])
    returning id`;
  return rows.length;
}

/** fireTrigger calls this first: every active flow whose Start step listens for the trigger. */
export async function startFlowsForTrigger(trigger: SalesTrigger, ctx: FireContext): Promise<number> {
  const sql = db();
  if (!sql || (ctx.depth ?? 0) > MAX_DEPTH) return 0;
  const flows = await sql<FlowRow[]>`select id, name, active, graph, settings from wa_flows where active order by created_at`;
  // Before anything starts: e.g. booking a demo ends the "not paid" messages.
  await stopRunsOnTrigger(trigger, ctx.leadId, flows);
  if (ctx.skipFlows) return 0;
  // Highest priority first, so a lower one never starts and is then replaced at once.
  const ordered = [...flows].sort((a, b) => (groupOf(a) && groupOf(b) ? priorityOf(a) - priorityOf(b) : 0));
  let started = 0;
  for (const flow of ordered) {
    const start = startNode(flow.graph);
    if (!start) continue;
    const d = start.data as FlowStartData;
    const keywordHit = d.trigger === 'KEYWORD' && trigger === 'MESSAGE_RECEIVED' && !!ctx.text
      && normaliseReply(ctx.text) === normaliseReply(d.keyword ?? '');
    if (d.trigger !== trigger && !keywordHit) continue;
    const lead = await findLead(ctx.leadId);
    if (!lead || !evaluateConditions(d.conditions ?? [], await conditionContextFor(lead, ctx.extra, d.conditions ?? []))) continue;
    const id = await startFlow(flow.id, lead.id, {
      refKey: `${trigger}:${ctx.refKey}`, depth: ctx.depth ?? 0, replying: ctx.replying ?? trigger === 'MESSAGE_RECEIVED', extra: ctx.extra, vars: ctx.vars,
    });
    if (id) started++;
  }
  return started;
}

interface AdvanceOptions { depth: number; replying: boolean; extra?: Record<string, unknown>; vars?: Vars }

/** The trigger's {{variables}} (plan_name, amount, date, time), kept on the run's Start step for later steps. */
async function runVars(runId: string): Promise<Vars> {
  const sql = sqlOrThrow();
  const [r] = await sql<{ detail: string | null }[]>`
    select detail from wa_flow_steps where run_id = ${runId}::uuid and node_type = 'start' and outcome = 'started' order by created_at limit 1`;
  try { return r?.detail ? (JSON.parse(r.detail) as Vars) : {}; } catch { return {}; }
}

async function skipDates(): Promise<string[]> {
  const sql = sqlOrThrow();
  const [r] = await sql<{ value: unknown }[]>`select value from platform_settings where key = 'sales_skip_dates'`;
  return parseSkipDates(r?.value);
}

/** The run's last step: when it was a hold of this message step, when the caps first held it. */
async function capHeldSince(runId: string, nodeId: string): Promise<Date | null> {
  const sql = sqlOrThrow();
  const [r] = await sql<{ node_id: string; outcome: string; detail: string | null }[]>`
    select node_id, outcome, detail from wa_flow_steps where run_id = ${runId}::uuid order by created_at desc, id desc limit 1`;
  const m = r && r.node_id === nodeId && r.outcome.startsWith('held') ? /cap since (\S+)/.exec(r.detail ?? '') : null;
  const d = m ? new Date(m[1]!) : null;
  return d && !Number.isNaN(d.getTime()) ? d : null;
}

/** Runs steps until the run waits, ends, or uses up this pass's 25 steps. */
export async function advance(runId: string, opts: AdvanceOptions): Promise<void> {
  const sql = sqlOrThrow();
  const run = await lock(runId);
  if (!run) return;
  const flow = await loadFlow(run.flow_id);
  if (!flow) { await finish(run.id, 'STOPPED', 'Flow deleted'); return; }
  const byId = new Map(flow.graph.nodes.map((n) => [n.id, n]));
  let current = run.current_node_id;

  const release = (patch: { status: 'ACTIVE' | 'WAITING_REPLY'; nextRunAt: Date | null }) => sql`
    update wa_flow_runs set status = ${patch.status}, current_node_id = ${current}, next_run_at = ${patch.nextRunAt}, locked_until = null
    where id = ${run.id}::uuid and status in ('ACTIVE', 'WAITING_REPLY')`;

  try {
    for (let steps = 0; ; steps++) {
      const lead = await findLead(run.lead_id);
      const why = blocked(flow, lead);
      if (why) { await finish(run.id, 'STOPPED', why); return; }
      // Another part of DifAi may have stopped this run during the pass.
      const [state] = await sql<{ status: string }[]>`select status from wa_flow_runs where id = ${run.id}::uuid`;
      if (state?.status !== 'ACTIVE' && state?.status !== 'WAITING_REPLY') return;
      if (steps >= MAX_STEPS_PER_PASS) { await release({ status: 'ACTIVE', nextRunAt: new Date() }); return; }
      const node = current ? byId.get(current) : null;
      if (!node) { await finish(run.id, 'COMPLETED', current ? 'The next step was deleted' : null); return; }

      switch (node.type) {
        case 'start':
          // Keep the trigger's variables for messages after a wait.
          if (opts.vars && Object.keys(opts.vars).length) await logStep(run.id, node, 'started', JSON.stringify(opts.vars));
          current = nextOf(flow.graph, node.id);
          continue;

        case 'message': {
          const d = node.data as FlowMessageData;
          const now = new Date();
          const window = isSendWindow(d.window) ? d.window : null;
          const capSince = !opts.replying ? await capHeldSince(run.id, node.id) : null;
          const carry = capSince ? `cap since ${capSince.toISOString()}` : null;
          // A reply pauses nurture until a person has answered (pauseOnReplyHours flows only).
          if (!opts.replying && flow.settings?.pauseOnReplyHours && lead!.paused_until && lead!.paused_until > now) {
            await logStep(run.id, node, 'held: the customer replied', carry);
            await release({ status: 'ACTIVE', nextRunAt: lead!.paused_until });
            return;
          }
          if (!opts.replying && window) {
            const at = nextAllowed(window, now, window === 'evening' ? await skipDates() : []);
            if (at > now) {
              await logStep(run.id, node, `held for the ${window} window`, carry);
              await release({ status: 'ACTIVE', nextRunAt: at });
              return;
            }
          } else if (!opts.replying && inQuietHours(now)) {
            await logStep(run.id, node, 'held for quiet hours', carry);
            await release({ status: 'ACTIVE', nextRunAt: quietHoursEnd(now) });
            return;
          }
          const tpl = d.templateKey ? await loadTemplate(d.templateKey) : null;
          // Marketing caps: wait until they free up (then the window again), at most 3 days for this step.
          // Nurture v2 steps only (a send window, or a flow in an exclusive group): older flows keep their timing.
          const capped = !!window || !!groupOf(flow);
          if (capped && !opts.replying && tpl && templateCategory(tpl) === 'MARKETING' && lead!.message_opt_in) {
            const free = capFreeAt(await marketingSendTimes(lead!.id, now), now);
            if (free) {
              const since = capSince ?? now;
              const at = window ? nextAllowed(window, free, window === 'evening' ? await skipDates() : []) : inQuietHours(free) ? quietHoursEnd(free) : free;
              if (at.getTime() - since.getTime() > MAX_CAP_DEFERRAL_MS) {
                await logStep(run.id, node, 'skipped: cap', `Marketing limit for this customer; held since ${since.toISOString()}`);
                current = nextOf(flow.graph, node.id);
                continue;
              }
              await logStep(run.id, node, 'held: cap', `cap since ${since.toISOString()}`);
              await release({ status: 'ACTIVE', nextRunAt: at });
              return;
            }
          }
          try {
            const vars = { ...(await runVars(run.id)), ...(opts.vars ?? {}) };
            const sent = await sendToLead(lead!, { templateKey: d.templateKey || null, text: d.text || null, buttons: d.buttons ?? [], vars, automated: true, flowRunId: run.id });
            await logStep(run.id, node, sent.status === 'SIMULATED' ? 'stored (simulated)' : 'sent');
          } catch (err) {
            const reason = err instanceof Error ? err.message : String(err);
            if (d.onSendFail === 'skip') {
              // Not sent, and the flow goes on (no consent, template not approved, Wasi refused...).
              await logStep(run.id, node, `skipped: ${isSkip(err) ? err.reason : 'send failed'}`, reason);
              current = nextOf(flow.graph, node.id);
              continue;
            }
            if (isSkip(err)) {
              // Default 'stop': a message that may not go (no consent...) ends the run. Not a fault, so no alert.
              await logStep(run.id, node, `not sent: ${err.reason}`, reason);
              await finish(run.id, 'STOPPED', `Message not sent: ${reason}`.slice(0, 500));
              return;
            }
            await logStep(run.id, node, 'failed', reason);
            await finish(run.id, 'FAILED', `Message not sent: ${reason}`.slice(0, 500));
            await notifyAssignee(lead!, `WhatsApp flow "${flow.name}" stopped`, `${lead!.name} · ${lead!.code}: ${reason}`).catch(() => undefined);
            return;
          }
          current = nextOf(flow.graph, node.id);
          continue;
        }

        case 'manual': {
          // A person sends this one (manual-step.ts): wait for their task, or the step's time limit.
          const out = await runManualStep(run, node, lead!, flow.name);
          await logStep(run.id, node, out.detail);
          if (out.kind === 'wait') { await release({ status: 'ACTIVE', nextRunAt: out.nextRunAt }); return; }
          current = nextOf(flow.graph, node.id, out.handle) ?? (out.handle === 'timeout' ? nextOf(flow.graph, node.id) : null);
          continue;
        }

        case 'wait': {
          const minutes = (node.data as FlowWaitData).minutes;
          await logStep(run.id, node, `waiting ${minutes} min`);
          current = nextOf(flow.graph, node.id);
          if (!current) { await finish(run.id, 'COMPLETED', null); return; }
          await release({ status: 'ACTIVE', nextRunAt: new Date(Date.now() + minutes * 60_000) });
          return;
        }

        case 'wait_reply': {
          const d = node.data as FlowWaitReplyData;
          await logStep(run.id, node, 'waiting for a reply');
          await release({ status: 'WAITING_REPLY', nextRunAt: new Date(Date.now() + d.timeoutMinutes * 60_000) });
          return;
        }

        case 'condition': {
          const conds = (node.data as FlowConditionData).conditions;
          const ok = evaluateConditions(conds, await conditionContextFor(lead!, opts.extra, conds));
          await logStep(run.id, node, ok ? 'yes' : 'no');
          current = nextOf(flow.graph, node.id, ok ? 'yes' : 'no');
          continue;
        }

        case 'action': {
          const errors: string[] = [];
          for (const a of (node.data as FlowActionData).actions) {
            try { await runFlowAction(a, lead!, flow, opts.depth); } catch (err) {
              errors.push(`${a.type}: ${err instanceof Error ? err.message : String(err)}`);
            }
          }
          await logStep(run.id, node, errors.length ? 'done with errors' : 'done', errors.join('; ') || null);
          current = nextOf(flow.graph, node.id);
          continue;
        }

        case 'end':
          await logStep(run.id, node, 'finished');
          await finish(run.id, 'COMPLETED', null, node.id);
          return;
      }
    }
  } catch (err) {
    logger.error({ err, runId: run.id }, 'sales: flow step failed');
    // Keep the run; the job tries again after the lock expires.
    await sql`update wa_flow_runs set current_node_id = ${current}, next_run_at = ${new Date(Date.now() + 10 * 60_000)}, locked_until = null where id = ${run.id}::uuid`;
  }
}

async function runFlowAction(a: FlowAction, lead: LeadRow, flow: FlowRow, depth: number) {
  if (a.type === 'SET_STAGE') {
    if (a.stage === 'LOST') throw new Error('Moving to Lost needs a reason: do it by hand');
    await moveStage({ leadId: lead.id, to: a.stage, depth: depth + 1 });
    return;
  }
  if (a.type === 'SET_TEMPERATURE') { await setTemperature(lead.id, a.temperature, null, depth + 1); return; }
  // Flow messages are the flow's own: never skipped for a recent flow message.
  await runAction(a, (await findLead(lead.id))!, {}, { name: flow.name });
}

export type ReplyOutcome = 'matched' | 'any' | 'paused' | 'ignored' | 'stopped' | 'none';

/**
 * The run waiting for this lead's reply, if any: which option the text picks
 * (-1 none) and whether the step has an 'any reply' output (the flow then
 * handles an unmatched reply itself).
 */
export async function waitingReply(leadId: string, text: string): Promise<{ option: number; hasAny: boolean } | null> {
  const sql = sqlOrThrow();
  const [w] = await sql<{ flow_id: string; current_node_id: string | null }[]>`
    select flow_id, current_node_id from wa_flow_runs where lead_id = ${leadId}::uuid and status = 'WAITING_REPLY' order by started_at desc limit 1`;
  if (!w) return null;
  const flow = await loadFlow(w.flow_id);
  const node = flow?.graph.nodes.find((n) => n.id === w.current_node_id);
  if (!flow || !node || node.type !== 'wait_reply') return null;
  return { option: matchReply((node.data as FlowWaitReplyData).options ?? [], text), hasAny: !!nextOf(flow.graph, node.id, 'any') };
}

/** An active flow starts on this exact keyword (it answers the message itself). */
export async function keywordFlowFor(text: string): Promise<boolean> {
  const sql = sqlOrThrow();
  const word = normaliseReply(text);
  if (!word) return false;
  const flows = await sql<{ graph: FlowGraph }[]>`select graph from wa_flows where active`;
  return flows.some((f) => {
    const d = startNode(f.graph)?.data as FlowStartData | undefined;
    return d?.trigger === 'KEYWORD' && normaliseReply(d.keyword ?? '') === word;
  });
}

export interface ReplyOptions {
  /** The inbound service already made a task for a person (a price question, a voice note...). */
  taskCreated?: boolean;
  /** An acknowledgement (thumbs up, "ok"): never pauses, never ends a pausing run. */
  ack?: boolean;
}

/**
 * The customer wrote. If a run is waiting for their reply, it continues on the
 * matching output. Returns true when a run took the reply (see replyOutcome).
 */
export async function handleReply(leadId: string, text: string, opts: ReplyOptions = {}): Promise<boolean> {
  const out = await replyOutcome(leadId, text, opts);
  return out !== 'none';
}

export async function replyOutcome(leadId: string, text: string, opts: ReplyOptions = {}): Promise<ReplyOutcome> {
  const sql = sqlOrThrow();
  const waiting = await sql<{ id: string }[]>`
    select id from wa_flow_runs where lead_id = ${leadId}::uuid and status = 'WAITING_REPLY' order by started_at desc limit 1`;
  if (!waiting[0]) return 'none';
  const run = await lock(waiting[0].id);
  if (!run) return 'none';
  const flow = await loadFlow(run.flow_id);
  const node = flow?.graph.nodes.find((n) => n.id === run.current_node_id);
  if (!flow || !node || node.type !== 'wait_reply') {
    await finish(run.id, 'COMPLETED', null);
    return 'none';
  }
  const options = (node.data as FlowWaitReplyData).options ?? [];
  const idx = matchReply(options, text);
  const handle = idx >= 0 ? `opt:${idx}` : 'any';
  const target = nextOf(flow.graph, node.id, handle);
  const pauseHours = flow.settings?.pauseOnReplyHours;
  if (idx < 0 && !target && pauseHours && opts.ack) {
    // "Ok" / a thumbs up: the run keeps waiting, nobody needs to answer.
    await logStep(run.id, node, 'reply ignored (acknowledgement)', text.slice(0, 300));
    await sql`update wa_flow_runs set locked_until = null where id = ${run.id}::uuid`;
    return 'ignored';
  }
  await logStep(run.id, node, idx >= 0 ? `reply: ${options[idx]}` : 'reply not matched', text.slice(0, 300));
  if (!target) {
    if (idx >= 0) { await finish(run.id, 'COMPLETED', null); return 'matched'; }
    const lead = await findLead(leadId);
    if (pauseHours) {
      // Nurture v2: the run waits on (its timeout still applies, later), and a person answers.
      const until = new Date(Date.now() + pauseHours * 3_600_000);
      await sql`update wa_flow_runs set status = 'WAITING_REPLY', next_run_at = ${until}, locked_until = null where id = ${run.id}::uuid`;
      await logStep(run.id, node, `paused ${pauseHours} h for a person to answer`);
      if (lead) await pauseLead(lead, until, text, flow.name, !opts.taskCreated);
      return 'paused';
    }
    // An unexpected reply: a person should answer it.
    await finish(run.id, 'STOPPED', 'Unexpected reply');
    if (lead) await notifyAssignee(lead, 'Customer replied on WhatsApp', `${lead.name} · ${lead.code} wrote: "${text.slice(0, 300)}" (flow "${flow.name}")`).catch(() => undefined);
    return 'stopped';
  }
  await sql`update wa_flow_runs set status = 'ACTIVE', current_node_id = ${target}, next_run_at = now(), locked_until = null where id = ${run.id}::uuid`;
  await advance(run.id, { depth: 0, replying: true });
  return idx >= 0 ? 'matched' : 'any';
}

/** paused_until on the lead, a HIGH "Reply on WhatsApp" task due in 2 hours, and an alert. */
async function pauseLead(lead: LeadRow, until: Date, text: string, flowName: string, withTask: boolean) {
  const sql = sqlOrThrow();
  await sql`update crm_leads set paused_until = greatest(coalesce(paused_until, '-infinity'), ${until}) where id = ${lead.id}::uuid`;
  if (!withTask) return;
  await sql`insert into crm_tasks (lead_id, assigned_to_id, title, due_at, priority)
    values (${lead.id}::uuid, ${lead.assigned_to_id}, ${`Reply on WhatsApp · ${lead.name}`.slice(0, 200)}, ${new Date(Date.now() + 2 * 3_600_000)}, 'HIGH')`;
  await notifyAssignee(lead, 'Customer replied on WhatsApp', `${lead.name} · ${lead.code} wrote: "${text.slice(0, 300)}" (flow "${flowName}", paused)`).catch(() => undefined);
}

/**
 * The customer wrote while runs of pausing flows (settings.pauseOnReplyHours)
 * were in a wait: they wait at least that long from now, so a person answers
 * before the next message. Returns how many runs were paused.
 */
export async function pauseRunsOnReply(leadId: string, text: string, opts: ReplyOptions = {}): Promise<number> {
  if (opts.ack) return 0;
  const sql = sqlOrThrow();
  const runs = await sql<{ id: string; hours: string; flow_name: string }[]>`
    select r.id, f.settings ->> 'pauseOnReplyHours' as hours, f.name as flow_name from wa_flow_runs r join wa_flows f on f.id = r.flow_id
    where r.lead_id = ${leadId}::uuid and r.status = 'ACTIVE' and jsonb_typeof(f.settings -> 'pauseOnReplyHours') = 'number'
      and (f.settings ->> 'pauseOnReplyHours')::numeric > 0`;
  if (!runs.length) return 0;
  let latest = new Date(0);
  for (const r of runs) {
    const until = new Date(Date.now() + Number(r.hours) * 3_600_000);
    if (until > latest) latest = until;
    await sql`update wa_flow_runs set next_run_at = greatest(coalesce(next_run_at, '-infinity'), ${until}) where id = ${r.id}::uuid and status = 'ACTIVE'`;
  }
  const lead = await findLead(leadId);
  if (lead) await pauseLead(lead, latest, text, runs[0]!.flow_name, !opts.taskCreated);
  return runs.length;
}

/**
 * "Stop promotions": live runs of flows that send nothing but marketing end
 * (their steps would all be skipped). Runs of flows with a UTILITY message
 * (demo, payment) go on: their marketing steps are skipped one by one.
 */
export async function stopMarketingRuns(leadId: string, reason: string): Promise<number> {
  const sql = sqlOrThrow();
  const runs = await sql<{ id: string; graph: FlowGraph }[]>`
    select r.id, f.graph from wa_flow_runs r join wa_flows f on f.id = r.flow_id
    where r.lead_id = ${leadId}::uuid and r.status = any(${LIVE}::text[])`;
  let stopped = 0;
  for (const r of runs) {
    const keys = r.graph.nodes.filter((n) => n.type === 'message').map((n) => (n.data as FlowMessageData).templateKey).filter((k): k is string => !!k);
    const tpls = keys.length ? await sql<{ key: string; category: string | null }[]>`select key, category from crm_message_templates where key = any(${keys}::text[])` : [];
    if (tpls.some((t) => templateCategory(t) === 'UTILITY')) continue;
    if (await stopRun(r.id, reason)) stopped++;
  }
  return stopped;
}

/** Job: waits that have ended, reply timeouts, and runs left behind by a crash. */
export async function continueDueRuns(now = new Date()): Promise<{ continued: number; timedOut: number }> {
  const sql = db();
  const out = { continued: 0, timedOut: 0 };
  if (!sql) return out;
  const due = await sql<{ id: string; status: string; flow_id: string; current_node_id: string | null }[]>`
    select id, status, flow_id, current_node_id from wa_flow_runs
    where status in ('ACTIVE', 'WAITING_REPLY') and coalesce(next_run_at, '-infinity') <= ${now}
      and (locked_until is null or locked_until < ${now})
    order by next_run_at nulls first limit 200`;
  for (const r of due) {
    try {
      if (r.status === 'WAITING_REPLY') {
        const flow = await loadFlow(r.flow_id);
        const node = flow?.graph.nodes.find((n) => n.id === r.current_node_id);
        const target = flow && node ? nextOf(flow.graph, node.id, 'timeout') : null;
        if (node) await logStep(r.id, node, 'no reply in time');
        if (!target) { await finish(r.id, 'COMPLETED', 'No reply'); out.timedOut++; continue; }
        await sql`update wa_flow_runs set status = 'ACTIVE', current_node_id = ${target}, next_run_at = now()
          where id = ${r.id}::uuid and status = 'WAITING_REPLY' and (locked_until is null or locked_until < now())`;
        out.timedOut++;
      }
      await advance(r.id, { depth: 0, replying: false });
      out.continued++;
    } catch (err) {
      logger.error({ err, runId: r.id }, 'sales: continuing a flow failed');
    }
  }
  return out;
}

/**
 * Stops a lead's live runs: every run (opt-out, by hand), or only runs of
 * flows that list `stage` as a stop stage.
 */
export async function stopRunsForLead(leadId: string, opts: { stage?: string; reason: string }): Promise<number> {
  const sql = db();
  if (!sql) return 0;
  const rows = await sql<{ id: string }[]>`
    update wa_flow_runs r set status = 'STOPPED', stop_reason = ${opts.reason}, ended_at = now(), next_run_at = null, locked_until = null
    from wa_flows f
    where f.id = r.flow_id and r.lead_id = ${leadId}::uuid and r.status in ('ACTIVE', 'WAITING_REPLY')
      and (${opts.stage ?? null}::text is null
        or ${opts.stage ?? ''} = any(case when jsonb_typeof(f.settings -> 'stopStages') = 'array'
          then array(select jsonb_array_elements_text(f.settings -> 'stopStages')) else ${DEFAULT_STOP}::text[] end))
    returning r.id`;
  return rows.length;
}

export async function stopRun(runId: string, reason: string): Promise<boolean> {
  const sql = sqlOrThrow();
  const rows = await sql`update wa_flow_runs set status = 'STOPPED', stop_reason = ${reason}, ended_at = now(), next_run_at = null, locked_until = null
    where id = ${runId}::uuid and status in ('ACTIVE', 'WAITING_REPLY') returning id`;
  return rows.length > 0;
}
