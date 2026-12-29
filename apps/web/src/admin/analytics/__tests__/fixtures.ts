import type { AdminAnalyticsOverview, AdminCommandCenter, AdminLiveNow, AnalyticsChannelRow, CommandBucket } from '@lexdraft/types';

// Fixtures shaped like production on 2026-12-29 (17 sign-ups, 0 paid, AI assistants
// converting best). Used by the render tests and the screenshot harness.

const ch = (channel: AnalyticsChannelRow['channel'], label: string, visitors: number, signups: number, extra: Partial<AnalyticsChannelRow> = {}): AnalyticsChannelRow => ({
  channel, label, visitors, sessions: Math.round(visitors * 1.3), signups, leads: signups, demos: Math.floor(signups / 4), paid: 0, revenueInr: 0,
  conversionRate: visitors ? signups / visitors : 0, previousVisitors: Math.round(visitors * 0.8), previousSignups: Math.max(0, signups - 1), ...extra,
});

const days = Array.from({ length: 30 }, (_, i) => {
  const d = new Date(Date.UTC(2026, 10, 30 + i)).toISOString().slice(0, 10);
  const v = 40 + Math.round(25 * Math.sin(i / 3)) + i * 2;
  return { date: d, visitors: v, sessions: Math.round(v * 1.3), pageViews: v * 3, signups: i % 3 === 0 ? 1 : 0, leads: i % 2, demos: i % 7 === 0 ? 1 : 0, paid: 0, activeUsers: 5 + (i % 6) };
});

export const overviewFixture: AdminAnalyticsOverview = {
  filter: { from: '2026-11-30', to: '2026-12-29', compare: 'previous' },
  trackingSince: '2026-11-01T00:00:00Z',
  kpis: {
    visitors: { value: 2140, previous: 1720 },
    sessions: { value: 2790, previous: 2240 },
    pageViews: { value: 6420, previous: 5100 },
    signups: { value: 17, previous: 9 },
    leads: { value: 16, previous: 8 },
    demos: { value: 4, previous: 5 },
    paid: { value: 0, previous: 0 },
    revenueInr: { value: 0, previous: 0 },
    conversionRate: { value: 17 / 2140, previous: 9 / 1720 },
    dau: { value: 6, previous: 4 },
    wau: { value: 14, previous: 11 },
    mau: { value: 21, previous: 15 },
  },
  series: days,
  channels: [
    ch('organic_search', 'Organic search', 1240, 9),
    ch('paid_social', 'Meta ads (Instagram / Facebook)', 380, 2),
    ch('direct', 'Direct', 300, 1),
    ch('ai_assistant', 'AI assistants (ChatGPT etc.)', 42, 8),
    ch('whatsapp', 'WhatsApp', 90, 1),
    ch('referral', 'Referrals & other websites', 60, 0),
    ch('app', 'Mobile app', 28, 0),
  ],
  sources: [
    { channel: 'organic_search', source: 'google', medium: null, campaign: null, visitors: 1180, signups: 9, leads: 9, paid: 0 },
    { channel: 'paid_social', source: 'instagram', medium: 'paid', campaign: 'dec-awareness', visitors: 300, signups: 2, leads: 2, paid: 0 },
    { channel: 'ai_assistant', source: 'chatgpt.com', medium: null, campaign: null, visitors: 38, signups: 7, leads: 7, paid: 0 },
  ],
  landingPages: [
    { path: '/', entrances: 1400, pageViews: 2100, signups: 10 },
    { path: '/guides/legal-notice-format', entrances: 410, pageViews: 520, signups: 3 },
  ],
  devices: [{ key: 'mobile', visitors: 1500, activeUsers: 12 }, { key: 'desktop', visitors: 600, activeUsers: 9 }, { key: 'tablet', visitors: 40, activeUsers: 0 }],
  platforms: [{ key: 'web', visitors: 2100, activeUsers: 16 }, { key: 'android', visitors: 30, activeUsers: 4 }, { key: 'ios', visitors: 10, activeUsers: 1 }],
  funnel: [
    { key: 'visited', label: 'Visited', count: 2140, previous: 1720 },
    { key: 'signup_started', label: 'Started sign-up', count: 46, previous: 30 },
    { key: 'signed_up', label: 'Signed up', count: 17, previous: 9 },
    { key: 'demo_booked', label: 'Booked a demo', count: 4, previous: 5 },
    { key: 'paid', label: 'Paid', count: 0, previous: 0 },
    { key: 'first_draft', label: 'First AI draft', count: 0, previous: 0 },
  ],
};

export const liveFixture: AdminLiveNow = {
  at: new Date().toISOString(),
  usersOnline: 3,
  visitorsOnline: 7,
  users: [
    { userId: 'u1', name: 'Adv. Priya Raman', email: 'priya@example.in', firmName: 'Raman Chambers', platform: 'web', path: '/app/draft', lastSeenAt: new Date(Date.now() - 40_000).toISOString() },
    { userId: 'u2', name: 'Karthik S', email: 'karthik@example.in', firmName: null, platform: 'android', path: '/app/cases/123', lastSeenAt: new Date(Date.now() - 120_000).toISOString() },
    { userId: 'u3', name: 'Meera Iyer', email: 'meera@example.in', firmName: 'Iyer & Co', platform: 'ios', path: '/app/dashboard', lastSeenAt: new Date(Date.now() - 200_000).toISOString() },
  ],
  pages: [{ path: '/', count: 4 }, { path: '/pricing', count: 2 }, { path: '/app/draft', count: 1 }],
  channels: [{ channel: 'organic_search', count: 4 }, { channel: 'paid_social', count: 2 }, { channel: 'ai_assistant', count: 1 }],
};

const bucket = (b: Partial<CommandBucket> & Pick<CommandBucket, 'key' | 'label'>): CommandBucket => ({
  hint: '', severity: 'info', count: 0, items: [], to: '/admin', ...b,
});
const ago = (h: number) => new Date(Date.now() - h * 3600_000).toISOString();

export const commandFixture: AdminCommandCenter = {
  at: new Date().toISOString(),
  buckets: [
    bucket({ key: 'payment_problems', label: 'Payment problems', severity: 'urgent', to: '/admin/billing' }),
    bucket({ key: 'leads_uncontacted', label: 'New leads not contacted', hint: 'Came in over 24 hours ago and nobody has called or messaged.', severity: 'urgent', count: 16, to: '/admin/sales/leads',
      items: [
        { id: 'l1', title: 'Adv. Suresh Kumar', detail: 'Sign-up · Madurai', at: ago(50), to: '/admin/sales?lead=l1' },
        { id: 'l2', title: 'Divya N', detail: 'Sign-up', at: ago(30), to: '/admin/sales?lead=l2' },
      ] }),
    bucket({ key: 'followups_due', label: 'Follow-ups due', severity: 'today', to: '/admin/sales/leads' }),
    bucket({ key: 'sales_tasks', label: 'Sales tasks due', severity: 'today', count: 2, to: '/admin/sales/tasks',
      items: [{ id: 't1', title: 'Call back about Chambers plan', detail: 'Divya N', at: ago(-3), to: '/admin/sales?lead=l2' }] }),
    bucket({ key: 'demos', label: 'Demo calls', severity: 'today', count: 1, hint: '1 today, 0 later this week.', to: '/admin/demo-requests',
      items: [{ id: 'd1', title: 'Rajesh Advocates', detail: 'Rajesh & Associates', at: ago(-2), to: '/admin/demo-requests' }] }),
    bucket({ key: 'plans_ending', label: 'Plans ending in 7 days', severity: 'today', to: '/admin/billing' }),
    bucket({ key: 'free_accounts', label: 'Free accounts', severity: 'info', count: 1, to: '/admin/complimentary',
      items: [{ id: 'f1', title: 'Adv. GDR', detail: 'Advocate · free until', at: '2036-12-28T00:00:00Z', to: '/admin/firms/f1' }] }),
    bucket({ key: 'templates_unapproved', label: 'WhatsApp messages without an approved template', severity: 'info', count: 3, to: '/admin/sales/templates',
      items: [{ id: 'm1', title: 'Day 1 welcome', detail: 'welcome_day1', at: null, to: '/admin/sales/templates' }] }),
    bucket({ key: 'errors_24h', label: 'New errors (24 hours)', severity: 'info', unavailable: true, to: '/admin/errors' }),
  ],
  unpaidSignups: {
    total: 17,
    uncontacted: 16,
    items: [
      { userId: 'u1', firmId: 'f1', name: 'Adv. Suresh Kumar', email: 'suresh@example.in', phone: '+919840012345', planPicked: 'Advocate', checkoutStarted: true, signedUpAt: ago(50), daysSince: 2, leadId: 'l1', lastContactAt: null },
      { userId: 'u2', firmId: 'f2', name: 'Divya N', email: 'divya@example.in', phone: null, planPicked: null, checkoutStarted: false, signedUpAt: ago(30), daysSince: 1, leadId: 'l2', lastContactAt: null },
      { userId: 'u3', firmId: 'f3', name: 'Mohan Das', email: 'mohan@example.in', phone: '9876543210', planPicked: 'Chambers', checkoutStarted: false, signedUpAt: ago(200), daysSince: 8, leadId: null, lastContactAt: ago(20) },
    ],
  },
  responseTime: { days: 90, leads: 16, contacted: 0, uncontacted: 16, medianHours: null, within24hRate: 0 },
  metaAds: { dailyInr: 200, startedOn: '2026-12-20', endedOn: null, updatedAt: ago(5) },
  leads: {
    total: 16,
    newLast7Days: 6,
    bySource: [{ key: 'SIGNUP', label: 'Sign-up', count: 13 }, { key: 'DEMO', label: 'Demo booking', count: 3 }],
    byStage: [
      { key: 'NEW', label: 'New', count: 16, value: 11184 },
      { key: 'CONTACTED', label: 'Contacted', count: 0, value: 0 },
      { key: 'QUALIFIED', label: 'Qualified', count: 0, value: 0 },
      { key: 'DEMO_BOOKED', label: 'Demo booked', count: 0, value: 0 },
      { key: 'DEMO_DONE', label: 'Demo done', count: 0, value: 0 },
      { key: 'PLAN_CHOSEN', label: 'Plan chosen', count: 0, value: 0 },
      { key: 'WON', label: 'Paid', count: 0, value: 0 },
      { key: 'LOST', label: 'Lost', count: 0, value: 0 },
    ],
  },
  signupChannels: {
    days: 30, total: 17, unknown: 2,
    rows: [
      { channel: 'organic_search', label: 'Organic search', count: 7 },
      { channel: 'ai_assistant', label: 'AI assistants (ChatGPT etc.)', count: 5 },
      { channel: 'paid_social', label: 'Meta ads (Instagram / Facebook)', count: 2 },
      { channel: 'direct', label: 'Direct', count: 1 },
    ],
  },
};
