/**
 * Default templates, automation rules and WhatsApp flows (sales-pipeline.md).
 * The message copy is the owner-approved 7-day plan of 2026-12-20
 * (Sales/DifAi-WhatsApp-follow-up-wireflow-2026-12-20.pdf), in three paths:
 * not paid yet, paid, law student.
 *
 * Seeded once. Rules and flows start switched OFF: the owner tests, then
 * switches each one on (and goes live in Settings).
 */
import type { FlowEdge, FlowGraph, FlowNode, FlowNodeData, FlowNodeType, SalesAction, SalesCondition, SalesStage, SalesTrigger } from '@lexdraft/types';
import { db } from '../../db/client';
import { logger } from '../../logger';

export const DEFAULT_TEMPLATES: Array<{ key: string; name: string; body: string }> = [
  // ---- not paid yet ----
  { key: 'signup_day0', name: 'Sign-up day 0: one real draft this week', body: 'Hi {{name}}, welcome to DifAi. Your account is ready.\n\nHere is a good first job for it. Think of one notice or petition you must draft this week. Tell DifAi the facts in plain words, as you would brief a junior, and it prepares the draft in Indian court format for you to check.\n\nOne step is left, choosing your plan: {{link}}\n\nStuck anywhere? Reply here and we will help. Reply STOP to end these tips.' },
  { key: 'signup_day0_chambers', name: 'Sign-up day 0: Chambers', body: 'Hi {{name}}, welcome to DifAi. The set-up for {{firm}} is almost done.\n\nThe Chambers plan has 3 seats, so you and your juniors work from the same cases, drafts and hearing dates instead of calling each other to check.\n\nOne step is left, starting the plan: {{link}}\n\nA good first job is one notice or petition your chamber must draft this week. Reply here if you want help with it. Reply STOP to end these tips.' },
  { key: 'signup_day0_firm', name: 'Sign-up day 0: Firm', body: 'Hi {{name}}, welcome to DifAi. The set-up for {{firm}} is almost done.\n\nThe Firm plan has 8 seats with shared drafts, cases and hearing reminders, so everyone can see what is due and who is on it.\n\nOne step is left, starting the plan: {{link}}\n\nA good first job is one matter your team is drafting this week. Reply here if you want help with it. Reply STOP to end these tips.' },
  { key: 'signup_day1', name: 'Sign-up day 1: answer a fair doubt', body: 'Hi {{name}}, a fair worry about AI drafting: what if it makes something up?\n\nDifAi is built for that worry. A fact you have not given stays as a marked blank, like [date of return memo], and DifAi asks you for it. You fill it, check the draft and decide what gets filed.\n\nStart your plan and use it on one real matter: {{link}}\n\nReply here if you want to know whether it covers a particular document.' },
  { key: 'signup_day3', name: 'Sign-up day 3: daily value, then price', body: 'Hi {{name}}, a quick question. How many of your cases have a next hearing date you would have to look up right now?\n\nAdd a case to DifAi once by its CNR number. It checks eCourts every morning and evening, updates the next date and reminds you before the hearing. District Courts and High Courts are covered.\n\nDrafting and case tracking come in the same plan, from Rs 699 + GST a month: {{link}}\n\nNot sure which plan fits? Reply with how many people are in your office.' },
  { key: 'signup_day5', name: 'Sign-up day 5: what is in the way', body: 'Hi {{name}}, your DifAi set-up is still one step short, so one honest question. What is holding you back?\n\n1. Not sure it fits my kind of work\n2. The price\n3. No time to set it up\n4. Something did not work\n\nReply with a number and we will help with that one thing. If it is 1, tell us the next document you have to draft and we will tell you plainly whether DifAi can do it.' },
  { key: 'signup_day7', name: 'Sign-up day 7: last message, door stays open', body: 'Hi {{name}}, this is our last set-up message. Your account stays saved and there is no rush.\n\nWhen the next urgent draft lands on your desk, start here: {{link}}\n\nTell DifAi the facts, check the draft, download it in Word. If DifAi is not right for you, a one-line reply telling us why would help us a lot. Thank you for giving it a look.' },
  // ---- paid ----
  { key: 'paid_day0', name: 'Paid day 0: first draft done today', body: 'Hi {{name}}, your DifAi plan is on. Let us get your first draft done today.\n\n1. Open DifAi: {{link}}\n2. Choose the document you need\n3. Type or dictate the facts, as you would brief a junior\n\nAnything you leave out stays as a marked blank, so you can see what is missing. Check it, then download it in Word.\n\nReply here with what you are drafting if you want help. Reply STOP to end these tips.' },
  { key: 'paid_day1', name: 'Paid day 1: add the next 5 hearings', body: 'Hi {{name}}, today\'s step takes a few minutes and saves you looking up hearing dates.\n\nAdd your next 5 hearings to DifAi by CNR number: {{link}}\n\nDifAi then checks eCourts every morning and evening, updates the next date and reminds you before each hearing. Start with the 5 cases coming up soonest, the rest can wait.' },
  { key: 'paid_day1_chambers', name: 'Paid day 1: Chambers, bring the juniors in', body: 'Hi {{name}}, DifAi helps most when the whole chamber is on it.\n\nToday\'s step: invite your juniors to {{firm}} here: {{link}}\n\nThen add your next 5 hearings by CNR number. Everyone sees the same cases, drafts and dates, and DifAi checks eCourts every morning and evening for changes.' },
  { key: 'paid_day1_firm', name: 'Paid day 1: Firm, bring the team in', body: 'Hi {{name}}, DifAi helps most when the whole team is on it.\n\nToday\'s step: invite your team to {{firm}} here: {{link}}\n\nThen add the next 5 hearings by CNR number. Everyone sees the same cases, drafts and dates, and DifAi checks eCourts every morning and evening for changes.' },
  { key: 'paid_day3', name: 'Paid day 3: make the draft their own', body: 'Hi {{name}}, the first draft is the start, not the end.\n\nOpen any draft and tell DifAi what to change, the way you would tell a junior: "add a ground on delay", "make paragraph 4 shorter", "translate this into Tamil".\n\nTry one change on your last draft: {{link}}\n\nYou stay in charge: read the result before you file.' },
  { key: 'paid_day5', name: 'Paid day 5: diary in the pocket', body: 'Hi {{name}}, next time you are waiting in a court hall, your diary can be in your pocket.\n\nDifAi is also an Android app. Search for DifAi on Google Play and sign in with the same account. The cases and hearing dates you have added will be there too.\n\nOn an iPhone? Open difai.in in your browser. Any trouble signing in, reply here.' },
  { key: 'paid_day7', name: 'Paid day 7: honest feedback', body: 'Hi {{name}}, you have had DifAi for a week, so two quick questions.\n\n1. What is the one thing it has made easier?\n2. What is the one thing that still annoys you?\n\nReply in a line or a voice note. We read every message, and the second answer helps us most. This is our last set-up message, but you can write to us here any time.' },
  // ---- law students ----
  { key: 'student_day0', name: 'Student day 0: start drafting now', body: 'Hi {{name}}, welcome to DifAi.\n\nCollege teaches you the law. Drafting is usually learnt later, at someone\'s office. Here you can start now: give DifAi a set of facts and see how a notice or petition is laid out in Indian court format.\n\nOpen it here: {{link}}\n\nReply here if you get stuck. Reply STOP to end these tips.' },
  { key: 'student_day2', name: 'Student day 2: a 30-minute practice drill', body: 'Hi {{name}}, a 30-minute drill before your next moot or internship:\n\n1. Take any fact pattern\n2. Write the notice or petition yourself first\n3. Ask DifAi to draft it from the same facts: {{link}}\n4. Compare the two and mark what you missed\n\nThe gaps you find are what to study next.' },
  { key: 'student_day5', name: 'Student day 5: old sections to new ones', body: 'Hi {{name}}, the BNS, BNSS and BSA have replaced the IPC, CrPC and Evidence Act, and older notes still use the old section numbers.\n\nDifAi lets you read the new laws section by section. Pick one section you know by its old number and find the new one: {{link}}\n\nIt is good practice for exams, and for the first question a senior may ask you.' },
  { key: 'student_day7', name: 'Student day 7: what would help', body: 'Hi {{name}}, one week since you joined DifAi. What would make it more useful for your studies: drafting practice, the new criminal laws, or something else?\n\nReply in a line, we read every message. This is our last set-up message, but you can write to us here any time.' },
  // ---- demo calls, WhatsApp enquiries, follow-up ----
  { key: 'demo_confirmation', name: 'Demo call confirmed', body: 'Hi {{name}}, your DifAi demo call is booked for {{date}} at {{time}}. We will call you on this WhatsApp number. Reply here if you need another time.' },
  { key: 'demo_reminder', name: 'Demo call reminder', body: 'Hi {{name}}, a reminder from DifAi: your demo call is on {{date}} at {{time}}. We will call you on this WhatsApp number. If that time no longer suits you, reply here and we will find another.' },
  { key: 'whatsapp_welcome', name: 'WhatsApp enquiry: welcome', body: 'Hi {{name}}, thank you for writing to DifAi, the drafting and case diary app for Indian advocates. How can we help?' },
  { key: 'whatsapp_demo', name: 'WhatsApp enquiry: book a demo', body: 'Pick a time for a short demo call here, and we will call you on this number: https://difai.in/signup?intent=demo' },
  { key: 'whatsapp_plans', name: 'WhatsApp enquiry: plans', body: 'You can compare the DifAi plans here: https://difai.in/pricing\n\nNot sure which one fits? Reply with how many people are in your office.' },
  { key: 'whatsapp_handover', name: 'WhatsApp enquiry: a person will answer', body: 'Thank you, {{name}}. One of our team will reply here shortly (Monday to Saturday, 10:00 to 19:00).' },
  { key: 'followup_nudge', name: 'Follow-up nudge', body: 'Hi {{name}}, just checking in from DifAi. Is there anything we can help you with? Reply here and we will answer the same day.' },
];

export const DEFAULT_RULES: Array<{ name: string; description?: string; trigger: SalesTrigger; conditions: SalesCondition[]; actions: SalesAction[]; delayMinutes?: number }> = [
  { name: 'Confirm demo call', trigger: 'APPOINTMENT_BOOKED', conditions: [], actions: [{ type: 'SEND_MESSAGE', templateKey: 'demo_confirmation' }, { type: 'NOTIFY_MANAGERS', title: 'Demo call booked' }] },
  { name: 'Demo reminder 24 hours before', trigger: 'APPOINTMENT_REMINDER', conditions: [], actions: [{ type: 'SEND_MESSAGE', templateKey: 'demo_reminder' }], delayMinutes: 1440 },
  { name: 'Demo reminder 2 hours before', trigger: 'APPOINTMENT_REMINDER', conditions: [], actions: [{ type: 'SEND_MESSAGE', templateKey: 'demo_reminder' }], delayMinutes: 120 },
  { name: 'Call every new sign-up', trigger: 'LEAD_CREATED', conditions: [{ field: 'source', op: 'eq', value: 'SIGNUP' }], actions: [{ type: 'CREATE_TASK', title: 'Call new sign-up', dueInHours: 4, priority: 'HIGH' }] },
  { name: 'Hot lead alert', trigger: 'TEMPERATURE_CHANGED', conditions: [{ field: 'temperature', op: 'eq', value: 'HOT' }], actions: [{ type: 'NOTIFY_MANAGERS', title: 'Lead turned HOT' }, { type: 'CREATE_TASK', title: 'Call: lead is HOT', dueInHours: 4, priority: 'HIGH' }] },
  { name: 'Re-engage silent leads (3 days)', description: 'Before switching on: it messages every open HOT or WARM lead that is already silent.', trigger: 'NO_RESPONSE', conditions: [{ field: 'temperature', op: 'in', value: ['HOT', 'WARM'] }], actions: [{ type: 'SEND_MESSAGE', templateKey: 'followup_nudge' }, { type: 'CREATE_TASK', title: 'Call: no contact for 3 days', dueInHours: 4, priority: 'HIGH' }], delayMinutes: 4320 },
  { name: 'New paying customer', trigger: 'STAGE_CHANGED', conditions: [{ field: 'stage', op: 'eq', value: 'WON' }], actions: [{ type: 'NOTIFY_MANAGERS', title: 'New paying customer' }] },
  { name: 'Customer wrote on WhatsApp', trigger: 'MESSAGE_RECEIVED', conditions: [], actions: [{ type: 'NOTIFY_ASSIGNEE', title: 'Customer wrote on WhatsApp' }, { type: 'SET_FOLLOW_UP', inHours: 4 }] },
];

// ---- flow graphs ------------------------------------------------------------

const DAY = 1440;

/** Small builder: steps laid out top to bottom, branches side by side. */
function graph(build: (g: { node: (id: string, type: FlowNodeType, data: FlowNodeData, col?: number) => string; edge: (from: string, to: string, handle?: string) => void }) => void): FlowGraph {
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
const msg = (templateKey: string, buttons: string[] = []) => ({ templateKey, text: null, buttons });
const wait = (minutes: number) => ({ minutes });
const is = (field: string, value: string): SalesCondition => ({ field, op: 'eq', value });

export const DEFAULT_FLOWS: Array<{ name: string; description: string; stopStages: SalesStage[]; graph: FlowGraph }> = [
  {
    name: 'Sign-up: first week (not paid yet)',
    description: 'Days 0, 1, 3, 5 and 7 after sign-up, until they pay. Day 5 asks what is in the way; a reply goes to the team.',
    stopStages: ['WON', 'LOST', 'DISQUALIFIED'],
    graph: graph(({ node, edge }) => {
      node('start', 'start', { trigger: 'LEAD_CREATED', conditions: [is('source', 'SIGNUP'), { field: 'accountType', op: 'neq', value: 'student' }] });
      node('isChambers', 'condition', { conditions: [is('accountType', 'chambers')] });
      node('isFirm', 'condition', { conditions: [is('accountType', 'firm')] });
      node('d0', 'message', msg('signup_day0'));
      node('d0c', 'message', msg('signup_day0_chambers'), 1);
      node('d0f', 'message', msg('signup_day0_firm'), 2);
      node('w1', 'wait', wait(DAY));
      node('d1', 'message', msg('signup_day1'));
      node('w3', 'wait', wait(2 * DAY));
      node('d3', 'message', msg('signup_day3'));
      node('w5', 'wait', wait(2 * DAY));
      node('d5', 'message', msg('signup_day5'));
      node('r5', 'wait_reply', { options: ['Not sure it fits', 'The price', 'No time to set up', 'It did not work'], timeoutMinutes: 2 * DAY });
      node('d7', 'message', msg('signup_day7'));
      node('end', 'end', {});
      const reasons: Array<[string, string]> = [
        ['Fit', 'Ask for the next document they must draft; say plainly if DifAi can do it'],
        ['Price', 'Ask how many people are in the office; name the one plan that fits (no discounts)'],
        ['No time', 'Offer to walk them through one draft on a call'],
        ['Not working', 'Ask for a screenshot, pass it to support, tell them when it is fixed'],
      ];
      reasons.forEach(([short, task], i) => {
        node(`a${i}`, 'action', { actions: [{ type: 'NOTIFY_ASSIGNEE', title: `Day 5 reply: ${short.toLowerCase()}` }, { type: 'CREATE_TASK', title: task, dueInHours: 4, priority: 'HIGH' }] }, i + 1);
        node(`e${i}`, 'end', {}, i + 1);
        edge('r5', `a${i}`, `opt:${i}`);
        edge(`a${i}`, `e${i}`);
      });
      node('aAny', 'action', { actions: [{ type: 'NOTIFY_ASSIGNEE', title: 'Day 5: customer replied' }, { type: 'CREATE_TASK', title: 'Answer the day 5 reply', dueInHours: 4, priority: 'HIGH' }] }, 5);
      node('eAny', 'end', {}, 5);
      edge('start', 'isChambers');
      edge('isChambers', 'd0c', 'yes'); edge('isChambers', 'isFirm', 'no');
      edge('isFirm', 'd0f', 'yes'); edge('isFirm', 'd0', 'no');
      edge('d0', 'w1'); edge('d0c', 'w1'); edge('d0f', 'w1');
      edge('w1', 'd1'); edge('d1', 'w3'); edge('w3', 'd3'); edge('d3', 'w5'); edge('w5', 'd5'); edge('d5', 'r5');
      edge('r5', 'aAny', 'any'); edge('aAny', 'eAny');
      edge('r5', 'd7', 'timeout'); edge('d7', 'end');
    }),
  },
  {
    name: 'Paid: first week',
    description: 'Starts when a lead pays. Days 0, 1, 3, 5 and 7 to get them using DifAi every week; day 7 asks for feedback.',
    stopStages: ['LOST', 'DISQUALIFIED'],
    graph: graph(({ node, edge }) => {
      node('start', 'start', { trigger: 'STAGE_CHANGED', conditions: [is('stage', 'WON'), { field: 'accountType', op: 'neq', value: 'student' }] });
      node('p0', 'message', msg('paid_day0'));
      node('w1', 'wait', wait(DAY));
      node('isChambers', 'condition', { conditions: [is('accountType', 'chambers')] });
      node('isFirm', 'condition', { conditions: [is('accountType', 'firm')] });
      node('p1', 'message', msg('paid_day1'));
      node('p1c', 'message', msg('paid_day1_chambers'), 1);
      node('p1f', 'message', msg('paid_day1_firm'), 2);
      node('w3', 'wait', wait(2 * DAY));
      node('p3', 'message', msg('paid_day3'));
      node('w5', 'wait', wait(2 * DAY));
      node('p5', 'message', msg('paid_day5'));
      node('w7', 'wait', wait(2 * DAY));
      node('p7', 'message', msg('paid_day7'));
      node('r7', 'wait_reply', { options: [], timeoutMinutes: 3 * DAY });
      node('end', 'end', {});
      node('aFeedback', 'action', { actions: [{ type: 'NOTIFY_ASSIGNEE', title: 'Feedback from a paying customer' }] }, 1);
      node('eFeedback', 'end', {}, 1);
      edge('start', 'p0'); edge('p0', 'w1'); edge('w1', 'isChambers');
      edge('isChambers', 'p1c', 'yes'); edge('isChambers', 'isFirm', 'no');
      edge('isFirm', 'p1f', 'yes'); edge('isFirm', 'p1', 'no');
      edge('p1', 'w3'); edge('p1c', 'w3'); edge('p1f', 'w3');
      edge('w3', 'p3'); edge('p3', 'w5'); edge('w5', 'p5'); edge('p5', 'w7'); edge('w7', 'p7'); edge('p7', 'r7');
      edge('r7', 'aFeedback', 'any'); edge('aFeedback', 'eFeedback');
      edge('r7', 'end', 'timeout');
    }),
  },
  {
    name: 'Law student: first week',
    description: 'Days 0, 2, 5 and 7 for law students: drafting practice and the new criminal laws.',
    stopStages: ['LOST', 'DISQUALIFIED'],
    graph: graph(({ node, edge }) => {
      node('start', 'start', { trigger: 'LEAD_CREATED', conditions: [is('accountType', 'student')] });
      node('s0', 'message', msg('student_day0'));
      node('w2', 'wait', wait(2 * DAY));
      node('s2', 'message', msg('student_day2'));
      node('w5', 'wait', wait(3 * DAY));
      node('s5', 'message', msg('student_day5'));
      node('w7', 'wait', wait(2 * DAY));
      node('s7', 'message', msg('student_day7'));
      node('end', 'end', {});
      edge('start', 's0'); edge('s0', 'w2'); edge('w2', 's2'); edge('s2', 'w5'); edge('w5', 's5'); edge('s5', 'w7'); edge('w7', 's7'); edge('s7', 'end');
    }),
  },
  {
    name: 'WhatsApp enquiry: menu',
    description: 'Someone new writes to the DifAi WhatsApp number: three buttons, then the right answer or a person.',
    stopStages: ['WON', 'LOST', 'DISQUALIFIED'],
    graph: graph(({ node, edge }) => {
      node('start', 'start', { trigger: 'LEAD_CREATED', conditions: [is('source', 'WHATSAPP')] });
      node('hello', 'message', msg('whatsapp_welcome', ['Book a demo', 'See plans', 'Talk to us']));
      node('pick', 'wait_reply', { options: ['Book a demo', 'See plans', 'Talk to us'], timeoutMinutes: DAY });
      node('end', 'end', {});
      node('demo', 'message', msg('whatsapp_demo'), 1);
      node('demoEnd', 'end', {}, 1);
      node('plans', 'message', msg('whatsapp_plans'), 2);
      node('plansEnd', 'end', {}, 2);
      node('human', 'message', msg('whatsapp_handover'), 3);
      node('humanAct', 'action', { actions: [{ type: 'NOTIFY_ASSIGNEE', title: 'WhatsApp enquiry wants a person' }, { type: 'CREATE_TASK', title: 'Reply on WhatsApp', dueInHours: 2, priority: 'HIGH' }, { type: 'SET_TEMPERATURE', temperature: 'WARM' }] }, 3);
      node('humanEnd', 'end', {}, 3);
      edge('start', 'hello'); edge('hello', 'pick');
      edge('pick', 'demo', 'opt:0'); edge('demo', 'demoEnd');
      edge('pick', 'plans', 'opt:1'); edge('plans', 'plansEnd');
      edge('pick', 'human', 'opt:2'); edge('human', 'humanAct'); edge('humanAct', 'humanEnd');
      edge('pick', 'human', 'any');
      edge('pick', 'end', 'timeout');
    }),
  },
];

const SEEDED_KEY = 'sales_seeded';

/** Inserts the defaults once. Safe to call often and from parallel workers. */
export async function ensureDefaults(): Promise<void> {
  const sql = db();
  if (!sql) return;
  try {
    await sql.begin(async (tx) => {
      const [claimed] = await tx`insert into platform_settings (key, value) values (${SEEDED_KEY}, ${tx.json({ at: new Date().toISOString() } as never)})
        on conflict (key) do nothing returning key`;
      if (!claimed) return;
      for (const t of DEFAULT_TEMPLATES) {
        await tx`insert into crm_message_templates (key, name, body) values (${t.key}, ${t.name}, ${t.body}) on conflict (key) do nothing`;
      }
      for (const r of DEFAULT_RULES) {
        await tx`insert into automation_rules (name, description, trigger, conditions, actions, delay_minutes, active)
          values (${r.name}, ${r.description ?? null}, ${r.trigger}, ${tx.json(r.conditions as never)}, ${tx.json(r.actions as never)}, ${r.delayMinutes ?? 0}, false)`;
      }
      for (const f of DEFAULT_FLOWS) {
        await tx`insert into wa_flows (name, description, active, graph, settings)
          values (${f.name}, ${f.description}, false, ${tx.json(f.graph as never)}, ${tx.json({ stopStages: f.stopStages } as never)})`;
      }
    });
  } catch (err) {
    logger.error({ err }, 'sales: seeding defaults failed');
  }
}
