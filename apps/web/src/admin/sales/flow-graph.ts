// Pure helpers for the WhatsApp flow editor: step outputs (handle ids), blank
// steps, step summaries in words, and keeping connections valid as steps change.
// Handle ids must match the API: 'next'; 'yes' / 'no' for a check;
// 'opt:<i>' / 'any' / 'timeout' for wait-for-reply.
import type {
  FlowActionData, FlowConditionData, FlowEdge, FlowManualData, FlowMessageData, FlowNode, FlowNodeData, FlowNodeType, FlowStartData,
  FlowWaitData, FlowWaitReplyData, SalesMeta, SalesTemplate,
} from '@lexdraft/types';
import { blankAction, conditionFor, describeAction, describeCondition, duration } from './describe';

export const STEP_LABEL: Record<FlowNodeType, string> = {
  start: 'Start', message: 'Send message', manual: 'Manual step', wait: 'Wait', wait_reply: 'Wait for reply', condition: 'Check', action: 'Do something', end: 'End',
};

/** Steps the palette offers (one Start per flow, made with the flow). */
export const PALETTE: FlowNodeType[] = ['message', 'manual', 'wait', 'wait_reply', 'condition', 'action', 'end'];

export const MAX_BUTTONS = 3;
export const MAX_BUTTON_LENGTH = 20;

export interface StepOutput { id: string; label: string }

/** The outputs of a step, in order. */
export function outputsOf(type: FlowNodeType, data: FlowNodeData): StepOutput[] {
  switch (type) {
    case 'end': return [];
    case 'condition': return [{ id: 'yes', label: 'Yes' }, { id: 'no', label: 'No' }];
    case 'manual': return [{ id: 'next', label: 'Done' }, { id: 'timeout', label: 'Not done in time' }];
    case 'wait_reply': {
      const options = (data as FlowWaitReplyData).options ?? [];
      return [...options.map((o, i) => ({ id: `opt:${i}`, label: o || `Option ${i + 1}` })), { id: 'any', label: 'Any other reply' }, { id: 'timeout', label: 'No reply' }];
    }
    default: return [{ id: 'next', label: '' }];
  }
}

/** A new step's starting data, valid for the server's shape checks. */
export function blankStep(type: FlowNodeType, meta: SalesMeta, templates: SalesTemplate[]): FlowNodeData {
  switch (type) {
    case 'start': return { trigger: 'MANUAL', conditions: [] } satisfies FlowStartData;
    case 'message': return { templateKey: templates.find((t) => t.active)?.key ?? null, text: null, buttons: [] } satisfies FlowMessageData;
    case 'manual': return { title: 'Send this on WhatsApp', templateKey: templates.find((t) => t.active)?.key ?? null, text: null, timeoutMinutes: 1440 } satisfies FlowManualData;
    case 'wait': return { minutes: 1440 } satisfies FlowWaitData;
    case 'wait_reply': return { options: [], timeoutMinutes: 1440 } satisfies FlowWaitReplyData;
    case 'condition': return { conditions: [conditionFor(meta, meta.conditionFields[0]?.key ?? 'stage')] } satisfies FlowConditionData;
    case 'action': return { actions: [blankAction('CREATE_TASK', templates)] } satisfies FlowActionData;
    case 'end': return {};
  }
}

/** A short id not used yet: message-1, message-2... */
export function newStepId(type: FlowNodeType, taken: Iterable<string>): string {
  const used = new Set(taken);
  for (let i = 1; ; i++) {
    const id = `${type.replace('_', '-')}-${i}`;
    if (!used.has(id)) return id;
  }
}

/** One or two lines about what a step does, shown on the canvas. */
export function summarizeStep(node: Pick<FlowNode, 'type' | 'data'>, meta: SalesMeta | undefined, templates: SalesTemplate[]): string {
  switch (node.type) {
    case 'start': {
      const d = node.data as FlowStartData;
      const when = d.trigger === 'MANUAL' ? 'Started by hand'
        : d.trigger === 'KEYWORD' ? `They send “${d.keyword || '…'}”`
        : meta?.triggers.find((t) => t.key === d.trigger)?.label ?? d.trigger;
      return d.conditions?.length ? `${when} · if ${d.conditions.map((c) => describeCondition(meta, c)).join(' and ')}` : when;
    }
    case 'message': {
      const d = node.data as FlowMessageData;
      const what = d.templateKey ? `“${templates.find((t) => t.key === d.templateKey)?.name ?? d.templateKey}”` : d.text ? d.text : 'No message yet';
      return d.buttons?.length ? `${what} · buttons: ${d.buttons.join(', ')}` : what;
    }
    case 'manual': {
      const d = node.data as FlowManualData;
      const what = d.templateKey ? `“${templates.find((t) => t.key === d.templateKey)?.name ?? d.templateKey}”` : d.text || 'No message yet';
      return `${d.title || 'A person sends it'} · ${what} · waits up to ${duration(d.timeoutMinutes || 0)}`;
    }
    case 'wait': return duration((node.data as FlowWaitData).minutes || 0);
    case 'wait_reply': return `Up to ${duration((node.data as FlowWaitReplyData).timeoutMinutes || 0)}`;
    case 'condition': return ((node.data as FlowConditionData).conditions ?? []).map((c) => describeCondition(meta, c)).join(' and ') || 'No check yet';
    case 'action': return ((node.data as FlowActionData).actions ?? []).map((a) => describeAction(a, meta, templates)).join(' · ') || 'Nothing yet';
    case 'end': return 'The flow ends';
  }
}

/** Connections left after a step's outputs change: drops those from outputs it no longer has. */
export function keepValidEdges(edges: FlowEdge[], nodes: Array<Pick<FlowNode, 'id' | 'type' | 'data'>>): FlowEdge[] {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  return edges.filter((e) => {
    const from = byId.get(e.source);
    if (!from || !byId.has(e.target)) return false;
    return outputsOf(from.type, from.data).some((o) => o.id === (e.sourceHandle ?? 'next'));
  });
}

/** Removing reply option `index` shifts the later options' connections down by one. */
export function removeOptionEdges(edges: FlowEdge[], nodeId: string, index: number): FlowEdge[] {
  return edges.flatMap((e) => {
    if (e.source !== nodeId || !e.sourceHandle?.startsWith('opt:')) return [e];
    const i = Number(e.sourceHandle.slice(4));
    if (i === index) return [];
    return [i > index ? { ...e, sourceHandle: `opt:${i - 1}` } : e];
  });
}

/** One connection per output: a new one from the same output replaces the old. */
export function connect(edges: FlowEdge[], c: { source: string; target: string; sourceHandle: string | null }): FlowEdge[] {
  if (c.source === c.target) return edges;
  const handle = c.sourceHandle ?? 'next';
  const rest = edges.filter((e) => !(e.source === c.source && (e.sourceHandle ?? 'next') === handle));
  const id = `e-${c.source}-${handle}-${c.target}`.replace(/[^a-zA-Z0-9:_-]/g, '').slice(0, 64);
  return [...rest, { id, source: c.source, target: c.target, sourceHandle: handle }];
}
