/**
 * "Test on my phone" (build-docs/features/whatsapp-nurture-v2.md): one
 * WhatsApp flow, start to finish, on the admin's own number, now.
 *
 * Used by the admin button (POST /admin/sales/flows/:id/test-run) and by
 * scripts/flow-test.ts, so a test needs no developer.
 *
 * What is real: every message is a real WhatsApp message (sales mode live),
 * sent by the engine's own advance(), recorded and logged on the run like any
 * other; button taps from the phone go through the normal inbound path.
 * What a test changes:
 *  - waits are skipped (logged "test: wait skipped"), and messages go as if
 *    the customer were replying: no send windows, quiet hours or caps;
 *  - a wait-for-reply step waits up to replyWaitSeconds for a real reply from
 *    the phone, then follows its "no reply" output;
 *  - `facts` pick the branches (account type, where they came from, a demo,
 *    drafts), and `vars` fill the trigger's {{variables}} (date, time, plan...);
 *  - the run is never moved to another lead's or flow's runs: only this run is
 *    touched, so the jobs worker and real customers are not affected.
 * The phone's lead is used (phones are unique). A number that is not a lead
 * becomes a new lead "Flow test" (no "new lead" automations). The admin
 * confirms the number is theirs: their yes to tips is recorded (admin_test).
 */
import type { FlowGraph, FlowNodeType, FlowSettings } from '@lexdraft/types';
import { BadRequestError, ConflictError, NotFoundError } from '../../lib/errors';
import { logger } from '../../logger';
import { normalizePhone } from '../phone-otp.service';
import { advance, stopRun, stopStagesOf } from './flows.engine';
import { addActivity, findLead, sqlOrThrow, type LeadRow } from './leads.repo';
import { grantWhatsappConsent, readSettings, type Vars } from './messaging';
import { checkDeliveries, type DeliveryCheck } from './delivery';

export const TEST_REF_PREFIX = 'test:';

export interface FlowTestFacts {
  accountType?: 'advocate' | 'chambers' | 'firm' | 'student' | null;
  channel?: string | null;
  topic?: string | null;
  hasDemo?: boolean;
  drafts?: number;
  draftsSincePaid?: number;
}

export interface FlowTestInput {
  phone: string;
  facts?: FlowTestFacts;
  vars?: Vars;
  /** How long a wait-for-reply step waits for a tap from the phone (0-300 s). */
  replyWaitSeconds?: number;
  /** Pause between messages so they arrive in order (1-30 s). */
  gapSeconds?: number;
  /** After the last step, wait this long and ask WhatsApp what it delivered (0-60 s, default 15; 0 = skip). */
  deliveryWaitSeconds?: number;
}

export interface FlowTestStart { runId: string; leadId: string; leadCode: string; leadCreated: boolean }
export interface FlowTestResult extends FlowTestStart { status: string; reason: string | null; sent: number; delivery: DeliveryCheck | null; steps: Array<{ type: string; outcome: string; detail: string | null }> }

/** Sample values for the trigger variables (the same as Templates → Send test). */
export const TEST_VARS: Vars = { date: 'Mon, 5 Jan', time: '11:00 am', plan_name: 'Advocate', amount: '824.82' };

const MAX_PASSES = 80;
const MAX_TEST_MS = 20 * 60_000;
const ENDED = new Set(['COMPLETED', 'STOPPED', 'FAILED']);
const clamp = (v: number | undefined, lo: number, hi: number, dflt: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(Math.max(v, lo), hi) : dflt);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** The `extra` the engine's conditions read (it wins over the lead's own facts). */
export function factsToExtra(f: FlowTestFacts = {}): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (f.accountType !== undefined) out.accountType = f.accountType;
  if (f.channel !== undefined) out.channel = f.channel;
  if (f.topic !== undefined) out.topic = f.topic;
  if (f.hasDemo !== undefined) out.hasDemo = f.hasDemo ? 'yes' : 'no';
  if (f.drafts !== undefined) out.drafts = f.drafts;
  if (f.draftsSincePaid !== undefined) out.draftsSincePaid = f.draftsSincePaid;
  return out;
}

async function leadForPhone(phone: string, actorId: string | null): Promise<{ lead: LeadRow; created: boolean }> {
  const sql = sqlOrThrow();
  const [found] = await sql<{ id: string }[]>`select id from crm_leads where phone = ${phone}`;
  if (found) return { lead: (await findLead(found.id))!, created: false };
  // Straight insert: a test lead must not run the "new lead" automations (tasks, alerts, flows).
  const [row] = await sql<{ id: string }[]>`
    insert into crm_leads (name, phone, source, temperature, note)
    values ('Flow test', ${phone}, 'MANUAL', 'COLD', 'Made by "Test on my phone". Safe to delete.')
    on conflict (phone) do nothing returning id`;
  const id = row?.id ?? (await sql<{ id: string }[]>`select id from crm_leads where phone = ${phone}`)[0]!.id;
  if (row) await addActivity(id, { type: 'SYSTEM', userId: actorId, title: 'Test lead made by "Test on my phone"' });
  return { lead: (await findLead(id))!, created: !!row };
}

/**
 * Checks, records the yes to tips, and starts the test run (its Start step
 * only). The caller then drives it with driveFlowTest.
 */
export async function beginFlowTest(flowId: string, input: FlowTestInput, actor: { id: string | null; email?: string | null }): Promise<FlowTestStart & { graph: FlowGraph }> {
  const sql = sqlOrThrow();
  const [flow] = await sql<{ id: string; name: string; graph: FlowGraph; settings: Partial<FlowSettings> }[]>`select id, name, graph, settings from wa_flows where id = ${flowId}::uuid`;
  if (!flow) throw new NotFoundError('Flow not found');
  const start = flow.graph.nodes.find((n) => n.type === 'start');
  if (!start) throw new BadRequestError('This flow has no Start step.');
  if ((await readSettings()).sendMode !== 'live') throw new BadRequestError('Sales messages are in test mode (not sent). Go live on the Templates page first.');
  const phone = normalizePhone(input.phone);
  const { lead, created } = await leadForPhone(phone, actor.id);
  if (!lead.message_opt_in) throw new BadRequestError('This number sent STOP ALL. Switch WhatsApp messages back on for its lead first.');
  if (stopStagesOf(flow).includes(lead.stage)) {
    throw new BadRequestError(`The lead for this number is at ${lead.stage}, where this flow stops. Use another number, or move the lead.`);
  }
  // A real (not test) run of this flow on this lead: never interfere with it.
  const live = await sql<{ id: string; ref_key: string }[]>`
    select id, ref_key from wa_flow_runs where flow_id = ${flow.id}::uuid and lead_id = ${lead.id}::uuid and status in ('ACTIVE', 'WAITING_REPLY')`;
  const real = live.find((r) => !r.ref_key.startsWith(TEST_REF_PREFIX));
  if (real) throw new ConflictError('This number is in this flow for real. Stop that run first, or test with another number.');
  for (const r of live) await stopRun(r.id, 'Replaced by a new test');
  // The admin confirmed the number is theirs: their yes to tips (also clears an earlier "Stop promotions").
  if (!lead.whatsapp_consent_at || lead.marketing_opt_out_at) {
    await grantWhatsappConsent(lead, 'admin_test', { log: !!lead.user_id, wasi: { method: 'other', note: `DifAi admin test by ${actor.email ?? 'admin'}` } });
  }
  // next_run_at far ahead: the jobs worker never picks a test run up; only the test drives it.
  const [run] = await sql<{ id: string }[]>`
    insert into wa_flow_runs (flow_id, lead_id, ref_key, current_node_id, next_run_at)
    values (${flow.id}::uuid, ${lead.id}::uuid, ${`${TEST_REF_PREFIX}${actor.id ?? 'script'}:${Date.now()}`}, ${start.id}, now() + interval '30 days')
    returning id`;
  await addActivity(lead.id, { type: 'SYSTEM', userId: actor.id, title: `Test of flow "${flow.name}" started` });
  return { runId: run!.id, leadId: lead.id, leadCode: lead.code, leadCreated: created, graph: flow.graph };
}

async function logTestStep(runId: string, nodeId: string, type: FlowNodeType, outcome: string, detail: string | null = null) {
  const sql = sqlOrThrow();
  await sql`insert into wa_flow_steps (run_id, node_id, node_type, outcome, detail) values (${runId}::uuid, ${nodeId}, ${type}, ${outcome}, ${detail})`;
}

/** Runs the test run to its end (or the 20-minute limit). Never touches another run. */
export async function driveFlowTest(runId: string, graph: FlowGraph, input: FlowTestInput, onProgress?: (line: string) => void): Promise<{ status: string; reason: string | null; delivery?: DeliveryCheck | null }> {
  const sql = sqlOrThrow();
  const extra = factsToExtra(input.facts);
  const vars = { ...TEST_VARS, ...(input.vars ?? {}) };
  const replyWaitMs = clamp(input.replyWaitSeconds, 0, 300, 90) * 1000;
  const gapMs = clamp(input.gapSeconds, 1, 30, 5) * 1000;
  const startedAt = Date.now();
  const typeOf = (id: string | null) => graph.nodes.find((n) => n.id === id)?.type ?? null;
  const say = (line: string) => { try { onProgress?.(line); } catch { /* progress only */ } };
  const state = async () => (await sql<{ status: string; current_node_id: string | null; stop_reason: string | null }[]>`
    select status, current_node_id, stop_reason from wa_flow_runs where id = ${runId}::uuid`)[0]!;
  const lastStep = async () => (await sql<{ node_id: string; node_type: FlowNodeType; outcome: string }[]>`
    select node_id, node_type, outcome from wa_flow_steps where run_id = ${runId}::uuid order by created_at desc, id desc limit 1`)[0] ?? null;
  const sentCount = async () => (await sql<{ n: number }[]>`select count(*)::int as n from crm_messages where flow_run_id = ${runId}::uuid and direction = 'OUT'`)[0]!.n;

  try {
    let first = true;
    for (let pass = 0; pass < MAX_PASSES; pass++) {
      if (Date.now() - startedAt > MAX_TEST_MS) { await stopRun(runId, 'Test stopped: it ran for 20 minutes'); break; }
      let s = await state();
      if (ENDED.has(s.status)) break;

      if (s.status === 'WAITING_REPLY') {
        say(`Waiting up to ${Math.round(replyWaitMs / 1000)} s for a reply from the phone…`);
        const until = Date.now() + replyWaitMs;
        while (Date.now() < until) {
          await sleep(3000);
          s = await state();
          if (s.status !== 'WAITING_REPLY') break;
        }
        if (s.status === 'WAITING_REPLY') {
          // Same as the jobs worker's reply timeout, for this run only.
          const node = graph.nodes.find((n) => n.id === s.current_node_id);
          const target = node ? graph.edges.find((e) => e.source === node.id && e.sourceHandle === 'timeout')?.target ?? null : null;
          if (node) await logTestStep(runId, node.id, node.type, 'test: no reply, took "no reply"');
          if (!target) {
            await sql`update wa_flow_runs set status = 'COMPLETED', stop_reason = 'No reply (test)', ended_at = now(), next_run_at = null, locked_until = null
              where id = ${runId}::uuid and status = 'WAITING_REPLY'`;
            break;
          }
          await sql`update wa_flow_runs set status = 'ACTIVE', current_node_id = ${target}, next_run_at = now() + interval '30 days', locked_until = null
            where id = ${runId}::uuid and status = 'WAITING_REPLY'`;
        } else {
          say('Reply received.');
        }
        continue;
      }

      // ACTIVE: run steps until the next wait, as if the customer were replying (no windows, quiet hours or caps).
      const before = await sentCount();
      await advance(runId, { depth: 0, replying: true, extra, vars: first ? vars : undefined });
      first = false;
      const after = await sentCount();
      if (after > before) say(`${after} message${after === 1 ? '' : 's'} sent so far.`);
      s = await state();
      if (ENDED.has(s.status)) break;
      if (s.status === 'ACTIVE') {
        const last = await lastStep();
        if (last?.node_type === 'manual') { await stopRun(runId, 'Test stopped at a manual step (a person sends it)'); break; }
        if (last?.node_type === 'wait' || last?.outcome.startsWith('held')) {
          await logTestStep(runId, last.node_id, last.node_type, 'test: wait skipped');
          await sql`update wa_flow_runs set next_run_at = now() + interval '30 days' where id = ${runId}::uuid and status = 'ACTIVE'`;
        } else if (typeOf(s.current_node_id) === null) {
          await stopRun(runId, 'Test stopped: the next step is missing');
          break;
        }
      }
      if (after > before) await sleep(gapMs);
    }
    const s = await state();
    if (!ENDED.has(s.status)) await stopRun(runId, 'Test stopped: too many steps');
    // What WhatsApp really delivered (Meta can refuse a message Wasi accepted): logged on the run.
    let delivery: DeliveryCheck | null = null;
    const deliveryWaitMs = clamp(input.deliveryWaitSeconds, 0, 60, 15) * 1000;
    if (deliveryWaitMs && (await sentCount()) > 0) {
      say(`Asking WhatsApp in ${Math.round(deliveryWaitMs / 1000)} s which messages were delivered…`);
      await sleep(deliveryWaitMs);
      delivery = await checkDeliveries({ runId }).catch(() => null);
    }
    if (!ENDED.has(s.status)) return { status: 'STOPPED', reason: 'Test stopped: too many steps', delivery };
    return { status: s.status, reason: s.stop_reason, delivery };
  } catch (err) {
    logger.error({ err, runId }, 'sales: flow test failed');
    await stopRun(runId, `Test stopped: ${err instanceof Error ? err.message : String(err)}`.slice(0, 300)).catch(() => undefined);
    return { status: 'STOPPED', reason: err instanceof Error ? err.message : String(err) };
  }
}

/** Script use: begin, drive to the end, and report. */
export async function runFlowTest(flowId: string, input: FlowTestInput, actor: { id: string | null; email?: string | null }, onProgress?: (line: string) => void): Promise<FlowTestResult> {
  const sql = sqlOrThrow();
  const { graph, ...begun } = await beginFlowTest(flowId, input, actor);
  const end = await driveFlowTest(begun.runId, graph, input, onProgress);
  const steps = await sql<{ node_type: string; outcome: string; detail: string | null }[]>`
    select node_type, outcome, detail from wa_flow_steps where run_id = ${begun.runId}::uuid order by created_at, id`;
  const [c] = await sql<{ n: number }[]>`select count(*)::int as n from crm_messages where flow_run_id = ${begun.runId}::uuid and direction = 'OUT' and status in ('SENT', 'DELIVERED', 'READ')`;
  const n = c?.n ?? 0;
  return { ...begun, ...end, delivery: end.delivery ?? null, sent: n, steps: steps.map((r) => ({ type: r.node_type, outcome: r.outcome, detail: r.detail })) };
}

/** Admin button: starts the test and lets it run in the background; the run's steps show under "Leads in this flow". */
export async function startFlowTestInBackground(flowId: string, input: FlowTestInput, actor: { id: string; email: string }): Promise<FlowTestStart> {
  const { graph, ...begun } = await beginFlowTest(flowId, input, actor);
  void driveFlowTest(begun.runId, graph, input).catch((err) => logger.error({ err, runId: begun.runId }, 'sales: flow test failed'));
  return begun;
}
