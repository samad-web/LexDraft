/**
 * Manual step of a WhatsApp flow (build-docs/features/sales-pipeline.md,
 * "Manual step"): a person sends the message from their own phone.
 *
 * When a run reaches the step, it makes one MANUAL_MESSAGE task for the lead's
 * owner (nobody assigned: every admin is told) with the message filled in, and
 * waits until the task is done or the step's time is up. Kept apart from
 * flows.engine.ts so the engine only gains one `case`.
 */
import type { FlowManualData, FlowNode } from '@lexdraft/types';
import { db } from '../../db/client';
import { fillTemplate } from '../../lib/sales/follow-up';
import { addActivity, sqlOrThrow, type LeadRow } from './leads.repo';
import { leadVars, notifyAssignee } from './messaging';

export type ManualOutcome =
  | { kind: 'wait'; nextRunAt: Date; detail: string }
  | { kind: 'go'; handle: 'next' | 'timeout'; detail: string };

interface OpenTask { id: string; done: boolean }

/**
 * Decides what a run on a Manual step does now. `dueAt` is the run's
 * next_run_at when this pass started (the step's deadline once the task exists).
 */
export async function runManualStep(
  run: { id: string; next_run_at: Date | null },
  node: Pick<FlowNode, 'id' | 'data'>,
  lead: LeadRow,
  flowName: string,
  now = new Date(),
): Promise<ManualOutcome> {
  const sql = sqlOrThrow();
  const d = node.data as FlowManualData;
  const [task] = await sql<OpenTask[]>`
    select id, done from crm_tasks
    where flow_run_id = ${run.id}::uuid and flow_node_id = ${node.id} and flow_resumed_at is null
    order by created_at desc limit 1`;

  if (!task) {
    let source = d.text ?? '';
    if (d.templateKey) {
      const [t] = await sql<{ body: string }[]>`select body from crm_message_templates where key = ${d.templateKey}`;
      source = t?.body ?? source;
    }
    const { text, missing } = fillTemplate(source, await leadVars(lead));
    const title = `${d.title} · ${lead.name}`.slice(0, 200);
    await sql`
      insert into crm_tasks (lead_id, assigned_to_id, title, due_at, priority, kind, message, flow_run_id, flow_node_id)
      values (${lead.id}::uuid, ${lead.assigned_to_id}, ${title}, ${now}, 'HIGH', 'MANUAL_MESSAGE', ${text || null}, ${run.id}::uuid, ${node.id})`;
    await notifyAssignee(lead, 'Send a WhatsApp message by hand', `${lead.name} · ${lead.code}: ${d.title} (flow "${flowName}")${missing.length ? `. Fill in ${missing.join(', ')} before sending.` : ''}`)
      .catch(() => undefined);
    return { kind: 'wait', nextRunAt: new Date(now.getTime() + d.timeoutMinutes * 60_000), detail: 'task made for a person' };
  }

  if (task.done) {
    await sql`update crm_tasks set flow_resumed_at = now() where id = ${task.id}::uuid`;
    return { kind: 'go', handle: 'next', detail: 'sent by a person' };
  }
  // Not done: carry on only once the step's time is up.
  if (run.next_run_at && run.next_run_at.getTime() > now.getTime()) {
    return { kind: 'wait', nextRunAt: run.next_run_at, detail: 'still waiting for a person' };
  }
  await sql`update crm_tasks set flow_resumed_at = now() where id = ${task.id}::uuid`;
  return { kind: 'go', handle: 'timeout', detail: 'not done in time' };
}

/**
 * A Manual-step task was marked done: log the message on the timeline and wake
 * the run, if it is still waiting for this task. Returns the run id to advance.
 */
export async function manualTaskDone(taskId: string, actorId: string | null): Promise<string | null> {
  const sql = db();
  if (!sql) return null;
  const [t] = await sql<{ lead_id: string | null; message: string | null; flow_run_id: string | null; flow_node_id: string | null; flow_resumed_at: Date | null; kind: string }[]>`
    select lead_id, message, flow_run_id, flow_node_id, flow_resumed_at, kind from crm_tasks where id = ${taskId}::uuid`;
  if (!t || t.kind !== 'MANUAL_MESSAGE') return null;
  if (t.lead_id) {
    await sql`update crm_leads set last_contact_at = now() where id = ${t.lead_id}::uuid`;
    await addActivity(t.lead_id, { type: 'MESSAGE', userId: actorId, title: 'WhatsApp sent from a phone (flow manual step)', body: t.message });
  }
  if (!t.flow_run_id || t.flow_resumed_at) return null;
  const [run] = await sql<{ id: string }[]>`
    update wa_flow_runs set next_run_at = now()
    where id = ${t.flow_run_id}::uuid and status = 'ACTIVE' and current_node_id = ${t.flow_node_id}
    returning id`;
  return run?.id ?? null;
}
