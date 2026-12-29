/**
 * Validation for automation rules and WhatsApp flows (build-docs/features/sales-pipeline.md).
 */
import { z } from 'zod';
import type { FlowGraph, FlowNode, SalesTrigger } from '@lexdraft/types';
import { STAGE_KEYS } from './stages';
import { CONDITION_FIELDS, TEMPERATURES, TRIGGERS, TRIGGER_KEYS, EVENT_TRIGGERS } from './rules';

const title = z.string().trim().min(2).max(120);

export const conditionSchema = z
  .object({
    field: z.string(),
    op: z.enum(['eq', 'neq', 'gte', 'lte', 'in']),
    value: z.union([z.string(), z.number(), z.array(z.string()).min(1)]),
  })
  .superRefine((c, ctx) => {
    const f = Object.prototype.hasOwnProperty.call(CONDITION_FIELDS, c.field) ? CONDITION_FIELDS[c.field]! : null;
    const values = Array.isArray(c.value) ? c.value : [c.value];
    const ok =
      f &&
      (f.options
        ? ['eq', 'neq', 'in'].includes(c.op) && (c.op === 'in') === Array.isArray(c.value) && values.every((v) => f.options!.includes(String(v)))
        : ['eq', 'gte', 'lte'].includes(c.op) && typeof c.value === 'number');
    if (!ok) ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'This condition is not valid' });
  });

export const actionSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('SEND_MESSAGE'), templateKey: z.string().min(1) }),
  z.object({ type: z.literal('CREATE_TASK'), title, dueInHours: z.number().min(0).max(720), priority: z.enum(['LOW', 'NORMAL', 'HIGH']).optional() }),
  z.object({ type: z.literal('NOTIFY_ASSIGNEE'), title }),
  z.object({ type: z.literal('NOTIFY_MANAGERS'), title }),
  z.object({ type: z.literal('SET_FOLLOW_UP'), inHours: z.number().min(0).max(2160) }),
  z.object({ type: z.literal('SET_WHATSAPP_CONSENT'), granted: z.boolean(), source: z.string().trim().min(2).max(40) }),
]);

export const flowActionSchema = z.union([
  actionSchema,
  z.object({ type: z.literal('SET_TEMPERATURE'), temperature: z.enum(TEMPERATURES as [string, ...string[]]) }),
  z.object({ type: z.literal('SET_STAGE'), stage: z.enum(STAGE_KEYS) }),
]);

export const ruleSchema = z
  .object({
    name: z.string().trim().min(3).max(100),
    description: z.string().trim().max(300).nullable().default(null),
    trigger: z.enum(TRIGGER_KEYS),
    conditions: z.array(conditionSchema).max(10).default([]),
    actions: z.array(actionSchema).min(1, 'Add at least one action').max(10),
    delayMinutes: z.number().int().min(0).max(43_200).default(0),
    active: z.boolean().default(true),
  })
  .refine((r) => TRIGGERS[r.trigger].kind === 'event' || r.delayMinutes >= 5, { path: ['delayMinutes'], message: 'Use at least 5 minutes' });

// ---- flows ---------------------------------------------------------------

export const MAX_STEPS_PER_PASS = 25;
export const MAX_BUTTONS = 3;
export const MAX_BUTTON_LENGTH = 20;

const position = z.object({ x: z.number().finite(), y: z.number().finite() });
const id = z.string().min(1).max(64);

const nodeSchema = z.discriminatedUnion('type', [
  z.object({ id, type: z.literal('start'), position, data: z.object({
    trigger: z.union([z.enum(EVENT_TRIGGERS as [SalesTrigger, ...SalesTrigger[]]), z.literal('KEYWORD'), z.literal('MANUAL')]),
    keyword: z.string().trim().max(40).optional(),
    conditions: z.array(conditionSchema).max(10).default([]),
  }) }),
  z.object({ id, type: z.literal('message'), position, data: z.object({
    templateKey: z.string().max(60).nullish(),
    text: z.string().max(1024).nullish(),
    buttons: z.array(z.string().trim().min(1).max(MAX_BUTTON_LENGTH)).max(MAX_BUTTONS).default([]),
    // Nurture v2: send window (lib/sales/send-window.ts) and what a message that can't go does.
    window: z.enum(['instant', 'evening', 'utility']).optional(),
    onSendFail: z.enum(['stop', 'skip']).optional(),
  }) }),
  z.object({ id, type: z.literal('manual'), position, data: z.object({
    title: z.string().trim().min(2).max(120),
    templateKey: z.string().max(60).nullish(),
    text: z.string().max(1024).nullish(),
    timeoutMinutes: z.number().int().min(60).max(60 * 24 * 30),
  }) }),
  z.object({ id, type: z.literal('wait'), position, data: z.object({ minutes: z.number().int().min(1).max(60 * 24 * 60) }) }),
  z.object({ id, type: z.literal('wait_reply'), position, data: z.object({
    options: z.array(z.string().trim().min(1).max(MAX_BUTTON_LENGTH)).max(10).default([]),
    timeoutMinutes: z.number().int().min(5).max(60 * 24 * 30),
  }) }),
  z.object({ id, type: z.literal('condition'), position, data: z.object({ conditions: z.array(conditionSchema).min(1).max(10) }) }),
  z.object({ id, type: z.literal('action'), position, data: z.object({ actions: z.array(flowActionSchema).min(1).max(10) }) }),
  z.object({ id, type: z.literal('end'), position, data: z.object({}).passthrough().default({}) }),
]);

const edgeSchema = z.object({ id, source: id, target: id, sourceHandle: z.string().max(20).nullish() });

/** Shape only: a draft may be unfinished. */
export const graphSchema = z.object({ nodes: z.array(nodeSchema).max(200), edges: z.array(edgeSchema).max(400) });

export const flowSettingsSchema = z.object({
  stopStages: z.array(z.enum(STAGE_KEYS)).default(['WON', 'LOST', 'DISQUALIFIED']),
  // Nurture v2 (flows.engine.ts): one flow of a group per lead, a reply pauses, triggers that stop the flow.
  exclusiveGroup: z.string().trim().min(1).max(40).optional(),
  priority: z.number().int().min(0).max(100).optional(),
  pauseOnReplyHours: z.number().min(1).max(24 * 30).optional(),
  stopOnTriggers: z.array(z.enum(TRIGGER_KEYS)).max(10).optional(),
});

/** The outputs a step offers: what each edge's sourceHandle may be. */
export function handlesOf(node: Pick<FlowNode, 'type' | 'data'>): string[] {
  switch (node.type) {
    case 'end': return [];
    case 'condition': return ['yes', 'no'];
    case 'manual': return ['next', 'timeout'];
    case 'wait_reply': return [...(node.data as { options: string[] }).options.map((_o, i) => `opt:${i}`), 'any', 'timeout'];
    default: return ['next'];
  }
}

/**
 * Problems that stop a flow being switched on (a draft may have them).
 * `templateKeys` are the active message templates. `wasiStatus` (optional):
 * each template's Meta review state (crm_message_templates.wasi_status); a
 * message step whose template was sent to Meta and is not approved is flagged.
 * Null = never submitted from DifAi (older templates approved in Wasi itself).
 */
export function flowProblems(graph: FlowGraph, templateKeys: Set<string>, wasiStatus?: ReadonlyMap<string, string | null>): string[] {
  const problems: string[] = [];
  const byId = new Map(graph.nodes.map((n) => [n.id, n]));
  const starts = graph.nodes.filter((n) => n.type === 'start');
  if (starts.length !== 1) problems.push(starts.length ? 'Use only one Start step.' : 'Add a Start step.');
  if (byId.size !== graph.nodes.length) problems.push('Two steps have the same id.');

  const seen = new Set<string>();
  for (const e of graph.edges) {
    const from = byId.get(e.source);
    if (!from || !byId.has(e.target)) { problems.push('A connection points to a step that no longer exists.'); continue; }
    const handle = e.sourceHandle ?? 'next';
    if (!handlesOf(from).includes(handle)) problems.push(`A connection leaves "${label(from)}" from an output it does not have.`);
    const key = `${e.source}|${handle}`;
    if (seen.has(key)) problems.push(`"${label(from)}" has two connections from the same output.`);
    seen.add(key);
  }

  for (const n of graph.nodes) {
    const d = n.data as Record<string, unknown>;
    if (n.type === 'start') {
      if (d.trigger === 'KEYWORD' && !String(d.keyword ?? '').trim()) problems.push('The Start step needs the keyword the customer sends.');
      if (!graph.edges.some((e) => e.source === n.id)) problems.push('Connect the Start step to the first step.');
    }
    if (n.type === 'message') {
      const key = String(d.templateKey ?? '').trim();
      const text = String(d.text ?? '').trim();
      if (!key && !text) problems.push('A Message step has no template or text.');
      if (key && !templateKeys.has(key)) problems.push(`A Message step uses the template "${key}", which does not exist or is switched off.`);
      const status = key ? wasiStatus?.get(key) : null;
      if (key && templateKeys.has(key) && status && status !== 'approved') {
        problems.push(`A Message step uses the template "${key}", which Meta has not approved (${status}).`);
      }
    }
    if (n.type === 'manual') {
      const key = String(d.templateKey ?? '').trim();
      if (!key && !String(d.text ?? '').trim()) problems.push('A Manual step has no template or text.');
      if (key && !templateKeys.has(key)) problems.push(`A Manual step uses the template "${key}", which does not exist or is switched off.`);
    }
    if (n.type === 'wait_reply' && !graph.edges.some((e) => e.source === n.id)) problems.push('Connect at least one output of each Wait-for-reply step.');
  }

  // Every step must be reachable from Start.
  if (starts.length === 1) {
    const reach = new Set<string>([starts[0]!.id]);
    const stack = [starts[0]!.id];
    while (stack.length) {
      const cur = stack.pop()!;
      for (const e of graph.edges) if (e.source === cur && !reach.has(e.target)) { reach.add(e.target); stack.push(e.target); }
    }
    const lost = graph.nodes.filter((n) => !reach.has(n.id));
    if (lost.length) problems.push(`${lost.length} step${lost.length > 1 ? 's are' : ' is'} not connected to the Start step.`);
  }

  // A loop must pass a step that waits, or a run could message the customer endlessly.
  if (hasLoopWithoutWait(graph)) problems.push('A loop must include a Wait, Wait-for-reply or Manual step.');
  return [...new Set(problems)];
}

function label(n: FlowNode) {
  return ({ start: 'Start', message: 'Message', manual: 'Manual step', wait: 'Wait', wait_reply: 'Wait for reply', condition: 'Condition', action: 'Action', end: 'End' } as const)[n.type];
}

/** A cycle through steps that never wait. */
export function hasLoopWithoutWait(graph: FlowGraph): boolean {
  // A Manual step waits for a person, so it counts as a wait.
  const waits = new Set(graph.nodes.filter((n) => n.type === 'wait' || n.type === 'wait_reply' || n.type === 'manual').map((n) => n.id));
  const next = new Map<string, string[]>();
  for (const e of graph.edges) if (!waits.has(e.source) && !waits.has(e.target)) next.set(e.source, [...(next.get(e.source) ?? []), e.target]);
  const state = new Map<string, 1 | 2>();
  const visit = (id: string): boolean => {
    state.set(id, 1);
    for (const t of next.get(id) ?? []) {
      if (state.get(t) === 1) return true;
      if (!state.has(t) && visit(t)) return true;
    }
    state.set(id, 2);
    return false;
  };
  return graph.nodes.some((n) => !waits.has(n.id) && !state.has(n.id) && visit(n.id));
}
