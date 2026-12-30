/** complimentary-accounts.md: the free accounts list shows who, plan, credits
 *  used vs allowance, last active, who gave it and why, the end, and the open
 *  follow-up tasks. */
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import type { AdminComplimentaryAccount, AdminComplimentaryList } from '@lexdraft/types';
import type * as BillingQueries from '../../billing-queries';

const state = vi.hoisted(() => ({ list: null as AdminComplimentaryList | null }));
vi.mock('@/store/ui', () => ({ useUIStore: (sel: (s: { showToast: () => void }) => unknown) => sel({ showToast: () => undefined }) }));
vi.mock('@tanstack/react-query', async (orig) => ({ ...(await orig<object>()), useQuery: () => ({ data: undefined }) }));
vi.mock('../../billing-queries', async (orig) => {
  const real = await orig<typeof BillingQueries>();
  const m = () => ({ mutate: () => undefined, isPending: false, isError: false, error: null });
  return {
    ...real,
    useComplimentary: () => ({ data: state.list, isLoading: false, isError: false, error: null }),
    useGrantComplimentary: m, useUpdateComplimentary: m, useEndComplimentary: m, useCompTaskDone: m,
  };
});

import { ago, ComplimentaryView } from '../ComplimentaryView';

const account = (over: Partial<AdminComplimentaryAccount> = {}): AdminComplimentaryAccount => ({
  firmId: 'f1', firmName: 'Rao Chambers', ownerId: 'u1', ownerName: 'Asha Rao', ownerEmail: 'asha@example.test', ownerPhone: '+919876543210',
  plan: 'advocate', planLabel: 'Advocate', creditsPerMonth: 100000, creditsUsedThisMonth: 42, lastActiveAt: null,
  grantedAt: '2026-12-28T10:00:00Z', grantedBy: 'Support', note: 'Bar association office bearer', requestedBy: 'Riyaz',
  until: null, endedAt: null, state: 'active', leadId: 'l1',
  openTasks: [{ id: 't1', title: 'Free account · Asha Rao: welcome call, check they can sign in', dueAt: '2026-12-30T10:00:00Z', done: false, overdue: false }],
  ...over,
});
const render = () => renderToStaticMarkup(<MemoryRouter><ComplimentaryView /></MemoryRouter>);

describe('ComplimentaryView', () => {
  it('lists a free account with usage, who gave it, why, the end and its open task', () => {
    state.list = { items: [account()], summary: { active: 1, endingSoon: 0, ended: 0, openTasks: 1, overdueTasks: 0 } };
    const html = render();
    expect(html).toContain('Free accounts');
    expect(html).toContain('Give a free account');
    expect(html).toContain('Asha Rao');
    expect(html).toContain('Unlimited (fair use)');
    expect(html).toContain('by Support');
    expect(html).toContain('Bar association office bearer');
    expect(html).toContain('Asked by Riyaz');
    expect(html).toContain('No end date');
    expect(html).toContain('welcome call, check they can sign in');
    expect(html).toContain('>Extend<');
    expect(html).toContain('>End<');
  });

  it('hides ended accounts from "Free now"', () => {
    state.list = { items: [account({ state: 'ended', endedAt: '2026-12-29T00:00:00Z', firmId: 'f2', ownerName: 'Gone Person' })],
      summary: { active: 0, endingSoon: 0, ended: 1, openTasks: 0, overdueTasks: 0 } };
    const html = render();
    expect(html).not.toContain('Gone Person');
    expect(html).toContain('No free accounts right now');
  });
});

describe('Free accounts dates (admin polish 2026-12-29)', () => {
  it('"Given" is one line with the day only; the end is a day, never a time', () => {
    state.list = { items: [account({ until: '2027-06-27T00:00:00Z', state: 'active' })], summary: { active: 1, endingSoon: 0, ended: 0, openTasks: 1, overdueTasks: 0 } };
    const html = render();
    expect(html).toMatch(/title="Given 28 Dec 2026 by Support[^"]*"><div style="white-space:nowrap">28 Dec 2026<\/div><div class="muted"[^>]*>by Support<\/div><\/td>/);
    expect(html).toContain('Until 27 Jun 2027');
    expect(html).not.toMatch(/5:30|am<|pm</);
  });
});

describe('last active by India calendar day (fix round 2)', () => {
  const now = new Date('2026-12-30T04:00:00Z'); // 30 Dec, 9:30 am IST
  it('counts calendar days, not 24-hour blocks', () => {
    expect(ago('2026-12-29T19:00:00Z', now)).toBe('Today'); // 30 Dec 00:30 IST
    expect(ago('2026-12-29T17:00:00Z', now)).toBe('Yesterday'); // 29 Dec 22:30 IST
    expect(ago('2026-12-27T04:00:00Z', now)).toBe('3 days ago');
    expect(ago(null, now)).toBe('Not tracked before 29 Dec 2026');
    expect(ago(null, now, '2026-12-29T10:00:00Z')).toBe('No activity yet');
  });
});
