/** sales-team.md: the owner's Sales team page lists staff as cards with role,
 *  status, availability, open work and two-step state; actions follow the
 *  status; the remove dialog says where the open work goes; buttons are
 *  44 px tap targets; black and white only. */
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { SalesStaffMember, SalesTeamSettings } from '@lexdraft/types';

const state = vi.hoisted(() => ({
  staff: [] as SalesStaffMember[],
  settings: { roundRobin: false, acceptMinutes: 10, matchCityLanguage: true, morningEmail: true } as SalesTeamSettings,
}));
vi.mock('@/store/ui', () => ({ useUIStore: (sel: (s: { showToast: () => void }) => unknown) => sel({ showToast: () => undefined }) }));
vi.mock('@/components/ConfirmDialog', () => ({ useConfirm: () => async () => false }));
vi.mock('../../sales-team-queries', () => {
  const m = () => ({ mutate: () => undefined, isPending: false, isError: false, error: null, reset: () => undefined });
  return {
    salesTeamApi: { removal: async () => ({ leadsMoved: 0, tasksMoved: 0, meetingsMoved: 0, movedToId: null }) },
    useSalesStaff: () => ({ data: state.staff, isLoading: false, isError: false, error: null, refetch: () => undefined }),
    useSalesTeamSettings: () => ({ data: state.settings, isLoading: false }),
    useSaveSalesTeamSettings: m, useAddStaff: m, useUpdateStaff: m, useResendInvite: m,
    usePauseStaff: m, useResumeStaff: m, useRemoveStaff: m,
  };
});

import { SalesTeamView, StaffCard, removalMessage, staffFormProblem, statusLabel } from '../SalesTeamView';

const person = (over: Partial<SalesStaffMember> = {}): SalesStaffMember => ({
  id: 'u1', name: 'Priya Rep', email: 'priya@difai.test', role: 'rep', phone: '+91 98765 43210', city: 'Chennai',
  languages: ['ta', 'en'], available: true, status: 'active', invitedAt: '2026-12-29T05:00:00Z', passwordSetAt: '2026-12-29T06:00:00Z',
  mfaEnrolled: true, lastSeenAt: '2026-12-29T07:00:00Z', openLeads: 4, pendingAccept: 1, meetingsToday: 2, ...over,
});
const buttons = (html: string) => [...html.matchAll(/<button[^>]*>([^<]*)<\/button>/g)].map((m) => m[1]);

describe('SalesTeamView', () => {
  it('lists people with role, status, city, languages, open work and two-step state', () => {
    state.staff = [person(), person({ id: 'u2', name: 'Meera Manager', email: 'meera@difai.test', role: 'manager', mfaEnrolled: false, status: 'invited', passwordSetAt: null })];
    const html = renderToStaticMarkup(<SalesTeamView />);
    expect(html).toContain('Sales team · 2');
    expect(html).toContain('Priya Rep');
    expect(html).toContain('Sales rep');
    expect(html).toContain('Sales manager');
    expect(html).toContain('Tamil, English');
    expect(html).toContain('Chennai');
    expect(html).toContain('Open leads');
    expect(html).toContain('To accept');
    expect(html).toContain('<strong>Not set up yet</strong>');
    expect(html).toContain('Invite sent');
    expect(html).toContain('Team rules');
    expect(html).toContain('Round-robin');
    expect(html).toContain('10 minutes');
  });

  it('offers the actions that fit the status', () => {
    const active = buttons(renderToStaticMarkup(<StaffCard m={person()} onLink={() => undefined} />));
    expect(active).toEqual(['Send password link', 'Make manager', 'Pause', 'Remove']);
    const invited = buttons(renderToStaticMarkup(<StaffCard m={person({ status: 'invited', role: 'manager' })} onLink={() => undefined} />));
    expect(invited).toEqual(['Resend invite', 'Make rep', 'Pause', 'Remove']);
    const paused = buttons(renderToStaticMarkup(<StaffCard m={person({ status: 'paused' })} onLink={() => undefined} />));
    expect(paused).toEqual(['Make manager', 'Resume', 'Remove']);
    const removed = renderToStaticMarkup(<StaffCard m={person({ status: 'removed' })} onLink={() => undefined} />);
    expect(buttons(removed)).toEqual([]);
    expect(removed).toContain('Removed');
    expect(removed).not.toContain('Open leads');
  });

  it('shows an empty state with Add person', () => {
    state.staff = [];
    const html = renderToStaticMarkup(<SalesTeamView />);
    expect(html).toContain('No sales staff yet');
    expect(buttons(html).filter((b) => b === 'Add person')).toHaveLength(2);
  });

  it('every button is a 44 px tap target, and no colour is used', () => {
    state.staff = [person()];
    const html = renderToStaticMarkup(<SalesTeamView />);
    for (const b of html.match(/<button[^>]*>/g) ?? []) expect(b).toContain('min-height:44px');
    expect(html).not.toMatch(/--danger|vermillion|#[0-9a-f]{3,6}\b/i);
  });

  it('the remove dialog says where the open work goes', () => {
    expect(removalMessage({ name: 'Ravi' }, { leadsMoved: 3, tasksMoved: 1, meetingsMoved: 0, movedToId: 'm1', movedToName: 'Meera' }))
      .toBe('Ravi is signed out at once and cannot sign in again. Their 3 open leads, 1 open task, 0 scheduled meetings go to Meera. Paid and lost deals stay credited to them.');
    expect(removalMessage({ name: 'Ravi' }, { leadsMoved: 1, tasksMoved: 0, meetingsMoved: 1, movedToId: null }))
      .toContain('go back to Unassigned');
  });

  it('checks the Add person form', () => {
    expect(staffFormProblem({ name: 'A', email: 'a@b.in' })).toBe('Enter the name');
    expect(staffFormProblem({ name: 'Asha', email: 'not-an-email' })).toBe('Enter a valid email');
    expect(staffFormProblem({ name: 'Asha', email: 'asha@difai.in' })).toBeNull();
    expect(statusLabel({ status: 'paused' })).toBe('Paused');
  });
});
