/**
 * Nurture v2 seed flows (whatsapp-nurture-v2.md): every graph passes the
 * activation checks of lib/sales/schema.ts, uses only templates that exist,
 * and has the brief's settings and send windows.
 */
import { describe, expect, it } from 'vitest';
import type { FlowGraph, FlowMessageData, FlowWaitReplyData } from '@lexdraft/types';
import { flowProblems, graphSchema, hasLoopWithoutWait } from '../../lib/sales/schema';
import { CONDITION_FIELDS, TRIGGERS } from '../../lib/sales/rules';
import { DEFAULT_TEMPLATES } from '../sales/defaults';
import { V1_KEYS_USED_BY_V2, V2_FLOWS } from '../sales/defaults-v2';
import { V2_KEYS, v2Template } from '../sales/templates-v2';
import { buildWasiBody } from '../sales/wasi-templates.service';
import { parseArgs, line } from '../../scripts/nurture-v2-submit';

const flow = (seedKey: string) => V2_FLOWS.find((f) => f.seedKey === seedKey)!;
const messages = (g: FlowGraph) => g.nodes.filter((n) => n.type === 'message').map((n) => ({ id: n.id, ...(n.data as FlowMessageData) }));
const keysOf = (g: FlowGraph) => messages(g).map((m) => m.templateKey!);
const next = (g: FlowGraph, from: string, handle = 'next') => g.edges.find((e) => e.source === from && (e.sourceHandle ?? 'next') === handle)?.target;
const node = (g: FlowGraph, id: string) => g.nodes.find((n) => n.id === id)!;
/** The nodes reached from `from` by following `next` (stops at a branch). */
function chain(g: FlowGraph, from: string): string[] {
  const out: string[] = [];
  let cur: string | undefined = from;
  while (cur && out.length < 50) { out.push(cur); cur = next(g, cur); }
  return out;
}
const allowedKeys = new Set([...V2_KEYS, ...V1_KEYS_USED_BY_V2]);

describe('v2 flows', () => {
  it('five flows with unique seed keys and names', () => {
    expect(V2_FLOWS.map((f) => f.seedKey)).toEqual(['v2_signup', 'v2_checkout', 'v2_demo_missed', 'v2_demo_done', 'v2_paid']);
    expect(new Set(V2_FLOWS.map((f) => f.name)).size).toBe(5);
  });

  it.each(V2_FLOWS.map((f) => [f.seedKey, f] as const))('%s passes the activation checks (flowProblems, no loop without a wait)', (_k, f) => {
    expect(flowProblems(f.graph, allowedKeys)).toEqual([]);
    expect(hasLoopWithoutWait(f.graph)).toBe(false);
  });

  it('every template key exists in V2_TEMPLATES, or is the v1 paid_day7', () => {
    const used = V2_FLOWS.flatMap((f) => keysOf(f.graph));
    for (const k of used) expect(allowedKeys.has(k), k).toBe(true);
    expect(DEFAULT_TEMPLATES.some((t) => t.key === 'paid_day7')).toBe(true);
    expect(used).toContain('paid_day7');
  });

  it('every message step skips on a failed send and has a window', () => {
    for (const f of V2_FLOWS) {
      for (const m of messages(f.graph)) {
        expect(m.onSendFail, `${f.seedKey}/${m.id}`).toBe('skip');
        expect(['instant', 'evening', 'utility'], `${f.seedKey}/${m.id}`).toContain(m.window);
        expect(m.buttons).toEqual([]);
      }
    }
  });

  it('utility templates go in the utility window, and only they do', () => {
    for (const f of V2_FLOWS) {
      for (const m of messages(f.graph)) {
        const t = v2Template(m.templateKey!);
        if (!t) continue; // paid_day7 (v1, marketing)
        expect(m.window === 'utility', `${f.seedKey}/${m.templateKey}`).toBe(t.category === 'UTILITY');
      }
    }
  });

  it('a reply step offers exactly the quick replies of the template before it (minus Stop promotions)', () => {
    for (const f of V2_FLOWS) {
      for (const r of f.graph.nodes.filter((n) => n.type === 'wait_reply')) {
        const before = f.graph.edges.find((e) => e.target === r.id)!.source;
        const key = (node(f.graph, before).data as FlowMessageData).templateKey!;
        const t = v2Template(key);
        const qrs = (t?.buttons ?? []).filter((b) => b.type === 'QUICK_REPLY' && b.text !== 'Stop promotions').map((b) => b.text);
        expect((r.data as FlowWaitReplyData).options, `${f.seedKey}/${r.id}`).toEqual(qrs);
      }
    }
  });

  it('settings: nurture group, priorities, stop stages, pause on reply, stop on demo booking', () => {
    expect(flow('v2_signup').settings).toEqual({ stopStages: ['WON', 'LOST', 'DISQUALIFIED'], exclusiveGroup: 'nurture', pauseOnReplyHours: 72, priority: 6, stopOnTriggers: ['APPOINTMENT_BOOKED'] });
    expect(flow('v2_checkout').settings).toEqual({ stopStages: ['WON', 'LOST', 'DISQUALIFIED'] });
    expect(flow('v2_demo_missed').settings).toEqual({ stopStages: ['WON', 'LOST', 'DISQUALIFIED'], exclusiveGroup: 'nurture', pauseOnReplyHours: 72, priority: 5, stopOnTriggers: ['APPOINTMENT_BOOKED'] });
    expect(flow('v2_demo_done').settings).toEqual({ stopStages: ['WON', 'LOST', 'DISQUALIFIED'], exclusiveGroup: 'nurture', pauseOnReplyHours: 72, priority: 3 });
    expect(flow('v2_paid').settings).toEqual({ stopStages: ['LOST', 'DISQUALIFIED'], exclusiveGroup: 'nurture', pauseOnReplyHours: 72, priority: 1 });
  });

  it('sign-up: 30 min settle, students and demo-bookers branch off, day 0 by channel/topic, then the not-paid days and tips', () => {
    const g = flow('v2_signup').graph;
    expect(node(g, 'start').data).toEqual({ trigger: 'SIGNED_UP', conditions: [] });
    expect(node(g, 'w0').data).toEqual({ minutes: 30 });
    expect(next(g, 'isStudent', 'yes')).toBe('student');
    expect((node(g, 'student').data as FlowMessageData)).toMatchObject({ templateKey: 'student_day0_v2', window: 'instant' });
    expect(node(g, next(g, 'hasDemo', 'yes')!).type).toBe('end');
    expect(next(g, 'isMeta', 'yes')).toBe('openMeta');
    expect(next(g, 'isS138', 'yes')).toBe('openS138');
    expect(next(g, 'isS138', 'no')).toBe('d0');
    expect(chain(g, 'w2').map((id) => (node(g, id).data as { templateKey?: string; minutes?: number }).templateKey ?? (node(g, id).data as { minutes?: number }).minutes))
      .toEqual([2880, 'notpaid_day2', 2880, undefined]); // ends at the chambers/firm/solo condition
    expect([next(g, 'isChambers', 'yes'), next(g, 'isFirm', 'yes'), next(g, 'isFirm', 'no')]).toEqual(['d4c', 'd4f', 'd4']);
    expect(keysOf(g)).toEqual(expect.arrayContaining(['notpaid_day4_chambers', 'notpaid_day4_firm', 'notpaid_day4_solo', 'notpaid_day7', 'notpaid_day10', 'tip_s138_dates', 'tip_cnr', 'tip_week_ahead']));
    const r7 = node(g, 'r7').data as FlowWaitReplyData;
    expect(r7.timeoutMinutes).toBe(3 * 1440);
    // Every reason -> notify + HIGH 4 h task -> end; the two new reasons have their task texts.
    const tasks = r7.options.map((_o, i) => (node(g, next(g, 'r7', `opt:${i}`)!).data as { actions: Array<{ type: string; title: string; dueInHours?: number; priority?: string }> }).actions);
    for (const a of tasks) {
      expect(a.map((x) => x.type)).toEqual(['NOTIFY_ASSIGNEE', 'CREATE_TASK']);
      expect(a[1]).toMatchObject({ dueInHours: 4, priority: 'HIGH' });
    }
    expect(tasks[3]![1]!.title).toBe('Answer the data question (owner-approved facts only)');
    expect(tasks[4]![1]!.title).toBe('Help finish the payment');
    expect(node(g, next(g, 'r7', 'any')!).type).toBe('action');
    expect(chain(g, next(g, 'r7', 'timeout')!).map((id) => (node(g, id).data as { templateKey?: string; minutes?: number }).templateKey ?? (node(g, id).data as { minutes?: number }).minutes ?? node(g, id).type))
      .toEqual(['notpaid_day10', 11 * 1440, 'tip_s138_dates', 28 * 1440, 'tip_cnr', 14 * 1440, 'tip_week_ahead', 'end']);
  });

  it('checkout: 2 hours, then payment_pending (utility)', () => {
    const g = flow('v2_checkout').graph;
    expect(chain(g, 'start').map((id) => node(g, id).type)).toEqual(['start', 'wait', 'message', 'end']);
    expect(node(g, 'start').data).toMatchObject({ trigger: 'CHECKOUT_STARTED' });
    expect(node(g, 'w2h').data).toEqual({ minutes: 120 });
  });

  it('demo missed: utility, 2 d short (evening), 5 d keep-open (utility) with Keep / Close tasks', () => {
    const g = flow('v2_demo_missed').graph;
    expect(node(g, 'start').data).toMatchObject({ trigger: 'DEMO_MISSED' });
    expect(keysOf(g)).toEqual(['demo_missed', 'demo_missed_short', 'demo_keep_open']);
    const keep = node(g, next(g, 'r7', 'opt:0')!).data as { actions: Array<{ title: string; dueInHours: number }> };
    const close = node(g, next(g, 'r7', 'opt:1')!).data as { actions: Array<{ title: string }> };
    expect(keep.actions).toEqual([expect.objectContaining({ type: 'CREATE_TASK', title: 'Call to rebook the demo', dueInHours: 4 })]);
    expect(close.actions).toEqual([expect.objectContaining({ type: 'CREATE_TASK', title: 'Close the demo request (lead said close it)' })]);
    expect(node(g, next(g, 'r7', 'timeout')!).type).toBe('end');
  });

  it('demo done: stage DEMO_DONE, 1 h, then day 0 / 2 / 5 and the reasons', () => {
    const g = flow('v2_demo_done').graph;
    expect(node(g, 'start').data).toEqual({ trigger: 'STAGE_CHANGED', conditions: [{ field: 'stage', op: 'eq', value: 'DEMO_DONE' }] });
    expect(keysOf(g)).toEqual(['demo_done_day0', 'demo_done_day2', 'demo_done_day5']);
    // An admin marks the demo done (maybe late on a Sunday): day 0 waits for the evening window.
    expect((node(g, 'd0').data as FlowMessageData).window).toBe('evening');
    expect((node(g, 'r5').data as FlowWaitReplyData).options).toHaveLength(5);
  });

  it('paid: WON and not a student, 3 h, first-draft branch, plan branch, no-draft call task, day 7 feedback', () => {
    const g = flow('v2_paid').graph;
    expect(node(g, 'start').data).toEqual({ trigger: 'STAGE_CHANGED', conditions: [{ field: 'stage', op: 'eq', value: 'WON' }, { field: 'accountType', op: 'neq', value: 'student' }] });
    expect(node(g, 'hasDraft').data).toEqual({ conditions: [{ field: 'drafts', op: 'gte', value: 1 }] });
    expect(node(g, 'draftSincePaid').data).toEqual({ conditions: [{ field: 'draftsSincePaid', op: 'gte', value: 1 }] });
    expect(next(g, 'p3n')).toBe('p3nTask');
    expect(node(g, 'p3nTask').data).toEqual({ actions: [{ type: 'CREATE_TASK', title: 'Call paid user with no draft yet', dueInHours: 4, priority: 'HIGH' }] });
    expect(node(g, next(g, 'r7', 'any')!).data).toEqual({ actions: [{ type: 'NOTIFY_ASSIGNEE', title: 'Feedback from a paying customer' }] });
  });

  // The full shape check needs the engine branch (SIGNED_UP / CHECKOUT_STARTED /
  // DEMO_MISSED triggers and the channel / topic / hasDemo / drafts fields in
  // rules.ts). It runs as soon as those are merged.
  const engineReady = ['SIGNED_UP', 'CHECKOUT_STARTED', 'DEMO_MISSED'].every((t) => t in TRIGGERS)
    && ['channel', 'topic', 'hasDemo', 'drafts', 'draftsSincePaid'].every((f) => f in CONDITION_FIELDS);
  it.skipIf(!engineReady).each(V2_FLOWS.map((f) => [f.seedKey, f] as const))('%s parses with graphSchema (needs the engine fields)', (_k, f) => {
    const r = graphSchema.safeParse(f.graph);
    expect(r.success ? [] : r.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`)).toEqual([]);
  });
});

describe('every v2 template builds a Wasi body', () => {
  it('names are difai_<key> and unique', () => {
    const names = [...V2_KEYS].map((k) => buildWasiBody(v2Template(k)!).name);
    expect(new Set(names).size).toBe(names.length);
    for (const k of V2_KEYS) expect(buildWasiBody(v2Template(k)!).name).toBe(`difai_${k}`);
  });
});

describe('nurture-v2-submit CLI arguments', () => {
  it('parses the options', () => {
    expect(parseArgs([])).toEqual({ dryRun: false, status: false, force: false, keys: null, help: false });
    expect(parseArgs(['--dry-run', '--keys', 'a, b', '--force'])).toEqual({ dryRun: true, status: false, force: true, keys: ['a', 'b'], help: false });
    expect(parseArgs(['--keys=x', '--status']).keys).toEqual(['x']);
    expect(() => parseArgs(['--nope'])).toThrow(/Unknown option/);
  });
  it('prints one line per template, pipes and new lines made safe', () => {
    expect(line(['k', 'difai_k', 'pending', null, 'a|b', 'x\ny'])).toBe('k | difai_k | pending | - | a/b | x y');
  });
});
