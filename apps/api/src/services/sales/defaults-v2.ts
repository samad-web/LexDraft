/**
 * Nurture v2 seed (build-docs/features/whatsapp-nurture-v2.md): the 29 v2
 * templates (templates-v2.ts) and the 5 v2 WhatsApp flows.
 *
 * Added once, never overwritten: templates by key, flows by seed_key. Flows
 * start switched OFF; the owner switches each one on after its templates are
 * approved by Meta. The old (v1) templates, rules and flows are left as they are.
 */
import type {
  FlowEdge, FlowGraph, FlowMessageData, FlowNode, FlowNodeData, FlowNodeType, FlowSettings, SalesCondition, SalesTrigger,
} from '@lexdraft/types';
import { db } from '../../db/client';
import { logger } from '../../logger';
import { DEMO_DONE_REASONS, NOTPAID_REASONS, V2_TEMPLATES } from './templates-v2';
import { ensureSalesTeamTemplates } from './templates-sales-team';

export const SEED_V2 = 'v2';
export const SEEDED_V2_KEY = 'sales_seeded_v2';

// ---- flow graph helpers (same layout as defaults.ts) ---------------------------

const MIN = 1;
const HOUR = 60;
const DAY = 1440;

type Builder = { node: (id: string, type: FlowNodeType, data: FlowNodeData, col?: number) => string; edge: (from: string, to: string, handle?: string) => void };

/** Small builder: steps laid out top to bottom, branches side by side. */
function graph(build: (g: Builder) => void): FlowGraph {
  const nodes: FlowNode[] = [];
  const edges: FlowEdge[] = [];
  const rows = new Map<number, number>();
  build({
    node(id, type, data, col = 0) {
      const row = rows.get(col) ?? 0;
      rows.set(col, row + 1);
      nodes.push({ id, type, position: { x: col * 300, y: row * 130 }, data });
      return id;
    },
    edge(from, to, handle = 'next') { edges.push({ id: `${from}-${handle}-${to}`, source: from, target: to, sourceHandle: handle }); },
  });
  return { nodes, edges };
}

/** A message step: never stops the run when it can't go (cap, consent, not approved yet): it is skipped. */
const msg = (templateKey: string, window: NonNullable<FlowMessageData['window']>): FlowMessageData =>
  ({ templateKey, text: null, buttons: [], window, onSendFail: 'skip' });
const wait = (minutes: number) => ({ minutes });
const is = (field: string, value: string | number): SalesCondition => ({ field, op: 'eq', value });
const atLeast = (field: string, value: number): SalesCondition => ({ field, op: 'gte', value });
const start = (trigger: SalesTrigger, conditions: SalesCondition[] = []) => ({ trigger, conditions });
const task = (title: string, dueInHours = 4, priority: 'LOW' | 'NORMAL' | 'HIGH' = 'HIGH') => ({ type: 'CREATE_TASK' as const, title, dueInHours, priority });
const notify = (title: string) => ({ type: 'NOTIFY_ASSIGNEE' as const, title });

/** Task text for each "what is holding you back" answer (v1 day-5 texts + the two new reasons). */
export const NOTPAID_TASKS: Record<(typeof NOTPAID_REASONS)[number], string> = {
  'Not sure it fits': 'Ask for the next document they must draft; say plainly if DifAi can do it',
  'The price': 'Ask how many people are in the office; name the one plan that fits (no discounts)',
  'No time to set up': 'Offer to walk them through one draft on a call',
  'Client data safety': 'Answer the data question (owner-approved facts only)',
  'Payment problem': 'Help finish the payment',
};
export const DEMO_DONE_TASKS: Record<(typeof DEMO_DONE_REASONS)[number], string> = {
  'The price': 'Ask how many people are in the office; name the one plan that fits (no discounts)',
  'Time to set it up': 'Offer to set it up with them on a call',
  'Covers my documents?': 'Ask for the next document they must draft; say plainly if DifAi can do it',
  'Client data safety': 'Answer the data question (owner-approved facts only)',
  'Something else': 'Call and ask what is holding them back',
};

/** wait_reply -> one action + end per option, plus "any" (a reply that matched no option). */
function replyBranches(g: Builder, from: string, prefix: string, items: Array<{ notify?: string; task: { title: string; dueInHours?: number; priority?: 'LOW' | 'NORMAL' | 'HIGH' } }>, any: { notify: string; task: string }) {
  items.forEach((it, i) => {
    const actions = [...(it.notify ? [notify(it.notify)] : []), task(it.task.title, it.task.dueInHours, it.task.priority)];
    g.node(`${prefix}a${i}`, 'action', { actions }, i + 1);
    g.node(`${prefix}e${i}`, 'end', {}, i + 1);
    g.edge(from, `${prefix}a${i}`, `opt:${i}`);
    g.edge(`${prefix}a${i}`, `${prefix}e${i}`);
  });
  const col = items.length + 1;
  g.node(`${prefix}aAny`, 'action', { actions: [notify(any.notify), task(any.task)] }, col);
  g.node(`${prefix}eAny`, 'end', {}, col);
  g.edge(from, `${prefix}aAny`, 'any');
  g.edge(`${prefix}aAny`, `${prefix}eAny`);
}

// ---- the 5 v2 flows --------------------------------------------------------------

export interface SeedFlow {
  seedKey: string;
  name: string;
  description: string;
  settings: FlowSettings;
  graph: FlowGraph;
}

const NURTURE = { exclusiveGroup: 'nurture', pauseOnReplyHours: 72 } as const;
const OPEN_STOPS: FlowSettings['stopStages'] = ['WON', 'LOST', 'DISQUALIFIED'];

export const V2_FLOWS: SeedFlow[] = [
  {
    seedKey: 'v2_signup',
    name: 'v2 Sign-up: first 9 weeks',
    description: 'Account owners who have not paid: day 0 by where they came from, days 2, 4, 7 and 10, then three tips (days 21, 49, 63). Day 7 asks what is in the way; a reply goes to the team. Stops when they pay or book a demo.',
    settings: { stopStages: OPEN_STOPS, ...NURTURE, priority: 6, stopOnTriggers: ['APPOINTMENT_BOOKED'] },
    graph: graph((g) => {
      const { node, edge } = g;
      node('start', 'start', start('SIGNED_UP'));
      node('w0', 'wait', wait(30 * MIN));
      node('isStudent', 'condition', { conditions: [is('accountType', 'student')] });
      node('student', 'message', msg('student_day0_v2', 'instant'), 6);
      node('studentEnd', 'end', {}, 6);
      node('hasDemo', 'condition', { conditions: [is('hasDemo', 'yes')] });
      node('demoEnd', 'end', {}, 5);
      node('isMeta', 'condition', { conditions: [is('channel', 'paid_social')] });
      node('openMeta', 'message', msg('open_meta_v2', 'instant'), 1);
      node('isS138', 'condition', { conditions: [is('topic', 's138')] });
      node('openS138', 'message', msg('open_s138_v2', 'instant'), 2);
      node('d0', 'message', msg('signup_day0_v2', 'instant'));
      node('w2', 'wait', wait(2 * DAY));
      node('d2', 'message', msg('notpaid_day2', 'evening'));
      node('w4', 'wait', wait(2 * DAY));
      node('isChambers', 'condition', { conditions: [is('accountType', 'chambers')] });
      node('isFirm', 'condition', { conditions: [is('accountType', 'firm')] });
      node('d4c', 'message', msg('notpaid_day4_chambers', 'evening'), 1);
      node('d4f', 'message', msg('notpaid_day4_firm', 'evening'), 2);
      node('d4', 'message', msg('notpaid_day4_solo', 'evening'));
      node('w7', 'wait', wait(3 * DAY));
      node('d7', 'message', msg('notpaid_day7', 'evening'));
      node('r7', 'wait_reply', { options: [...NOTPAID_REASONS], timeoutMinutes: 3 * DAY });
      node('d10', 'message', msg('notpaid_day10', 'evening'));
      node('w21', 'wait', wait(11 * DAY));
      node('t21', 'message', msg('tip_s138_dates', 'evening'));
      node('w49', 'wait', wait(28 * DAY));
      node('t49', 'message', msg('tip_cnr', 'evening'));
      node('w63', 'wait', wait(14 * DAY));
      node('t63', 'message', msg('tip_week_ahead', 'evening'));
      node('end', 'end', {});

      edge('start', 'w0'); edge('w0', 'isStudent');
      edge('isStudent', 'student', 'yes'); edge('student', 'studentEnd');
      edge('isStudent', 'hasDemo', 'no');
      edge('hasDemo', 'demoEnd', 'yes'); edge('hasDemo', 'isMeta', 'no');
      edge('isMeta', 'openMeta', 'yes'); edge('isMeta', 'isS138', 'no');
      edge('isS138', 'openS138', 'yes'); edge('isS138', 'd0', 'no');
      edge('openMeta', 'w2'); edge('openS138', 'w2'); edge('d0', 'w2');
      edge('w2', 'd2'); edge('d2', 'w4'); edge('w4', 'isChambers');
      edge('isChambers', 'd4c', 'yes'); edge('isChambers', 'isFirm', 'no');
      edge('isFirm', 'd4f', 'yes'); edge('isFirm', 'd4', 'no');
      edge('d4c', 'w7'); edge('d4f', 'w7'); edge('d4', 'w7');
      edge('w7', 'd7'); edge('d7', 'r7');
      replyBranches(g, 'r7', 'r7', NOTPAID_REASONS.map((r) => ({ notify: `Day 7 reply: ${r.toLowerCase()}`, task: { title: NOTPAID_TASKS[r] } })),
        { notify: 'Day 7: customer replied', task: 'Answer the day 7 reply' });
      edge('r7', 'd10', 'timeout');
      edge('d10', 'w21'); edge('w21', 't21'); edge('t21', 'w49'); edge('w49', 't49'); edge('t49', 'w63'); edge('w63', 't63'); edge('t63', 'end');
    }),
  },
  {
    seedKey: 'v2_checkout',
    name: 'v2 Checkout not finished',
    description: 'Opened checkout and did not pay: one payment reminder after 2 hours (utility). Runs next to the other flows.',
    // Not in the nurture group (it is about their own order). No pause-on-reply:
    // a reply ends the run, so the reminder never arrives days late.
    settings: { stopStages: OPEN_STOPS },
    graph: graph(({ node, edge }) => {
      node('start', 'start', start('CHECKOUT_STARTED'));
      node('w2h', 'wait', wait(2 * HOUR));
      node('pending', 'message', msg('payment_pending', 'utility'));
      node('end', 'end', {});
      edge('start', 'w2h'); edge('w2h', 'pending'); edge('pending', 'end');
    }),
  },
  {
    seedKey: 'v2_demo_missed',
    name: 'v2 Demo missed',
    description: 'A booked demo call nobody answered: same day, day 2, day 7 (keep the request open?). Stops when they book again.',
    settings: { stopStages: OPEN_STOPS, ...NURTURE, priority: 5, stopOnTriggers: ['APPOINTMENT_BOOKED'] },
    graph: graph((g) => {
      const { node, edge } = g;
      node('start', 'start', start('DEMO_MISSED'));
      node('m0', 'message', msg('demo_missed', 'utility'));
      node('w2', 'wait', wait(2 * DAY));
      node('m2', 'message', msg('demo_missed_short', 'evening'));
      node('w7', 'wait', wait(5 * DAY));
      node('m7', 'message', msg('demo_keep_open', 'utility'));
      node('r7', 'wait_reply', { options: ['Keep it open', 'Close it'], timeoutMinutes: 3 * DAY });
      node('end', 'end', {});
      edge('start', 'm0'); edge('m0', 'w2'); edge('w2', 'm2'); edge('m2', 'w7'); edge('w7', 'm7'); edge('m7', 'r7');
      replyBranches(g, 'r7', 'r7', [
        { task: { title: 'Call to rebook the demo', dueInHours: 4 } },
        { task: { title: 'Close the demo request (lead said close it)', dueInHours: 24, priority: 'NORMAL' } },
      ], { notify: 'Missed demo: customer replied', task: 'Answer the missed-demo reply' });
      edge('r7', 'end', 'timeout');
    }),
  },
  {
    seedKey: 'v2_demo_done',
    name: 'v2 Demo done',
    description: 'After the demo call: same evening, day 2 (the three plans), day 5 (what is stopping you; a reply goes to the team).',
    settings: { stopStages: OPEN_STOPS, ...NURTURE, priority: 3 },
    graph: graph((g) => {
      const { node, edge } = g;
      node('start', 'start', start('STAGE_CHANGED', [is('stage', 'DEMO_DONE')]));
      node('w1h', 'wait', wait(1 * HOUR));
      // Started by an admin changing the stage, not by the lead: the evening window, never late on a Sunday.
      node('d0', 'message', msg('demo_done_day0', 'evening'));
      node('w2', 'wait', wait(2 * DAY));
      node('d2', 'message', msg('demo_done_day2', 'evening'));
      node('w5', 'wait', wait(3 * DAY));
      node('d5', 'message', msg('demo_done_day5', 'evening'));
      node('r5', 'wait_reply', { options: [...DEMO_DONE_REASONS], timeoutMinutes: 3 * DAY });
      node('end', 'end', {});
      edge('start', 'w1h'); edge('w1h', 'd0'); edge('d0', 'w2'); edge('w2', 'd2'); edge('d2', 'w5'); edge('w5', 'd5'); edge('d5', 'r5');
      replyBranches(g, 'r5', 'r5', DEMO_DONE_REASONS.map((r) => ({ notify: `After demo: ${r.toLowerCase()}`, task: { title: DEMO_DONE_TASKS[r] } })),
        { notify: 'After demo: customer replied', task: 'Answer the after-demo reply' });
      edge('r5', 'end', 'timeout');
    }),
  },
  {
    seedKey: 'v2_paid',
    name: 'v2 Paid: first week',
    description: 'Starts when a lead pays: day 0 (first draft), day 1 by plan (hearings / invite the team), day 3 (change a draft, or a call if no draft yet), day 7 feedback.',
    settings: { stopStages: ['LOST', 'DISQUALIFIED'], ...NURTURE, priority: 1 },
    graph: graph(({ node, edge }) => {
      node('start', 'start', start('STAGE_CHANGED', [is('stage', 'WON'), { field: 'accountType', op: 'neq', value: 'student' }]));
      node('w3h', 'wait', wait(3 * HOUR));
      node('hasDraft', 'condition', { conditions: [atLeast('drafts', 1)] });
      node('p0d', 'message', msg('paid_first_draft', 'instant'), 1);
      node('p0', 'message', msg('paid_day0_v2', 'instant'));
      node('w1', 'wait', wait(1 * DAY));
      node('isChambers', 'condition', { conditions: [is('accountType', 'chambers')] });
      node('isFirm', 'condition', { conditions: [is('accountType', 'firm')] });
      node('p1c', 'message', msg('paid_day1_chambers_v2', 'evening'), 1);
      node('p1f', 'message', msg('paid_day1_firm_v2', 'evening'), 2);
      node('p1', 'message', msg('paid_day1_v2', 'evening'));
      node('w3', 'wait', wait(2 * DAY));
      node('draftSincePaid', 'condition', { conditions: [atLeast('draftsSincePaid', 1)] });
      node('p3', 'message', msg('paid_day3_v2', 'evening'));
      node('p3n', 'message', msg('paid_no_draft', 'evening'), 1);
      node('p3nTask', 'action', { actions: [task('Call paid user with no draft yet')] }, 1);
      node('w7', 'wait', wait(4 * DAY));
      node('p7', 'message', msg('paid_day7', 'evening'));
      node('r7', 'wait_reply', { options: [], timeoutMinutes: 3 * DAY });
      node('end', 'end', {});
      node('aFeedback', 'action', { actions: [notify('Feedback from a paying customer')] }, 1);
      node('eFeedback', 'end', {}, 1);
      edge('start', 'w3h'); edge('w3h', 'hasDraft');
      edge('hasDraft', 'p0d', 'yes'); edge('hasDraft', 'p0', 'no');
      edge('p0d', 'w1'); edge('p0', 'w1'); edge('w1', 'isChambers');
      edge('isChambers', 'p1c', 'yes'); edge('isChambers', 'isFirm', 'no');
      edge('isFirm', 'p1f', 'yes'); edge('isFirm', 'p1', 'no');
      edge('p1c', 'w3'); edge('p1f', 'w3'); edge('p1', 'w3');
      edge('w3', 'draftSincePaid');
      edge('draftSincePaid', 'p3', 'yes'); edge('draftSincePaid', 'p3n', 'no');
      edge('p3n', 'p3nTask'); edge('p3nTask', 'w7'); edge('p3', 'w7');
      edge('w7', 'p7'); edge('p7', 'r7');
      edge('r7', 'aFeedback', 'any'); edge('aFeedback', 'eFeedback');
      edge('r7', 'end', 'timeout');
    }),
  },
];

/** Template keys the v2 flows send that are not v2 templates (already on Meta from v1). */
export const V1_KEYS_USED_BY_V2 = ['paid_day7'] as const;

// ---- seeding ---------------------------------------------------------------------

let seeded = false;

/**
 * Inserts the v2 templates and flows once. Safe to call often and from
 * parallel workers: one transaction claims platform_settings 'sales_seeded_v2'
 * (a second worker waits on that row, then finds it claimed); every insert is
 * also ON CONFLICT DO NOTHING, so an existing template or flow is never touched.
 */
export async function ensureDefaultsV2(): Promise<void> {
  if (seeded) return;
  const sql = db();
  if (!sql) return;
  try {
    await sql.begin(async (tx) => {
      const [claimed] = await tx`insert into platform_settings (key, value) values (${SEEDED_V2_KEY}, ${tx.json({ at: new Date().toISOString(), templates: V2_TEMPLATES.length, flows: V2_FLOWS.length } as never)})
        on conflict (key) do nothing returning key`;
      if (!claimed) return;
      // Every v2 template is already submitted to Meta through Wasi under its wasiName: the row carries
      // that name, and the status sync (admin.service syncTemplateStatuses) links it. Never submitted again.
      for (const t of V2_TEMPLATES) {
        await tx`insert into crm_message_templates (key, name, body, category, footer, buttons, samples, seed_key, active, wasi_template)
          values (${t.key}, ${t.name}, ${t.body}, ${t.category}, ${t.footer}, ${tx.json(t.buttons as never)}, ${tx.json(t.samples as never)}, ${SEED_V2}, true, ${t.wasiName})
          on conflict (key) do nothing`;
      }
      for (const f of V2_FLOWS) {
        await tx`insert into wa_flows (name, description, active, graph, settings, seed_key)
          values (${f.name}, ${f.description}, false, ${tx.json(f.graph as never)}, ${tx.json(f.settings as never)}, ${f.seedKey})
          on conflict (seed_key) where seed_key is not null do nothing`;
      }
    });
    seeded = true;
  } catch (err) {
    logger.error({ err }, 'sales: seeding v2 defaults failed');
  }
  // The sales team's meeting templates (templates-sales-team.ts): their own claim, so a database seeded before them gets them too.
  await ensureSalesTeamTemplates();
}

/** Tests only: forget that this process already seeded. */
export function resetSeedMemo() { seeded = false; }
