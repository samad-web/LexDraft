/** Sales pipeline screens (build-docs/features/sales-pipeline.md): the board,
 *  Lost needs a reason, the rule editor's condition reset, and rules in words. */
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, expect, it, vi } from 'vitest';
import type { AutomationRule, FlowEdge, FlowNode } from '@lexdraft/types';
import { card, columns, meta, templates } from './fixtures';

vi.mock('@/store/ui', () => ({ useUIStore: (sel: (s: { showToast: () => void }) => unknown) => sel({ showToast: () => undefined }) }));
vi.mock('@/components/ConfirmDialog', () => ({ useConfirm: () => async () => false }));
// The real Modal renders through a portal, which a static render cannot do.
vi.mock('@/components/Modal', () => ({
  Modal: ({ title, children, footer, onSubmit }: { title: string; children: ReactNode; footer?: ReactNode; onSubmit?: () => void }) => (
    <div role="dialog" aria-label={title}>
      <h2>{title}</h2>
      {onSubmit ? <form>{children}{footer}</form> : <>{children}{footer}</>}
    </div>
  ),
}));

import {
  conditionFor, describeAction, describeCondition, describeTrigger, duration, money, opsFor, planMove, windowOpen, withOp, MESSAGE_STATUS_LABEL,
} from '../describe';
import { connect, keepValidEdges, outputsOf, removeOptionEdges, summarizeStep } from '../flow-graph';
import { Board } from '../../views/sales/SalesBoardView';
import { LostReasonModal } from '../../views/sales/LostReasonModal';
import { RuleEditor } from '../../views/sales/AutomationsView';

const render = (ui: ReactNode) => renderToStaticMarkup(<QueryClientProvider client={new QueryClient()}>{ui}</QueryClientProvider>);

describe('pipeline board', () => {
  const html = render(<Board columns={columns()} meta={meta} mine={false} onOpen={() => undefined} />);

  it('has one column per board stage, named from meta, with count and value', () => {
    for (const s of meta.boardStages) expect(html).toContain(`aria-label="${meta.stages.find((x) => x.key === s)!.label}, `);
    expect(html).not.toContain('aria-label="Disqualified');
    expect(html).toContain('aria-label="Fresh, 7 leads"');
    expect(html).toContain('<h2>Fresh</h2><span class="count">7</span>');
    expect(html).toContain(`${money(12500)} a month`);
    expect(html).toContain('No leads here');
  });

  it('cards show name, code · city, temperature, account type and value, plus a stage select', () => {
    expect(html).toContain('Lead 1');
    expect(html).toContain('LD-1 · Chennai');
    expect(html).toContain('>LD-2 · Advocate<');
    expect(html).toContain('data-temp="HOT">Hot<');
    expect(html).toContain('LD-1 · Chennai · Advocate');
    expect(html).toContain(money(2499));
    expect(html).toContain('aria-label="Move Lead 1 to"');
    expect(html).toContain('>Spoke to</option>');
  });

  it('says when a column has more leads than cards', () => {
    expect(html).toContain('Showing the top 2 of 7');
  });

  it('uses no colour tokens (black and white only)', () => {
    expect(html).not.toMatch(/--danger|vermillion|--accent|#[0-9a-f]{3,6}\b/i);
  });
});

describe('moving to Lost needs a reason', () => {
  it('dropping on Lost asks for a reason; other stages move straight away', () => {
    expect(planMove('NEW', 'LOST')).toBe('ask-reason');
    expect(planMove('DEMO_DONE', 'WON')).toBe('move');
    expect(planMove('NEW', 'NEW')).toBe('none');
  });

  it('the reason box is required and the button stays off until something is typed', () => {
    const html = render(<LostReasonModal name="Lead 1" onCancel={() => undefined} onConfirm={() => undefined} />);
    expect(html).toContain('Why was Lead 1 lost?');
    expect(html).toMatch(/<input[^>]*name="reason"[^>]*required/);
    expect(html).toMatch(/<button type="submit"[^>]*disabled[^>]*>Mark as lost<\/button>/);
  });

  it('a Lost reason dialog never opens for a card already in Lost', () => {
    expect(planMove(card('9', 'LOST').stage, 'LOST')).toBe('none');
  });
});

describe('rule editor conditions', () => {
  it('changing the field resets operator and value to fit the new field', () => {
    expect(conditionFor(meta, 'temperature')).toEqual({ field: 'temperature', op: 'eq', value: 'HOT' });
    expect(conditionFor(meta, 'value')).toEqual({ field: 'value', op: 'gte', value: 0 });
    // From "value ≥ 5000" to stage: no number left behind.
    const before = { field: 'value', op: 'gte' as const, value: 5000 };
    expect(conditionFor(meta, 'stage')).toEqual({ field: 'stage', op: 'eq', value: 'NEW' });
    expect(before.value).toBe(5000);
  });

  it('list fields offer is / is not / is any of; number fields ≥ / ≤ / is', () => {
    expect(opsFor(meta, 'stage').map((o) => o.label)).toEqual(['is', 'is not', 'is any of']);
    expect(opsFor(meta, 'value').map((o) => o.label)).toEqual(['≥', '≤', 'is']);
  });

  it('"is any of" takes a list; going back takes the first value', () => {
    const c = withOp({ field: 'stage', op: 'eq', value: 'NEW' }, 'in');
    expect(c).toEqual({ field: 'stage', op: 'in', value: ['NEW'] });
    expect(withOp({ ...c, value: ['QUALIFIED', 'NEW'] }, 'neq')).toEqual({ field: 'stage', op: 'neq', value: 'QUALIFIED' });
  });

  const rule = (over: Partial<AutomationRule>): AutomationRule => ({
    id: 'r1', name: 'Chase quiet leads', description: null, trigger: 'NO_RESPONSE', delayMinutes: 2880,
    conditions: [{ field: 'value', op: 'gte', value: 5000 }], actions: [{ type: 'CREATE_TASK', title: 'Call them', dueInHours: 4 }],
    active: false, runCount: 0, lastRunAt: null, lastError: null, createdAt: '2026-12-28T00:00:00Z', ...over,
  });

  it('shows minutes only for scheduled triggers, and labels conditions "all must match"', () => {
    const scheduled = render(<RuleEditor rule={rule({})} meta={meta} templates={templates} onClose={() => undefined} />);
    expect(scheduled).toContain('If (all must match)');
    expect(scheduled).toContain('Minutes with no contact');
    expect(scheduled).toMatch(/<input[^>]*type="number"[^>]*min="5"/);
    const event = render(<RuleEditor rule={rule({ trigger: 'LEAD_CREATED', delayMinutes: 0 })} meta={meta} templates={templates} onClose={() => undefined} />);
    expect(event).not.toContain('Minutes with no contact');
    expect(event).not.toContain('Minutes before the call');
  });

  it('each action shows only its own inputs', () => {
    const followUp = render(<RuleEditor rule={rule({ actions: [{ type: 'SET_FOLLOW_UP', inHours: 24 }] })} meta={meta} templates={templates} onClose={() => undefined} />);
    expect(followUp).toContain('Follow up in (hours)');
    expect(followUp).not.toContain('Due in (hours)');
    expect(followUp).not.toContain('Alert text');
    const task = render(<RuleEditor rule={rule({})} meta={meta} templates={templates} onClose={() => undefined} />);
    expect(task).toContain('Due in (hours)');
    expect(task).not.toContain('Follow up in (hours)');
  });
});

describe('rules in words', () => {
  it('describes triggers, with timing for scheduled ones', () => {
    expect(describeTrigger(meta, 'NO_RESPONSE', 2880)).toBe('No contact for 2 days');
    expect(describeTrigger(meta, 'APPOINTMENT_REMINDER', 60)).toBe('1 hour before a demo call');
    expect(describeTrigger(meta, 'LEAD_CREATED', 0)).toBe('New lead created');
  });

  it('describes conditions with the labels from meta', () => {
    expect(describeCondition(meta, { field: 'stage', op: 'in', value: ['NEW', 'CONTACTED'] })).toBe('Stage is any of Fresh, Spoke to');
    expect(describeCondition(meta, { field: 'temperature', op: 'neq', value: 'COLD' })).toBe('Temperature is not Cold');
    expect(describeCondition(meta, { field: 'value', op: 'gte', value: 999 })).toMatch(/^Monthly value \(Rs\) is at least ₹\s?999$/);
  });

  it('describes actions', () => {
    expect(describeAction({ type: 'SEND_MESSAGE', templateKey: 'welcome' }, meta, templates)).toBe('Send WhatsApp "Welcome"');
    expect(describeAction({ type: 'CREATE_TASK', title: 'Call them', dueInHours: 4, priority: 'HIGH' })).toBe('Task "Call them", due in 4h (high priority)');
    expect(describeAction({ type: 'SET_STAGE', stage: 'CONTACTED' }, meta)).toBe('Move to Spoke to');
  });

  it('durations read in plain words', () => {
    expect(duration(45)).toBe('45 minutes');
    expect(duration(120)).toBe('2 hours');
    expect(duration(1440)).toBe('1 day');
    expect(duration(1500)).toBe('1 day 1 hour');
    expect(duration(90)).toBe('1 hour 30 minutes');
  });

  it('the 24-hour window is open only within a day of their last message', () => {
    const now = Date.parse('2026-12-28T12:00:00Z');
    expect(windowOpen(null, now)).toBe(false);
    expect(windowOpen('2026-12-27T13:00:00Z', now)).toBe(true);
    expect(windowOpen('2026-12-27T11:00:00Z', now)).toBe(false);
  });

  it('simulated messages are clearly marked as not sent', () => {
    expect(MESSAGE_STATUS_LABEL.SIMULATED).toBe('Not sent (test mode)');
  });
});

describe('flow editor helpers', () => {
  it('outputs use the handle ids the API expects', () => {
    expect(outputsOf('message', { buttons: [] }).map((o) => o.id)).toEqual(['next']);
    expect(outputsOf('condition', { conditions: [] }).map((o) => o.id)).toEqual(['yes', 'no']);
    expect(outputsOf('wait_reply', { options: ['Yes', 'Later'], timeoutMinutes: 60 }).map((o) => o.id)).toEqual(['opt:0', 'opt:1', 'any', 'timeout']);
    expect(outputsOf('end', {})).toEqual([]);
  });

  const e = (id: string, source: string, sourceHandle: string, target = 'x'): FlowEdge => ({ id, source, target, sourceHandle });

  it('removing a reply option drops its connection and shifts the later ones', () => {
    const edges = [e('a', 'w', 'opt:0'), e('b', 'w', 'opt:1'), e('c', 'w', 'opt:2'), e('d', 'w', 'timeout')];
    expect(removeOptionEdges(edges, 'w', 1).map((x) => `${x.id}:${x.sourceHandle}`)).toEqual(['a:opt:0', 'c:opt:1', 'd:timeout']);
  });

  it('drops connections from outputs a step no longer has', () => {
    const nodes: Array<Pick<FlowNode, 'id' | 'type' | 'data'>> = [
      { id: 'w', type: 'wait_reply', data: { options: ['Yes'], timeoutMinutes: 60 } },
      { id: 'x', type: 'end', data: {} },
    ];
    expect(keepValidEdges([e('a', 'w', 'opt:0'), e('b', 'w', 'opt:1'), e('c', 'gone', 'next')], nodes).map((x) => x.id)).toEqual(['a']);
  });

  it('one connection per output: a new one replaces the old', () => {
    const out = connect([e('old', 's', 'yes', 't1')], { source: 's', target: 't2', sourceHandle: 'yes' });
    expect(out).toHaveLength(1);
    expect(out[0]!.target).toBe('t2');
    expect(connect([], { source: 's', target: 's', sourceHandle: 'next' })).toEqual([]);
  });

  it('summarises steps in words', () => {
    expect(summarizeStep({ type: 'message', data: { templateKey: 'welcome', buttons: ['Yes', 'Later'] } }, meta, templates)).toBe('“Welcome” · buttons: Yes, Later');
    expect(summarizeStep({ type: 'wait', data: { minutes: 2880 } }, meta, templates)).toBe('2 days');
    expect(summarizeStep({ type: 'start', data: { trigger: 'KEYWORD', keyword: 'DEMO', conditions: [] } }, meta, templates)).toBe('They send “DEMO”');
  });
});
