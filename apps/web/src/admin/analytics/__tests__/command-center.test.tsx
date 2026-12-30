/** admin-command-center.md: Overview, Traffic and Live render from the contract,
 *  fall back to a friendly "after the next update" when /admin/analytics 404s,
 *  and lead with the people to call. Static render, fixtures only. */
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { commandFixture, liveFixture, overviewFixture } from './fixtures';

const notFound = Object.assign(new Error('Not found'), { response: { status: 404 } });
const state = vi.hoisted(() => ({ analytics: 'data' as 'data' | '404', live: 'data' as 'data' | '404', command: 'data' as 'data' | 'loading' }));

vi.mock('@/store/ui', () => ({ useUIStore: (sel: (s: { showToast: () => void; theme: string }) => unknown) => sel({ showToast: () => undefined, theme: 'light' }) }));
vi.mock('@/store/auth', () => ({ useAuthStore: (sel: (s: { user: { name: string } }) => unknown) => sel({ user: { name: 'Adv. Salman Khan' } }) }));
vi.mock('../queries', async (orig) => {
  const real = await orig<typeof import('../queries')>();
  return {
    ...real,
    useAnalyticsOverview: () => (state.analytics === '404'
      ? { data: undefined, error: notFound, isError: true, isLoading: false, refetch: () => undefined }
      : { data: overviewFixture, error: null, isError: false, isLoading: false, refetch: () => undefined }),
    useLiveNow: () => (state.live === '404'
      ? { data: undefined, error: notFound, isError: true, isLoading: false, refetch: () => undefined }
      : { data: liveFixture, error: null, isError: false, isLoading: false, refetch: () => undefined }),
    useCommandCenter: () => (state.command === 'loading'
      ? { data: undefined, error: null, isError: false, isLoading: true, refetch: () => undefined }
      : { data: commandFixture, error: null, isError: false, isLoading: false, refetch: () => undefined }),
  };
});
vi.mock('../../queries', () => ({
  usePlatformStats: () => ({ data: { firms: { total: 20, active: 18, suspended: 2 }, users: { total: 25, active: 22, superadmins: 1 }, mrrInr: 0, caseCount: 41, recentAudit: [] }, isLoading: false }),
  useComposeQuality: () => ({ data: { rows: [] } }),
}));

import { AdminDashboardView, OVERVIEW_SECTIONS, auditTargetText, channelRemainderRows, leadValueNote, notPaidBreakdown, topChannels } from '../../views/AdminDashboardView';
import { TrafficView } from '../../views/TrafficView';
import { LiveView } from '../../views/LiveView';
import { sortBuckets } from '../NeedsAttention';
import { CallList } from '../CallList';
import { bestChannel } from '../Insight';

const render = (ui: ReactNode, path = '/admin') => renderToStaticMarkup(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { enabled: false } } })}>
    <MemoryRouter initialEntries={[path]}>{ui}</MemoryRouter>
  </QueryClientProvider>,
);
const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&#x27;|&#39;/g, "'").replace(/\s+/g, ' ');

beforeEach(() => { state.analytics = 'data'; state.live = 'data'; state.command = 'data'; });

describe('Overview', () => {
  it('follows the owner order: business today, to-do, channels, revenue, leads, activity, admin log last', () => {
    const t = text(render(<AdminDashboardView />));
    const heads = OVERVIEW_SECTIONS.map(([, h]) => h);
    expect(heads).toEqual(['Business today', 'Needs you today', 'Where people come from', 'Revenue & plans', 'Leads', 'Activity', 'Recent admin activity']);
    // Section headings appear in that order (after the jump links, which repeat them).
    const body = t.slice(t.indexOf('At a glance'));
    const at = heads.map((h) => body.indexOf(h));
    expect(at.every((i) => i >= 0)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
    expect(t).toMatch(/Good (morning|afternoon|evening), Salman/);
  });

  it('Business today: six tiles, each linked, MRR first', () => {
    const html = render(<AdminDashboardView />);
    const strip = html.slice(html.indexOf('acc-kpis--6'), html.indexOf('id="acc-todo-h"'));
    for (const l of ['Monthly revenue', 'Paying firms', 'Sign-ups', 'Not paid yet (90 days)', 'Free accounts', 'Active users today']) expect(text(strip)).toContain(l);
    expect((strip.match(/class="acc-kpi acc-kpi--link/g) ?? []).length).toBe(6);
    for (const to of ['/admin/billing', '/admin/firms?status=paying', '/admin/users', '/admin/firms?status=unpaid,trial,trial_ended,past_due&amp;days=90', '/admin/complimentary', '/admin/live']) expect(strip).toContain(`href="${to}"`);
    // Sign-ups compare with the previous period, in words.
    expect(strip).toContain('up 89% on the previous period');
  });

  it('call list shows the newest 5 with "See all", plus never contacted and response time on two short lines', () => {
    const html = render(<AdminDashboardView />);
    const t = text(html);
    expect(t).toContain('Not paid yet: call them');
    expect(t).toMatch(/not contacted by a person yet \(open lead over 24 h old: no call, message or stage update\)/);
    expect(t).toContain('Lead response time: no calls yet');
    // Fix round 4: counts on one line, the response time on the next.
    const note = html.slice(html.indexOf('Not paid yet: call them'));
    expect((note.match(/class="acc-note-line"/g) ?? []).length).toBeGreaterThanOrEqual(2);
  });

  it('channels are a short summary linking to Traffic & sources (no duplicated chart, table or filters)', () => {
    const html = render(<AdminDashboardView />);
    const t = text(html);
    expect(t).toContain('Top channels');
    expect(html).toContain('href="/admin/traffic"');
    expect(t).not.toContain('Cost per sign-up');
    expect(t).not.toContain('From first visit to paying');
    expect(html).not.toContain('Came from</label>'); // no channel / platform / device filters on the Overview
    expect(t).toContain('Compare with previous period'); // the period control stays in the header
  });

  it('money figures say what they are', () => {
    const t = text(render(<AdminDashboardView />));
    expect(t).toContain('MRR, ex-GST');
    expect(t).toMatch(/expected monthly value of open leads \(not revenue\)/);
    expect(t).toContain('not comparable with MRR');
    expect(t).not.toContain('Land Records'); // moved to Configuration → Feature switches
  });

  it('lead values: lost is lost potential value', () => {
    expect(leadValueNote('LOST', 1398)).toBe('₹1,398 a month lost potential value');
    expect(leadValueNote('WON', 12087)).toBe('₹12,087 a month in lead values (not MRR)');
    expect(leadValueNote('NEW', 699)).toBe('₹699 a month expected value');
    expect(leadValueNote('NEW', 0)).toBeUndefined();
  });

  it('top channels: most sign-ups first, empty channels left out', () => {
    const rows = topChannels([
      { channel: 'a', signups: 1, visitors: 900 }, { channel: 'b', signups: 5, visitors: 10 },
      { channel: 'c', signups: 0, visitors: 0 }, { channel: 'd', signups: 1, visitors: 1000 },
    ]);
    expect(rows.map((r) => r.channel)).toEqual(['b', 'd', 'a']);
  });

  it('top channels add up to the header: the rest in "Other channels", no source in its own row (fix round 4)', () => {
    const all = [
      { channel: 'a', signups: 9, visitors: 90, paid: 2 }, { channel: 'b', signups: 7, visitors: 80, paid: 1 },
      { channel: 'c', signups: 5, visitors: 70, paid: 0 }, { channel: 'd', signups: 3, visitors: 60, paid: 1 },
      { channel: 'e', signups: 2, visitors: 50, paid: 0 }, { channel: 'f', signups: 1, visitors: 40, paid: 1 },
      { channel: 'g', signups: 0, visitors: 0, paid: 1 }, { channel: 'h', signups: 0, visitors: 0, paid: 0 },
    ];
    const top = topChannels(all, 5);
    const extra = channelRemainderRows(all, top, { signups: 4, paid: 1 });
    expect(extra).toEqual([
      { channel: '__other', label: 'Other channels (2)', signups: 1, visitors: 40, paid: 2 },
      { channel: '__unknown', label: 'No source recorded', signups: 4, visitors: 0, paid: 1 },
    ]);
    const rows = [...top, ...extra];
    const total = (k: 'signups' | 'paid') => rows.reduce((n, r) => n + r[k], 0);
    expect(total('signups')).toBe(27 + 4);
    expect(total('paid')).toBe(6 + 1);
    // Five channels or fewer and every source known: no extra rows.
    expect(channelRemainderRows(all.slice(0, 5), topChannels(all.slice(0, 5)), { signups: 0, paid: 0 })).toEqual([]);
  });

  it('before tracking is live: friendly note, sign-ups by came-from, nothing broken', () => {
    state.analytics = '404';
    state.live = '404';
    const t = text(render(<AdminDashboardView />));
    expect(t).toContain('Visitor tracking starts after the next update');
    expect(t).toContain('Sign-ups by where they came from');
    expect(t).toContain('Live users appear here after the next update');
    expect(t).not.toContain('Could not load visitor numbers');
    expect(t).not.toContain('Could not load live users');
  });

  it('jump links point at the section headings', () => {
    const html = render(<AdminDashboardView />);
    for (const [id] of OVERVIEW_SECTIONS) {
      expect(html).toContain(`href="#${id}-h"`);
      expect(html).toContain(`id="${id}-h"`);
    }
  });
});

describe('To-do helpers', () => {
  it('open buckets first by severity, empty and unavailable ones in "All clear"', () => {
    const { open, clear } = sortBuckets(commandFixture.buckets);
    expect(open.map((b) => b.key)).toEqual(['leads_uncontacted', 'sales_tasks', 'demos', 'templates_unapproved']);
    expect(clear.map((b) => b.key)).toContain('errors_24h');
    // Free accounts are a business number (the Overview tile), not a to-do.
    expect([...open, ...clear].map((b) => b.key)).not.toContain('free_accounts');
  });

  it('"Not paid yet" tile: one line per status, zeros left out', () => {
    expect(notPaidBreakdown({ days: 90, total: 5, uncontacted: 1, items: [], byStatus: { unpaid: 3, trial: 1, trial_ended: 0, past_due: 1 } }))
      .toBe('3 never paid · 1 trial running · 1 payment failed');
    expect(notPaidBreakdown({ days: 90, total: 0, uncontacted: 0, items: [], byStatus: { unpaid: 0, trial: 0, trial_ended: 0, past_due: 0 } }))
      .toBe('everyone who signed up is paying or on a free account');
  });

  it('recent admin activity names the target, never a raw id', () => {
    expect(auditTargetText({ targetType: 'firm', targetId: 'f1', targetName: 'Nair & Associates' })).toBe('Nair & Associates');
    expect(auditTargetText({ targetType: 'user', targetId: 'u1', targetName: 'Asha', targetFirmName: 'Nair & Associates' })).toBe('Asha · Nair & Associates');
    expect(auditTargetText({ targetType: 'platform', targetId: null })).toBe('Whole platform');
    expect(auditTargetText({ targetType: 'firm', targetId: '529b8a38-3862-4051-8b0a-dcbca4dc0293' })).not.toContain('529b8a38');
  });

  it('call list: plan, payment page, days, call / WhatsApp / lead actions', () => {
    const html = render(<CallList data={commandFixture.unpaidSignups} />);
    expect(html).toContain('href="tel:+919840012345"');
    expect(html).toContain('https://wa.me/919840012345');
    expect(html).toContain('href="/admin/sales?lead=l1"');
    expect(html).toContain('href="/admin/firms/f3"');
    const t = text(html);
    expect(t).toContain('No plan picked');
    expect(t).toContain('Reached it');
    expect(t).toContain('8 days ago');
  });

  it('call list empty state is encouraging', () => {
    expect(text(render(<CallList data={{ total: 0, uncontacted: 0, items: [] }} />))).toContain('Nobody to chase today');
  });

  it('best channel needs enough visitors', () => {
    expect(bestChannel(overviewFixture.channels)?.channel).toBe('ai_assistant');
    expect(bestChannel([{ ...overviewFixture.channels[3]!, visitors: 5 }])).toBeNull();
  });
});

describe('Traffic & sources', () => {
  it('channels, sources, landing pages, devices, platforms and the funnel, each with CSV', () => {
    const html = render(<TrafficView />, '/admin/traffic?range=7d');
    const t = text(html);
    for (const h of ['Where visitors came from', 'Sources and campaigns', 'First page people saw', 'Platform', 'Device', 'From first visit to first draft']) expect(t).toContain(h);
    expect((html.match(/as a spreadsheet \(CSV\)/g) ?? []).length).toBeGreaterThanOrEqual(5);
    expect(t).toContain('dec-awareness');
    expect(t).toContain('iPhone app');
  });

  it('people with no known source show as an "Unknown source" line under the channels', () => {
    const o = overviewFixture as typeof overviewFixture & { unattributed?: unknown };
    o.unattributed = { signups: 6, leads: 5, demos: 0, paid: 0, revenueInr: 0 };
    try {
      expect(text(render(<TrafficView />, '/admin/traffic'))).toMatch(/Unknown source: 6 sign-ups, 5 leads, 0 paid/);
    } finally {
      delete o.unattributed;
    }
    expect(text(render(<TrafficView />, '/admin/traffic'))).not.toContain('Unknown source');
  });

  it('404: tracking note instead of an error', () => {
    state.analytics = '404';
    expect(text(render(<TrafficView />, '/admin/traffic'))).toContain('Visitor tracking starts after the next update');
  });
});

describe('Live users', () => {
  it('lists who is signed in with platform and page', () => {
    const t = text(render(<LiveView />, '/admin/live'));
    expect(t).toContain('Adv. Priya Raman');
    expect(t).toContain('Android app');
    expect(t).toContain('Draft');
    expect(t).toContain('Pages open now');
  });

  it('404: friendly note', () => {
    state.live = '404';
    expect(text(render(<LiveView />, '/admin/live'))).toContain('Live users appear after the next update');
  });
});
