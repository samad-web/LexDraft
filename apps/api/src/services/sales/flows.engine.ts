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
 */
import type {
  FlowAction, FlowEdge, FlowGraph, FlowMessageData, FlowNode, FlowSettings, FlowStartData, FlowWaitData, FlowWaitReplyData,
  FlowConditionData, FlowActionData, SalesTrigger,
} from '@lexdraft/types';
import { db } from '../../db/client';
import { logger } from '../../logger';
import { evaluateConditions, inQuietHours, matchReply, normaliseReply, quietHoursEnd } from '../../lib/sales/rules';
import { MAX_STEPS_PER_PASS } from '../../lib/sales/schema';
import { conditionContext, findLead, sqlOrThrow, type LeadRow } from './leads.repo';
import { notifyAssignee, sendToLead } from './messaging';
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

export interface StartOptions { refKey: string; depth?: number; replying?: boolean; extra?: Record<string, unknown> }

/** Starts one lead on one flow. Returns the run id, or null when it did not start (already in it, blocked...). */
export async function startFlow(flowId: string, leadId: string, opts: StartOptions): Promise<string | null> {
  const sql = sqlOrThrow();
  const flow = await loadFlow(flowId);
  const start = flow ? startNode(flow.graph) : null;
  if (!flow || !start) return null;
  if (blocked(flow, await findLead(leadId))) return null;
  // Unique keys: one run per event, and one live run per flow and lead.
  const [run] = await sql<{ id: string }[]>`
    insert into wa_flow_runs (flow_id, lead_id, ref_key, current_node_id, next_run_at)
    values (${flow.id}::uuid, ${leadId}::uuid, ${opts.refKey}, ${start.id}, now())
    on conflict do nothing returning id`;
  if (!run) return null;
  await advance(run.id, { depth: opts.depth ?? 0, replying: !!opts.replying, extra: opts.extra });
  return run.id;
}

/** fireTrigger calls this first: every active flow whose Start step listens for the trigger. */
export async function startFlowsForTrigger(trigger: SalesTrigger, ctx: FireContext): Promise<number> {
  const sql = db();
  if (!sql || ctx.skipFlows || (ctx.depth ?? 0) > MAX_DEPTH) return 0;
  const flows = await sql<FlowRow[]>`select id, name, active, graph, settings from wa_flows where active order by created_at`;
  let started = 0;
  for (const flow of flows) {
    const start = startNode(flow.graph);
    if (!start) continue;
    const d = start.data as FlowStartData;
    const keywordHit = d.trigger === 'KEYWORD' && trigger === 'MESSAGE_RECEIVED' && !!ctx.text
      && normaliseReply(ctx.text) === normaliseReply(d.keyword ?? '');
    if (d.trigger !== trigger && !keywordHit) continue;
    const lead = await findLead(ctx.leadId);
    if (!lead || !evaluateConditions(d.conditions ?? [], conditionContext(lead, ctx.extra))) continue;
    const id = await startFlow(flow.id, lead.id, {
      refKey: `${trigger}:${ctx.refKey}`, depth: ctx.depth ?? 0, replying: ctx.replying ?? trigger === 'MESSAGE_RECEIVED', extra: ctx.extra,
    });
    if (id) started++;
  }
  return started;
}

interface AdvanceOptions { depth: number; replying: boolean; extra?: Record<string, unknown> }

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
          current = nextOf(flow.graph, node.id);
          continue;

        case 'message': {
          if (!opts.replying && inQuietHours(new Date())) {
            await logStep(run.id, node, 'held for quiet hours');
            await release({ status: 'ACTIVE', nextRunAt: quietHoursEnd(new Date()) });
            return;
          }
          const d = node.data as FlowMessageData;
          try {
            const sent = await sendToLead(lead!, { templateKey: d.templateKey || null, text: d.text || null, buttons: d.buttons ?? [], automated: true, flowRunId: run.id });
            await logStep(run.id, node, sent.status === 'SIMULATED' ? 'stored (simulated)' : 'sent');
          } catch (err) {
            const reason = err instanceof Error ? err.message : String(err);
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
          const ok = evaluateConditions((node.data as FlowConditionData).conditions, conditionContext(lead!, opts.extra));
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

/**
 * The customer wrote. If a run is waiting for their reply, it continues on the
 * matching output. Returns true when a run took the reply.
 */
export async function handleReply(leadId: string, text: string): Promise<boolean> {
  const sql = sqlOrThrow();
  const waiting = await sql<{ id: string }[]>`
    select id from wa_flow_runs where lead_id = ${leadId}::uuid and status = 'WAITING_REPLY' order by started_at desc limit 1`;
  if (!waiting[0]) return false;
  const run = await lock(waiting[0].id);
  if (!run) return false;
  const flow = await loadFlow(run.flow_id);
  const node = flow?.graph.nodes.find((n) => n.id === run.current_node_id);
  if (!flow || !node || node.type !== 'wait_reply') {
    await finish(run.id, 'COMPLETED', null);
    return false;
  }
  const options = (node.data as FlowWaitReplyData).options ?? [];
  const idx = matchReply(options, text);
  const handle = idx >= 0 ? `opt:${idx}` : 'any';
  const target = nextOf(flow.graph, node.id, handle);
  await logStep(run.id, node, idx >= 0 ? `reply: ${options[idx]}` : 'reply not matched', text.slice(0, 300));
  if (!target) {
    if (idx >= 0) { await finish(run.id, 'COMPLETED', null); return true; }
    // An unexpected reply: a person should answer it.
    await finish(run.id, 'STOPPED', 'Unexpected reply');
    const lead = await findLead(leadId);
    if (lead) await notifyAssignee(lead, 'Customer replied on WhatsApp', `${lead.name} · ${lead.code} wrote: "${text.slice(0, 300)}" (flow "${flow.name}")`).catch(() => undefined);
    return true;
  }
  await sql`update wa_flow_runs set status = 'ACTIVE', current_node_id = ${target}, next_run_at = now(), locked_until = null where id = ${run.id}::uuid`;
  await advance(run.id, { depth: 0, replying: true });
  return true;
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
