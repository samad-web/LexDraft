/** whatsapp-nurture.md: the admin screen shows what to send today, splits
 *  automatic from by-hand steps, edits messages, and stays black and white. */
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import type { NurtureLead, NurtureMessage, NurtureOverview } from '@lexdraft/types';

const lead = (id: string, name: string, extra: Partial<NurtureLead> = {}): NurtureLead => ({
  enrollmentId: id, userId: `u-${id}`, firmId: `f-${id}`, name, email: `${id}@difai.test`, phone: '+919876543210',
  firm: `${name} Chambers`, segment: 'chambers', profile: 'chambers', track: 'unpaid', paid: false, optedIn: null,
  status: 'active', round: 1, startedAt: '2026-12-14T05:00:00Z', signedUpAt: '2026-12-14T05:00:00Z', convertedAt: null,
  doneDays: [0], plannedDays: [0, 1, 3, 5, 7], dueDay: 1, note: null, ...extra,
});

const state = vi.hoisted(() => ({
  overview: null as unknown as NurtureOverview,
  messages: [] as NurtureMessage[],
  leads: [] as NurtureLead[],
}));
const idle = { mutate: () => undefined, isPending: false, isError: false, reset: () => undefined, error: null };
vi.mock('@/store/ui', () => ({ useUIStore: (sel: (s: { showToast: () => void }) => unknown) => sel({ showToast: () => undefined }) }));
vi.mock('@/components/ConfirmDialog', () => ({ useConfirm: () => async () => false }));
vi.mock('@/components/Modal', () => ({ Modal: () => null, Field: () => null }));
vi.mock('../../nurture-queries', () => ({
  useNurtureOverview: () => ({ data: state.overview, isLoading: false, isError: false, error: null, refetch: () => undefined }),
  useNurtureLeads: () => ({ data: state.leads, isLoading: false }),
  useNurtureLead: () => ({ data: undefined, isLoading: false }),
  useNurtureCandidates: () => ({ data: [], isLoading: false }),
  useNurtureMessages: () => ({ data: state.messages, isLoading: false }),
  useEnroll: () => idle, useLeadAction: () => idle, useLeadNote: () => idle, useSendStep: () => idle, useSkipStep: () => idle,
  useCreateMessage: () => idle, useUpdateMessage: () => idle, useDeleteMessage: () => idle, useUpdateNurtureSettings: () => idle,
  useSendTest: () => idle, useApprovedForClients: () => state.overview.settings.approvedForClients,
}));

import { NurtureView, metaTemplateText } from '../NurtureView';

const render = (path = '/admin/nurture') => renderToStaticMarkup(<MemoryRouter initialEntries={[path]}><NurtureView /></MemoryRouter>);

state.overview = {
  settings: { autoEnroll: true, autoSend: true, autoSendNeedsOptIn: true, approvedForClients: true, approvedAt: '2026-12-17T05:00:00Z', approvedBy: 'owner@difai.test', testPhone: '+919876543210', lastTestAt: '2026-12-17T04:55:00Z' },
  stats: { active: 2, dueManual: 1, sentToday: 3, sentWeek: 9, convertedMonth: 1, optedOut: 0 },
  queue: [
    { lead: lead('a', 'Priya'), day: 1, messageId: 'm1', body: 'Hi Priya, tip one', reason: 'no_template', lastError: null },
    { lead: lead('b', 'Arun', { optedIn: true }), day: 1, messageId: 'm1', body: 'Hi Arun, tip one', reason: 'auto_pending', lastError: null },
  ],
};

describe('WhatsApp nurture screen', () => {
  it('Send today lists by-hand steps apart from automatic ones, with the reason', () => {
    const html = render();
    expect(html).toContain('Send today · 1');
    expect(html).toContain('Going out on their own · 1');
    expect(html).toContain('Hi Priya, tip one');
    expect(html).toContain('No approved template yet');
    expect(html).toContain('Open WhatsApp');
    expect(html).toContain('Waiting for you');
  });

  it('shows a warning when new sign-ups are not added on their own', () => {
    state.overview = { ...state.overview, settings: { ...state.overview.settings, autoEnroll: false } };
    expect(render()).toContain('New sign-ups are not being added on their own');
    state.overview = { ...state.overview, settings: { ...state.overview.settings, autoEnroll: true } };
  });

  it('Messages tab groups messages by stage with the template field', () => {
    state.messages = [
      { id: 'm1', track: 'unpaid', segment: 'all', day: 0, body: 'Hi {name}', wasiTemplate: null, active: true, updatedAt: '2026-12-16T00:00:00Z' },
      { id: 'm2', track: 'student', segment: 'all', day: 2, body: 'Hi student {name}', wasiTemplate: 'difai_student_d2', active: true, updatedAt: '2026-12-16T00:00:00Z' },
    ];
    const html = render('/admin/nurture?tab=messages');
    expect(html).toContain('Not paid yet');
    expect(html).toContain('Hi student {name}');
    expect(html).toContain('difai_student_d2');
    expect(html).toContain('Copy for Meta');
  });

  it('Leads tab shows progress per day', () => {
    state.leads = [lead('a', 'Priya')];
    const html = render('/admin/nurture?tab=leads');
    expect(html).toContain('Priya');
    expect(html).toContain('D0');
    expect(html).toContain('Day 1: due now');
  });

  it('Settings tab has the three switches', () => {
    const html = render('/admin/nurture?tab=settings');
    expect(html).toContain('Add new sign-ups on their own');
    expect(html).toContain('Only send on their own to people who opted in');
    expect((html.match(/role="switch"/g) ?? []).length).toBe(4);
  });

  it('Copy for Meta turns {name} into {{name}}', () => {
    expect(metaTemplateText('Hi {name}, {firm}: {link} {plan}')).toBe('Hi {{name}}, {{firm}}: {{link}} {plan}');
  });

  it('not approved: banner with the two steps, Approve off until a test was sent, Start disabled', () => {
    const live = state.overview;
    state.overview = { ...live, settings: { ...live.settings, approvedForClients: false, approvedAt: null, approvedBy: null, lastTestAt: null } };
    state.leads = [];
    let html = render('/admin/nurture?tab=settings');
    expect(html).toContain('Not live for clients yet');
    expect(html).toContain('1. Send a test');
    expect(html).toMatch(/<button[^>]*aria-label="Approved for clients"[^>]*disabled/);
    state.overview = { ...state.overview, settings: { ...state.overview.settings, lastTestAt: '2026-12-17T04:55:00Z' } };
    html = render('/admin/nurture?tab=settings');
    expect(html).toContain('Step 1 done');
    expect(html).not.toMatch(/<button[^>]*aria-label="Approved for clients"[^>]*disabled/);
    state.overview = live;
  });

  it('approved: no banner; Messages tab has the test number and Send test', () => {
    expect(render()).not.toContain('Not live for clients yet');
    const html = render('/admin/nurture?tab=messages');
    expect(html).toContain('Test on your own number');
    expect(html).toContain('+919876543210');
    expect(html).toContain('Send test');
    expect(html).toContain('Test via Wasi'); // the student message has a template
  });

  it('uses no colour tokens (black and white only)', () => {
    for (const tab of ['', '?tab=leads', '?tab=messages', '?tab=settings']) {
      expect(render(`/admin/nurture${tab}`)).not.toMatch(/--danger|vermillion|#[0-9a-f]{3,6}\b/i);
    }
  });
});
