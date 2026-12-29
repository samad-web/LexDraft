// The sales wireflow (build-docs/features/sales-pipeline.md): the whole
// automation system as one left-to-right node diagram, in the n8n style.
//
//   Sources (webhooks, triggers, the scheduler) -> Pipeline (moveStage)
//   -> Events -> Rules and flows -> Actions -> Outputs
//
// Built from the live rules and flows, so the picture is always what runs.
// Pure: no React, no fetching. The view only draws what this returns.
import type { IconName } from '@lexdraft/ui';
import type {
  AutomationRule, FlowAction, FlowActionData, FlowMessageData, FlowStartData, SalesMeta, SalesTemplate, SalesTrigger, WaFlow,
} from '@lexdraft/types';
import { describeCondition } from './describe';

export type WireKind = 'source' | 'pipeline' | 'event' | 'rule' | 'flow' | 'action' | 'output';

export interface WireNodeData {
  kind: WireKind;
  title: string;
  subtitle?: string;
  /** Small label on the card: Webhook, Trigger, Schedule, Event, Rule, Flow... */
  badge: string;
  icon: IconName;
  /** Rules and flows: switched on or off. Off nodes and their wires are drawn faint. */
  on: boolean;
  lines?: string[];
  /** Where a click goes. */
  href?: string;
  /** Sources have no input; outputs have no output. */
  inputs: boolean;
  outputs: boolean;
}

export interface WireNode { id: string; position: { x: number; y: number }; data: WireNodeData }
export interface WireEdge {
  id: string;
  source: string;
  target: string;
  label?: string;
  /** Live wiring (system, or an active rule / flow). */
  on: boolean;
  /** Goes back to an earlier column (an action that fires the pipeline again). */
  loop?: boolean;
}
export interface Wireflow { nodes: WireNode[]; edges: WireEdge[] }

export const COLUMN_X: Record<WireKind, number> = {
  source: 0, pipeline: 370, event: 740, flow: 1110, rule: 1470, action: 1840, output: 2200,
};
export const NODE_WIDTH = 250;
const GAP = 22;

/** Height a card needs, so columns can be stacked without overlap. */
export const nodeHeight = (d: Pick<WireNodeData, 'subtitle' | 'lines'>) => 62 + (d.subtitle ? 16 : 0) + (d.lines?.length ?? 0) * 16;

type Built = Omit<WireNode, 'position'>;

const SOURCES: Array<Built> = [
  { id: 'src:signup', data: { kind: 'source', badge: 'Trigger', icon: 'user', title: 'Sign-up', subtitle: 'DifAi app · new account owner', on: true, inputs: false, outputs: true } },
  { id: 'src:plan', data: { kind: 'source', badge: 'Trigger', icon: 'key', title: 'Plan chosen', subtitle: 'Onboarding', on: true, inputs: false, outputs: true } },
  { id: 'src:payment', data: { kind: 'source', badge: 'Webhook', icon: 'invoices', title: 'Payment received', subtitle: 'Razorpay webhook', on: true, inputs: false, outputs: true } },
  { id: 'src:demo', data: { kind: 'source', badge: 'Trigger', icon: 'calendar', title: 'Demo booked', subtitle: 'Demo booking form', on: true, inputs: false, outputs: true } },
  { id: 'src:demo-status', data: { kind: 'source', badge: 'Trigger', icon: 'check', title: 'Demo done', subtitle: 'Admin · Demo requests', on: true, inputs: false, outputs: true } },
  {
    id: 'src:whatsapp', data: {
      kind: 'source', badge: 'Webhook', icon: 'chat', title: 'WhatsApp message in', subtitle: 'Wasi webhook', on: true, inputs: false, outputs: true,
      lines: ['STOP ends every run, START opts back in', 'Replies continue a waiting flow'],
    },
  },
  { id: 'src:team', data: { kind: 'source', badge: 'Manual', icon: 'edit', title: 'Sales team', subtitle: 'Pipeline board', on: true, inputs: false, outputs: true } },
  {
    id: 'src:scheduler', data: {
      kind: 'source', badge: 'Schedule', icon: 'diary', title: 'Every 5 minutes', subtitle: 'Scheduler', on: true, inputs: false, outputs: true,
      lines: ['Continues flow waits and timeouts', 'No messages 21:00 to 09:00'],
    },
  },
];

const ACTION_ICON: Record<FlowAction['type'], IconName> = {
  SEND_MESSAGE: 'chat', CREATE_TASK: 'tasks', NOTIFY_ASSIGNEE: 'bell', NOTIFY_MANAGERS: 'bell',
  SET_FOLLOW_UP: 'calendar', SET_TEMPERATURE: 'sun', SET_STAGE: 'swap',
};
const ACTION_ORDER: FlowAction['type'][] = ['SEND_MESSAGE', 'CREATE_TASK', 'NOTIFY_ASSIGNEE', 'NOTIFY_MANAGERS', 'SET_FOLLOW_UP', 'SET_TEMPERATURE', 'SET_STAGE'];

/** Which output an action feeds. Stage and temperature loop back instead. */
const ACTION_OUTPUT: Partial<Record<FlowAction['type'], string>> = {
  SEND_MESSAGE: 'out:whatsapp', CREATE_TASK: 'out:tasks', NOTIFY_ASSIGNEE: 'out:team', NOTIFY_MANAGERS: 'out:team', SET_FOLLOW_UP: 'out:lead',
};

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const chunk = <T,>(list: T[], size: number): T[][] => Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, (i + 1) * size));

export function buildWireflow(input: {
  meta: SalesMeta;
  rules: AutomationRule[];
  flows: WaFlow[];
  templates: SalesTemplate[];
  sendMode?: 'simulated' | 'live';
}): Wireflow {
  const { meta, rules, flows, templates } = input;
  const nodes: Built[] = [...SOURCES];
  const edges: WireEdge[] = [];
  const edge = (source: string, target: string, on: boolean, label?: string, loop?: boolean) => {
    const id = `${source}->${target}${label ? `:${label}` : ''}`;
    const prev = edges.find((e) => e.id === id);
    if (prev) { prev.on = prev.on || on; return; }
    edges.push({ id, source, target, on, ...(label ? { label } : {}), ...(loop ? { loop } : {}) });
  };
  const templateName = (key: string) => templates.find((t) => t.key === key)?.name ?? key;
  const ev = (t: SalesTrigger) => `ev:${t}`;

  // ---- pipeline -------------------------------------------------------------
  const open = meta.stages.filter((s) => s.kind === 'open').map((s) => s.label);
  const closed = meta.stages.filter((s) => s.kind === 'won' || s.kind === 'lost').map((s) => s.label);
  nodes.push({
    id: 'pipeline',
    data: {
      kind: 'pipeline', badge: 'Pipeline', icon: 'leads', title: 'Pipeline', subtitle: 'moveStage: the only writer of a stage', on: true,
      inputs: true, outputs: true, href: '/admin/sales',
      lines: [
        ...chunk(open, 3).map((part, i, all) => part.join(' → ') + (i < all.length - 1 ? ' →' : '')),
        closed.length ? `then ${closed.join(' or ')}` : '',
      ].filter(Boolean),
    },
  });

  // ---- events (one per trigger) ---------------------------------------------
  const rulesOn = (t: SalesTrigger) => rules.filter((r) => r.trigger === t);
  const startOf = (f: WaFlow) => f.graph.nodes.find((n) => n.type === 'start')?.data as FlowStartData | undefined;
  const flowsOn = (t: SalesTrigger) => flows.filter((f) => {
    const s = startOf(f);
    return s && (s.trigger === t || (t === 'MESSAGE_RECEIVED' && s.trigger === 'KEYWORD'));
  });
  for (const t of meta.triggers) {
    const r = rulesOn(t.key).length;
    const f = flowsOn(t.key).length;
    nodes.push({
      id: ev(t.key),
      data: {
        kind: 'event', badge: t.kind === 'schedule' ? 'Schedule' : 'Event', icon: 'flag', title: t.label, on: true, inputs: true, outputs: true,
        subtitle: r || f ? [r ? plural(r, 'rule') : '', f ? plural(f, 'flow') : ''].filter(Boolean).join(' · ') : 'Nothing listens yet',
      },
    });
  }
  const hasEvent = (t: SalesTrigger) => meta.triggers.some((x) => x.key === t);
  const toEvent = (source: string, t: SalesTrigger, label?: string) => { if (hasEvent(t)) edge(source, ev(t), true, label); };

  // ---- system wiring: sources -> pipeline / events -----------------------------
  edge('src:signup', 'pipeline', true, 'New');
  toEvent('src:signup', 'LEAD_CREATED', 'new lead');
  edge('src:plan', 'pipeline', true, 'Plan chosen');
  edge('src:payment', 'pipeline', true, 'Paid');
  edge('src:demo', 'pipeline', true, 'Demo booked');
  toEvent('src:demo', 'APPOINTMENT_BOOKED');
  edge('src:demo-status', 'pipeline', true, 'Demo done');
  toEvent('src:whatsapp', 'LEAD_CREATED', 'new number');
  toEvent('src:whatsapp', 'MESSAGE_RECEIVED');
  edge('src:team', 'pipeline', true, 'drag a card');
  toEvent('src:team', 'LEAD_CREATED', 'add a lead');
  toEvent('src:team', 'TEMPERATURE_CHANGED', 'set temperature');
  toEvent('src:scheduler', 'APPOINTMENT_REMINDER');
  toEvent('src:scheduler', 'NO_RESPONSE');
  toEvent('pipeline', 'STAGE_CHANGED');

  // ---- rules ------------------------------------------------------------------
  const actionsUsed = new Map<FlowAction['type'], boolean>(); // type -> any active user
  const useAction = (from: string, a: FlowAction, on: boolean) => {
    actionsUsed.set(a.type, (actionsUsed.get(a.type) ?? false) || on);
    edge(from, `act:${a.type}`, on, a.type === 'SEND_MESSAGE' ? templateName(a.templateKey) : undefined);
  };
  for (const r of rules) {
    const id = `rule:${r.id}`;
    const when = r.delayMinutes && meta.triggers.find((t) => t.key === r.trigger)?.kind === 'schedule'
      ? `${r.delayMinutes >= 60 ? `${Math.round(r.delayMinutes / 60)} h` : `${r.delayMinutes} min`}` : null;
    nodes.push({
      id,
      data: {
        kind: 'rule', badge: 'Rule', icon: 'sparkle', title: r.name, on: r.active, inputs: true, outputs: true, href: '/admin/sales/automations',
        subtitle: [r.active ? 'On' : 'Off', when, r.runCount ? `ran ${r.runCount}×` : null].filter(Boolean).join(' · '),
        lines: r.conditions.slice(0, 2).map((c) => `If ${describeCondition(meta, c)}`),
      },
    });
    if (hasEvent(r.trigger)) edge(ev(r.trigger), id, r.active);
    for (const a of r.actions) useAction(id, a, r.active);
  }

  // ---- flows ------------------------------------------------------------------
  for (const f of flows) {
    const id = `flow:${f.id}`;
    const start = startOf(f);
    const steps = f.graph.nodes;
    const messages = steps.filter((n) => n.type === 'message').length;
    const waits = steps.filter((n) => n.type === 'wait' || n.type === 'wait_reply').length;
    const running = f.stats.active + f.stats.waiting;
    nodes.push({
      id,
      data: {
        kind: 'flow', badge: 'WhatsApp flow', icon: 'chat', title: f.name, on: f.active, inputs: true, outputs: true, href: `/admin/sales/flows/${f.id}`,
        subtitle: [f.active ? 'On' : 'Off', plural(messages, 'message'), plural(waits, 'wait'), running ? `${running} running` : null].filter(Boolean).join(' · '),
        lines: (start?.conditions ?? []).slice(0, 2).map((c) => `If ${describeCondition(meta, c)}`),
      },
    });
    if (start?.trigger === 'MANUAL') edge('src:team', id, f.active, 'start a flow');
    else if (start?.trigger === 'KEYWORD') { if (hasEvent('MESSAGE_RECEIVED')) edge(ev('MESSAGE_RECEIVED'), id, f.active, `“${start.keyword ?? ''}”`); }
    else if (start && hasEvent(start.trigger)) edge(ev(start.trigger), id, f.active);
    if (steps.some((n) => n.type === 'wait_reply')) edge('src:whatsapp', id, f.active, 'reply');
    // What the flow does: each message step sends; each action step's actions.
    for (const n of steps) {
      if (n.type === 'message') {
        const m = n.data as FlowMessageData;
        actionsUsed.set('SEND_MESSAGE', (actionsUsed.get('SEND_MESSAGE') ?? false) || f.active);
        edge(id, 'act:SEND_MESSAGE', f.active, m.templateKey ? undefined : 'text');
      } else if (n.type === 'action') {
        for (const a of (n.data as FlowActionData).actions) useAction(id, a, f.active);
      }
    }
  }
  // ---- actions and outputs ----------------------------------------------------
  const outputs = new Map<string, boolean>();
  for (const type of ACTION_ORDER) {
    if (!actionsUsed.has(type)) continue;
    const on = actionsUsed.get(type)!;
    nodes.push({
      id: `act:${type}`,
      data: { kind: 'action', badge: 'Action', icon: ACTION_ICON[type], title: meta.actionLabels[type] ?? type, on, inputs: true, outputs: true },
    });
    const out = ACTION_OUTPUT[type];
    if (out) { outputs.set(out, (outputs.get(out) ?? false) || on); edge(`act:${type}`, out, on); }
    if (type === 'SET_STAGE') edge(`act:${type}`, 'pipeline', on, 'again, at most 3 deep', true);
    if (type === 'SET_TEMPERATURE' && hasEvent('TEMPERATURE_CHANGED')) edge(`act:${type}`, ev('TEMPERATURE_CHANGED'), on, 'again, at most 3 deep', true);
  }
  const OUTPUTS: Record<string, Omit<WireNodeData, 'on' | 'kind' | 'badge' | 'inputs' | 'outputs'>> = {
    'out:whatsapp': {
      icon: 'globe', title: 'WhatsApp to the customer',
      subtitle: input.sendMode === 'live' ? 'Wasi · live' : 'Wasi · test mode, saved but not sent',
      lines: ['Skips anyone who sent STOP', 'Outside 24 h only approved templates'],
    },
    'out:tasks': { icon: 'tasks', title: 'Tasks', subtitle: 'Sales · Tasks' },
    'out:team': { icon: 'mail', title: 'Team alerts', subtitle: 'Alerts bell and email' },
    'out:lead': { icon: 'leads', title: 'Lead card', subtitle: 'Next follow-up date' },
  };
  for (const [id, on] of outputs) {
    nodes.push({ id, data: { ...OUTPUTS[id]!, kind: 'output', badge: 'Output', on, inputs: true, outputs: false, href: id === 'out:tasks' ? '/admin/sales/tasks' : undefined } });
  }

  return { nodes: layout(nodes, edges), edges };
}

/** Columns left to right; each column stacked top down and centred on the tallest. */
function layout(nodes: Built[], edges: WireEdge[]): WireNode[] {
  const column = (n: Built) => COLUMN_X[n.data.kind];
  const groups = new Map<number, Built[]>();
  for (const n of nodes) groups.set(column(n), [...(groups.get(column(n)) ?? []), n]);

  // Order rules and flows by the event they hang from, so wires cross less.
  const order = new Map(nodes.map((n, i) => [n.id, i]));
  const parentRank = (n: Built) => {
    const from = edges.filter((e) => e.target === n.id && !e.loop).map((e) => order.get(e.source) ?? 0);
    return from.length ? Math.min(...from) : Number.MAX_SAFE_INTEGER;
  };
  for (const [x, list] of groups) {
    if (x === COLUMN_X.rule || x === COLUMN_X.flow || x === COLUMN_X.action || x === COLUMN_X.output) {
      list.sort((a, b) => parentRank(a) - parentRank(b) || (order.get(a.id)! - order.get(b.id)!));
    }
  }
  const heightOf = (list: Built[]) => list.reduce((h, n) => h + nodeHeight(n.data) + GAP, -GAP);
  const tallest = Math.max(...[...groups.values()].map(heightOf));
  const placed: WireNode[] = [];
  for (const [x, list] of groups) {
    let y = (tallest - heightOf(list)) / 2;
    for (const n of list) {
      placed.push({ ...n, position: { x, y: Math.round(y) } });
      y += nodeHeight(n.data) + GAP;
    }
  }
  return placed;
}
