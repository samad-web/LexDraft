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

import { AdminDashboardView } from '../../views/AdminDashboardView';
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
  it('has each answer in its own titled row', () => {
    const t = text(render(<AdminDashboardView />));
    for (const h of ['Live now', 'Today’s to-do', 'Where people come from', 'Leads by source and stage', 'Money coming in', 'Is DifAi being used', 'Recent admin activity']) {
      expect(t).toContain(h);
    }
    expect(t).toMatch(/Good (morning|afternoon|evening), Salman/);
  });

  it('leads the to-do with the call list and the response-time figure', () => {
    const t = text(render(<AdminDashboardView />));
    expect(t.indexOf('Signed up, not paid: call them')).toBeLessThan(t.indexOf('New leads not contacted'));
    expect(t).toContain('Lead response time');
    expect(t).toContain('No calls yet');
    expect(t).toContain('16 waiting');
  });

  it('shows the channel insight (AI assistants convert best) and marks the row', () => {
    const html = render(<AdminDashboardView />);
    expect(text(html)).toMatch(/AI assistants \(ChatGPT etc\.\) turns 19% of visitors into sign-ups/);
    expect(text(html)).toContain('Google search: 0.7%');
    expect(html).toContain('Best sign-up rate');
  });

  it('Meta ads card works out the cost per sign-up from the typed-in spend', () => {
    const t = text(render(<AdminDashboardView />));
    expect(t).toContain('Meta ads (Instagram / Facebook)');
    expect(t).toMatch(/₹200 a day × \d+ days/);
    expect(t).toContain('Cost per sign-up');
  });

  it('KPIs show change vs the previous period in words, not colour', () => {
    const html = render(<AdminDashboardView />);
    expect(html).toContain('up 24% on the previous period');
    expect(html).not.toMatch(/color:\s*(red|green|#[0-9a-f]{3,6})/i);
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
    for (const id of ['acc-todo', 'acc-acq', 'acc-leads', 'acc-rev', 'acc-users']) {
      expect(html).toContain(`href="#${id}-h"`);
      expect(html).toContain(`id="${id}-h"`);
    }
  });
});

describe('To-do helpers', () => {
  it('open buckets first by severity, empty and unavailable ones in "All clear"', () => {
    const { open, clear } = sortBuckets(commandFixture.buckets);
    expect(open.map((b) => b.key)).toEqual(['leads_uncontacted', 'sales_tasks', 'demos', 'free_accounts', 'templates_unapproved']);
    expect(clear.map((b) => b.key)).toContain('errors_24h');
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
