/** Leads list, lead page helpers and the flow Manual step (build-docs/features/sales-pipeline.md). */
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, expect, it, vi } from 'vitest';
import type { SalesLeadDetail, SalesLeadRow, SalesTask } from '@lexdraft/types';
import { card, meta, templates } from './fixtures';

vi.mock('@/store/ui', () => ({ useUIStore: (sel: (s: { showToast: () => void }) => unknown) => sel({ showToast: () => undefined }) }));
vi.mock('@/components/ConfirmDialog', () => ({ useConfirm: () => async () => false }));

import { metaApproval } from '../describe';
import { blankStep, outputsOf, summarizeStep } from '../flow-graph';
import { stepIcon, stepProblem } from '../workflow-layout';
import { PIPELINE, buildTimeline, followUpText, nextStepText, stagesInOrder, toIstInput, fromIstInput, waMeLink } from '../leads';
import { InternalToggle, LeadTable } from '../../views/sales/SalesLeadsView';
import { TaskItem } from '../../views/sales/LeadPanel';

const render = (ui: ReactNode) => renderToStaticMarkup(
  <QueryClientProvider client={new QueryClient()}><MemoryRouter>{ui}</MemoryRouter></QueryClientProvider>,
);
const NOW = new Date('2026-12-29T05:30:00Z'); // 11:00 IST

describe('pipeline order', () => {
  it('lists stages New → … → Paid, then Lost', () => {
    expect(PIPELINE).toEqual(['NEW', 'CONTACTED', 'QUALIFIED', 'DEMO_BOOKED', 'DEMO_DONE', 'PLAN_CHOSEN', 'WON']);
    const shuffled = { ...meta, stages: [...meta.stages].reverse() };
    expect(stagesInOrder(shuffled).map((s) => s.key)).toEqual([...PIPELINE, 'LOST', 'DISQUALIFIED']);
  });
});

describe('follow-up dates', () => {
  it('reads in IST words', () => {
    expect(followUpText(null, NOW)).toBe('');
    expect(followUpText('2026-12-29T04:30:00Z', NOW)).toMatch(/^Overdue \(today 10:00/i);
    expect(followUpText('2026-12-27T04:30:00Z', NOW)).toMatch(/^Overdue since/);
    expect(followUpText('2026-12-29T10:30:00Z', NOW)).toMatch(/^Today 4:00/i);
  });
  it('round-trips the IST date input', () => {
    expect(toIstInput('2026-12-29T04:30:00.000Z')).toBe('2026-12-29T10:00');
    expect(fromIstInput('2026-12-29T10:00')).toBe('2026-12-29T04:30:00.000Z');
    expect(fromIstInput('')).toBeNull();
  });
  it('opens WhatsApp with the message typed in', () => {
    expect(waMeLink('+91 98765 43210', 'Hi & bye')).toBe('https://wa.me/919876543210?text=Hi%20%26%20bye');
  });
});

describe('lead page', () => {
  const lead = { ...card('1', 'NEW'), phone: '+919876543210', email: null, dealValue: null, lostReason: null, wonAt: null, messageOptIn: true, userId: null, firmId: null,
    demoRequestId: null, lastInboundAt: null, note: null, createdAt: '2026-12-28T00:00:00Z', updatedAt: '2026-12-28T00:00:00Z' };
  const task = (p: Partial<SalesTask>): SalesTask => ({ id: 't', leadId: '1', leadName: 'Lead 1', leadPhone: '+919876543210', assignedToId: null, title: 'Send the nudge · Lead 1',
    dueAt: '2026-12-29T04:00:00Z', priority: 'HIGH', done: false, createdAt: '2026-12-29T04:00:00Z', kind: 'TASK', message: null, flowName: null, flowWaiting: false, ...p });

  it('timeline: newest first, messages and runs mixed in, no duplicate "message sent" row', () => {
    const d: Pick<SalesLeadDetail, 'activities' | 'messages' | 'runs'> = {
      activities: [
        { id: 'a1', type: 'MESSAGE', title: 'WhatsApp message sent', body: null, userName: 'Asha', createdAt: '2026-12-29T03:00:00Z' },
        { id: 'a2', type: 'CALL', title: 'Call: No answer', body: null, userName: 'Asha', createdAt: '2026-12-29T02:00:00Z' },
      ],
      messages: [{ id: 'm1', direction: 'OUT', body: 'Hi', templateKey: null, status: 'SENT', error: null, automated: false, createdAt: '2026-12-29T03:00:00Z' }],
      runs: [{ id: 'r1', flowId: 'f', flowName: 'Week 1', leadId: '1', leadName: 'Lead 1', status: 'COMPLETED', currentNodeId: null, nextRunAt: null, stopReason: null,
        startedAt: '2026-12-28T01:00:00Z', endedAt: '2026-12-29T04:00:00Z' }],
    };
    expect(buildTimeline(d).map((i) => i.id)).toEqual(['r:r1:e', 'm:m1', 'a:a2', 'r:r1:s']);
  });

  it('next step: a manual flow message first, then an overdue follow-up, then first contact', () => {
    expect(nextStepText({ lead, tasks: [task({ kind: 'MANUAL_MESSAGE' })] }, NOW).title).toBe('Send the flow’s WhatsApp message');
    expect(nextStepText({ lead: { ...lead, nextFollowUpAt: '2026-12-28T04:00:00Z' }, tasks: [] }, NOW).title).toBe('Follow up now');
    expect(nextStepText({ lead, tasks: [] }, NOW).title).toBe('Make the first contact');
    expect(nextStepText({ lead: { ...lead, stage: 'LOST', lostReason: 'Price' }, tasks: [] }, NOW).detail).toBe('Lost: Price');
  });

  it('a Manual-step task shows the message, Open in WhatsApp and Mark as sent', () => {
    const html = render(<ul><TaskItem task={task({ kind: 'MANUAL_MESSAGE', message: 'Hi Ravi', flowName: 'Week 1', flowWaiting: true })} /></ul>);
    expect(html).toContain('Send by hand');
    expect(html).toContain('Hi Ravi');
    expect(html).toContain('href="https://wa.me/919876543210?text=Hi%20Ravi"');
    expect(html).toContain('Mark as sent');
    expect(html).toContain('is waiting for this');
  });
});

describe('leads list table', () => {
  const row = (id: string, p: Partial<SalesLeadRow> = {}): SalesLeadRow => ({
    ...card(id, 'CONTACTED'), phone: '+919876543210', email: null, messageOptIn: true, lastInboundAt: null, createdAt: '2026-12-28T00:00:00Z', next: 'later', ...p,
  });
  const m = { ...meta, channels: [{ key: 'organic_search' as const, label: 'Organic search' }] };
  const html = render(<LeadTable rows={[row('1', { next: 'overdue', nextFollowUpAt: '2026-12-28T04:00:00Z', channel: 'organic_search' }), row('2', { messageOptIn: false })]} meta={m} onOpen={() => undefined} />);

  it('is a .tbl (cards on phones) with what to do next and where they came from', () => {
    expect(html).toContain('class="tbl sales-leads-tbl"');
    expect(html).not.toContain('>Temperature</th>'); // under the stage now, so the table fits 1280 px
    expect(html).toContain('data-next="overdue">Follow-up overdue');
    expect(html).toContain('Organic search');
    expect(html).toContain('Not recorded');
    expect(html).toContain('said STOP');
  });
});

describe('flow Manual step', () => {
  const data = blankStep('manual', meta, templates);
  it('has Done and Not-done-in-time outputs and a person icon', () => {
    expect(outputsOf('manual', data).map((o) => o.label)).toEqual(['Done', 'Not done in time']);
    expect(stepIcon('manual', data)).toBe('user');
  });
  it('is summarised in words and flags a missing message', () => {
    expect(summarizeStep({ type: 'manual', data }, meta, templates)).toContain('“Welcome”');
    expect(stepProblem('manual', { ...data, templateKey: null, text: '' } as never, new Set())).toMatch(/template or write/);
    expect(stepProblem('manual', data, new Set(['welcome']))).toBeNull();
  });
});

describe('Meta approval status', () => {
  const t = templates[0]!;
  it('reads it from the Wasi list, or says not submitted', () => {
    expect(metaApproval({ ...t, wasiTemplate: null }, [])).toBe('not_submitted');
    expect(metaApproval(t, [{ name: 'difai_welcome', status: 'APPROVED' }])).toBe('approved');
    expect(metaApproval(t, [{ name: 'difai_welcome', status: 'PENDING' }])).toBe('pending');
    expect(metaApproval(t, [{ name: 'other', status: 'APPROVED' }])).toBe('pending');
    expect(metaApproval(t, undefined)).toBe('unknown');
    expect(metaApproval({ ...t, approvalStatus: 'rejected' } as never, undefined)).toBe('rejected');
  });
});

describe('internal / test leads toggle (fix round 2)', () => {
  it('says how many are hidden and offers Show; nothing when none', () => {
    const hidden = render(<InternalToggle hidden={3} shown={false} onChange={() => undefined} />);
    expect(hidden).toContain('3 internal / test leads hidden');
    expect(hidden).toContain('Show');
    expect(render(<InternalToggle hidden={0} shown={false} onChange={() => undefined} />)).toBe('');
    expect(render(<InternalToggle hidden={0} shown onChange={() => undefined} />)).toContain('Hide them');
  });
});
