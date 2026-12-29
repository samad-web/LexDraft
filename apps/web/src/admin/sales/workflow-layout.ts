// Pure helpers for the Wireflow node editor (n8n style): where nodes go on the
// canvas, which icon each node shows, and the nodes a rule is drawn as.
// No React, so they are easy to test.
import type { IconName } from '@lexdraft/ui';
import type {
  AutomationRuleInput, FlowAction, FlowManualData, FlowMessageData, FlowNodeData, FlowNodeType, FlowStartData, SalesTrigger,
} from '@lexdraft/types';

/** Distance between node columns and rows. Node tiles are 92 px, labels sit under them. */
export const COL_W = 270;
export const ROW_H = 190;

export interface XY { x: number; y: number }
interface LinkLike { source: string; target: string; sourceHandle?: string | null }

/** Icon for a trigger (a rule's WHEN, a flow's Start). */
export function triggerIcon(trigger: SalesTrigger | 'KEYWORD' | 'MANUAL'): IconName {
  switch (trigger) {
    case 'LEAD_CREATED': return 'user';
    case 'STAGE_CHANGED': return 'leads';
    case 'TEMPERATURE_CHANGED': return 'sparkle';
    case 'MESSAGE_RECEIVED': return 'inbox';
    case 'KEYWORD': return 'chat';
    case 'APPOINTMENT_BOOKED': return 'calendar';
    case 'APPOINTMENT_REMINDER': return 'bell';
    case 'NO_RESPONSE': return 'limitation';
    case 'MANUAL': return 'clients';
    case 'SIGNED_UP': return 'user';
    case 'CHECKOUT_STARTED': return 'sparkle';
    case 'DEMO_MISSED': return 'calendar';
  }
}

export function actionIcon(type: FlowAction['type']): IconName {
  switch (type) {
    case 'SEND_MESSAGE': return 'chat';
    case 'CREATE_TASK': return 'tasks';
    case 'NOTIFY_ASSIGNEE': return 'bell';
    case 'NOTIFY_MANAGERS': return 'members';
    case 'SET_FOLLOW_UP': return 'calendar';
    case 'SET_TEMPERATURE': return 'sparkle';
    case 'SET_STAGE': return 'leads';
    case 'SET_WHATSAPP_CONSENT': return 'chat';
  }
}

export function stepIcon(type: FlowNodeType, data: FlowNodeData): IconName {
  switch (type) {
    case 'start': return triggerIcon((data as FlowStartData).trigger ?? 'MANUAL');
    case 'message': return 'chat';
    case 'manual': return 'user';
    case 'wait': return 'limitation';
    case 'wait_reply': return 'inbox';
    case 'condition': return 'swap';
    case 'action': return 'flag';
    case 'end': return 'check';
  }
}

/** Something on a step that must be fixed before the flow can go on (the server checks the rest). */
export function stepProblem(type: FlowNodeType, data: FlowNodeData, templateKeys: Set<string>): string | null {
  if (type === 'start') {
    const d = data as FlowStartData;
    if (d.trigger === 'KEYWORD' && !String(d.keyword ?? '').trim()) return 'Type the keyword the customer sends';
  }
  if (type === 'message') {
    const d = data as FlowMessageData;
    const key = String(d.templateKey ?? '').trim();
    if (!key && !String(d.text ?? '').trim()) return 'Choose a template or write the message';
    if (key && !templateKeys.has(key)) return 'This template does not exist or is switched off';
  }
  if (type === 'manual') {
    const d = data as FlowManualData;
    const key = String(d.templateKey ?? '').trim();
    if (!key && !String(d.text ?? '').trim()) return 'Choose a template or write the message to send';
    if (key && !templateKeys.has(key)) return 'This template does not exist or is switched off';
  }
  return null;
}

/**
 * Left-to-right layout: each node goes one column right of the furthest step
 * that leads to it (longest path from the start, loops ignored), so lines run
 * left to right. The nodes in a column are centred on the rows of the steps
 * that lead to them, in output order. Steps not reached from the start go in
 * one last column.
 */
export function tidyLayout(nodeIds: string[], edges: LinkLike[], startId?: string, handleOrder?: (source: string, handle: string) => number): Map<string, XY> {
  const ids = new Set(nodeIds);
  const out = new Map<string, LinkLike[]>();
  for (const e of edges) if (ids.has(e.source) && ids.has(e.target)) out.set(e.source, [...(out.get(e.source) ?? []), e]);
  const order = (e: LinkLike) => handleOrder?.(e.source, e.sourceHandle ?? 'next') ?? 0;
  for (const list of out.values()) list.sort((a, b) => order(a) - order(b));

  // Depth-first from the start: what it reaches, and which connections loop back.
  const root = startId && ids.has(startId) ? startId : nodeIds[0];
  const reached = new Set<string>();
  const back = new Set<LinkLike>();
  const onPath = new Set<string>();
  const visit = (id: string) => {
    reached.add(id);
    onPath.add(id);
    for (const e of out.get(id) ?? []) {
      if (onPath.has(e.target)) back.add(e);
      else if (!reached.has(e.target)) visit(e.target);
    }
    onPath.delete(id);
  };
  if (root) visit(root);

  // Longest path over the forward connections (in topological order).
  const forward = edges.filter((e) => reached.has(e.source) && reached.has(e.target) && !back.has(e) && ids.has(e.target));
  const inDeg = new Map<string, number>([...reached].map((id) => [id, 0]));
  for (const e of forward) inDeg.set(e.target, (inDeg.get(e.target) ?? 0) + 1);
  const depth = new Map<string, number>();
  const rank = new Map<string, number>(); // which output of the parent leads here, for sorting
  const queue = [...reached].filter((id) => inDeg.get(id) === 0);
  for (const id of queue) depth.set(id, 0);
  while (queue.length) {
    const cur = queue.shift()!;
    (out.get(cur) ?? []).filter((e) => forward.includes(e)).forEach((e, i) => {
      const d = depth.get(cur)! + 1;
      if (!depth.has(e.target) || d > depth.get(e.target)!) { depth.set(e.target, d); rank.set(e.target, i); }
      inDeg.set(e.target, inDeg.get(e.target)! - 1);
      if (inDeg.get(e.target) === 0) queue.push(e.target);
    });
  }
  const maxDepth = Math.max(0, ...depth.values());
  const columns: string[][] = [];
  for (const id of nodeIds) {
    const d = depth.has(id) ? depth.get(id)! : maxDepth + 1;
    (columns[d] ??= []).push(id);
  }

  const preds = new Map<string, string[]>();
  for (const e of forward) preds.set(e.target, [...(preds.get(e.target) ?? []), e.source]);
  const pos = new Map<string, XY>();
  // The row a node wants: the average row of every step that leads to it.
  const wanted = (id: string) => {
    const rows = (preds.get(id) ?? []).map((p) => pos.get(p)?.y).filter((y): y is number => y !== undefined);
    return rows.length ? rows.reduce((a, b) => a + b, 0) / rows.length : 0;
  };
  columns.forEach((col, d) => {
    if (!col) return;
    // Sort by the row it wants, then by which output of its parent leads here.
    const key = (id: string) => wanted(id) * 1000 + (rank.get(id) ?? 0);
    const sorted = d > maxDepth ? col : [...col].sort((a, b) => key(a) - key(b));
    // Centre the column on the rows its nodes want, so the main path stays straight.
    const parentRows = sorted.map(wanted);
    const centre = parentRows.length ? parentRows.reduce((a, b) => a + b, 0) / parentRows.length : 0;
    sorted.forEach((id, i) => {
      pos.set(id, { x: d * COL_W, y: Math.round(centre + (i - (sorted.length - 1) / 2) * ROW_H) });
    });
  });
  return pos;
}

/** Whether the saved positions already read left to right (most connections go right). */
export function readsLeftToRight(positions: Map<string, XY>, edges: LinkLike[]): boolean {
  let right = 0, total = 0;
  for (const e of edges) {
    const a = positions.get(e.source), b = positions.get(e.target);
    if (!a || !b) continue;
    total++;
    if (b.x - a.x > 60) right++;
  }
  return total === 0 || right / total >= 0.7;
}

/**
 * Where a node added after `source` goes: one column right, on the row of the
 * output it hangs from, moved down until it does not sit on another node.
 */
export function placeAfter(source: XY, outputIndex: number, outputCount: number, taken: XY[]): XY {
  const spread = outputCount > 1 ? (outputIndex - (outputCount - 1) / 2) * ROW_H : 0;
  const p = { x: source.x + COL_W, y: Math.round(source.y + spread) };
  const clash = (q: XY) => taken.some((t) => Math.abs(t.x - q.x) < COL_W * 0.6 && Math.abs(t.y - q.y) < ROW_H * 0.6);
  while (clash(p)) p.y += ROW_H;
  return p;
}

// ---- rules as nodes -------------------------------------------------------------

export type RuleNodeKind = 'trigger' | 'filter' | 'action';
export interface RuleNodeSpec { id: string; kind: RuleNodeKind; index?: number; position: XY }

/**
 * A rule is a straight line: WHEN (trigger) → ONLY IF (conditions) → each action
 * in order. The node ids are stable: 'trigger', 'filter', 'action-<i>'.
 */
export function ruleNodes(rule: Pick<AutomationRuleInput, 'actions'>): RuleNodeSpec[] {
  return [
    { id: 'trigger', kind: 'trigger', position: { x: 0, y: 0 } },
    { id: 'filter', kind: 'filter', position: { x: COL_W, y: 0 } },
    ...rule.actions.map((_a, i) => ({ id: `action-${i}`, kind: 'action' as const, index: i, position: { x: (i + 2) * COL_W, y: 0 } })),
  ];
}

export function ruleEdges(rule: Pick<AutomationRuleInput, 'actions'>): Array<{ id: string; source: string; target: string }> {
  const ids = ruleNodes(rule).map((n) => n.id);
  return ids.slice(1).map((id, i) => ({ id: `${ids[i]}->${id}`, source: ids[i]!, target: id }));
}

/** Moves action `from` one place earlier or later. */
export function moveAction<T>(actions: T[], from: number, by: -1 | 1): T[] {
  const to = from + by;
  if (to < 0 || to >= actions.length) return actions;
  const next = [...actions];
  [next[from], next[to]] = [next[to]!, next[from]!];
  return next;
}
