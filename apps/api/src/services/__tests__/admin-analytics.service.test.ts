import { describe, expect, it } from 'vitest';
import { attribute, buildOverview, type OverviewRaw, type PersonRow, type SessAggRow } from '../admin-analytics.service';
import { parsePeriod } from '../../lib/analytics-period';

// build-docs/features/admin-analytics.md

const TODAY = '2026-12-29';
const p = parsePeriod({ from: '2026-12-01', to: '2026-12-07' }, TODAY);
const ist = (day: string, hh = '12') => new Date(`${day}T${hh}:00:00+05:30`);

/** A GROUPING SETS row: everything not given is "not grouped" (g* = 1). */
function agg(period: 'cur' | 'prev', cols: Partial<SessAggRow>, visitors: number, sessions = visitors, page_views = sessions * 2): SessAggRow {
  return {
    period, day: null, channel: null, source: null, medium: null, campaign: null, landing_path: null, device: null, platform: null,
    gd: cols.day ? 0 : 1, gc: cols.channel ? 0 : 1, gs: cols.source ? 0 : 1, gl: cols.landing_path ? 0 : 1,
    gdev: cols.device ? 0 : 1, gp: cols.platform ? 0 : 1, visitors, sessions, page_views, ...cols,
  };
}

const raw = (extra: Partial<OverviewRaw> = {}): OverviewRaw => ({
  sessions: [
    agg('cur', {}, 100, 120, 300),
    agg('prev', {}, 50, 60, 150),
    agg('cur', { day: '2026-12-01' }, 40),
    agg('cur', { day: '2026-12-07' }, 60),
    agg('cur', { channel: 'organic_search' }, 70),
    agg('cur', { channel: 'whatsapp' }, 30),
    agg('prev', { channel: 'organic_search' }, 50),
    agg('cur', { channel: 'organic_search', source: 'google.com' }, 70),
    agg('cur', { channel: 'whatsapp', source: 'whatsapp', campaign: 'nurture' }, 30),
    agg('cur', { landing_path: '/bail-application-format' }, 55),
    agg('cur', { device: 'mobile' }, 80),
    agg('cur', { device: 'desktop' }, 20),
    agg('cur', { platform: 'web' }, 100),
  ],
  pathViews: [{ path: '/bail-application-format', n: 90 }],
  signupStarted: [{ period: 'cur', n: 12 }, { period: 'prev', n: 4 }],
  people: [
    { kind: 'signup', at: ist('2026-12-01'), cf: { ref: 'www.google.com', landing: '/bail-application-format' }, hasDraft: true },
    { kind: 'signup', at: ist('2026-12-07'), cf: { utm_source: 'whatsapp', utm_campaign: 'nurture', vid: 'vid_whatsapp_1' } },
    { kind: 'signup', at: ist('2026-12-03'), cf: null },
    { kind: 'signup', at: ist('2026-11-28'), cf: { ref: 'www.google.com' } },
    { kind: 'lead', at: ist('2026-12-02'), cf: null, leadSource: 'WHATSAPP' },
    { kind: 'lead', at: ist('2026-12-02'), cf: null, leadSource: 'MANUAL' },
    { kind: 'demo', at: ist('2026-12-04'), cf: { ref: 'chatgpt.com' } },
    { kind: 'paid', at: ist('2026-12-05'), cf: { ref: 'www.google.com' }, revenuePaise: 69_900 },
    // Outside both halves: ignored.
    { kind: 'signup', at: ist('2026-12-08', '01'), cf: null },
  ],
  visits: [{ vid: 'vid_whatsapp_1', channel: 'whatsapp', source: 'whatsapp', medium: null, campaign: 'nurture', landing_path: '/', platform: 'web', device: 'mobile' }],
  activity: { dau: 5, wau: 9, mau: 14, pdau: 3, pwau: 6, pmau: 10 },
  activeByDay: [{ key: '2026-12-07', n: 5 }],
  activeByPlatform: [{ key: 'web', n: 10 }, { key: 'android', n: 4 }],
  activeByDevice: [{ key: 'mobile', n: 8 }],
  trackingSince: new Date('2026-11-01T00:00:00Z'),
  ...extra,
});

describe('buildOverview', () => {
  it('KPIs with the previous period', () => {
    const o = buildOverview(p, raw());
    expect(o.filter).toEqual({ from: '2026-12-01', to: '2026-12-07', compare: 'previous' });
    expect(o.kpis.visitors).toEqual({ value: 100, previous: 50 });
    expect(o.kpis.sessions).toEqual({ value: 120, previous: 60 });
    expect(o.kpis.pageViews).toEqual({ value: 300, previous: 150 });
    expect(o.kpis.signups).toEqual({ value: 3, previous: 1 });
    expect(o.kpis.leads).toEqual({ value: 2, previous: 0 });
    expect(o.kpis.demos).toEqual({ value: 1, previous: 0 });
    expect(o.kpis.paid).toEqual({ value: 1, previous: 0 });
    expect(o.kpis.revenueInr).toEqual({ value: 699, previous: 0 });
    // Sign-up rate: only sign-ups whose browser was tracked as a visitor (1 of 3 here) over visitors.
    expect(o.kpis.trackedSignups).toEqual({ value: 1, previous: 0 });
    expect(o.kpis.conversionRate).toEqual({ value: 0.01, previous: 0 });
    expect(o.signupRateKnown).toBe(true);
    expect(o.kpis.dau).toEqual({ value: 5, previous: 3 });
    expect(o.kpis.mau).toEqual({ value: 14, previous: 10 });
    expect(o.trackingSince).toBe('2026-11-01T00:00:00.000Z');
  });

  it('the sign-up rate is unknown when the period starts before visit tracking', () => {
    const o = buildOverview(p, raw({ trackingSince: new Date('2026-12-03T16:34:00Z') }));
    expect(o.signupRateKnown).toBe(false);
    expect(buildOverview(p, raw({ trackingSince: null })).signupRateKnown).toBe(false);
  });

  it('a series point for every day of the period', () => {
    const o = buildOverview(p, raw());
    expect(o.series.map((d) => d.date)).toEqual(p.dates);
    expect(o.series[0]).toMatchObject({ date: '2026-12-01', visitors: 40, signups: 1 });
    expect(o.series[6]).toMatchObject({ date: '2026-12-07', visitors: 60, signups: 1, activeUsers: 5 });
    expect(o.series[2]).toMatchObject({ date: '2026-12-03', visitors: 0, signups: 1 });
  });

  it('channels: visits and people side by side; unknown sources apart', () => {
    const o = buildOverview(p, raw());
    const search = o.channels.find((c) => c.channel === 'organic_search')!;
    expect(search).toMatchObject({ label: 'Organic search', visitors: 70, signups: 1, paid: 1, revenueInr: 699, previousVisitors: 50, previousSignups: 1 });
    // The Google sign-up came with no tracked visit: not in the rate.
    expect(search).toMatchObject({ trackedSignups: 0, conversionRate: 0 });
    expect(o.channels.find((c) => c.channel === 'whatsapp')!.conversionRate).toBeCloseTo(1 / 30, 4);
    expect(o.channels.find((c) => c.channel === 'whatsapp')).toMatchObject({ visitors: 30, signups: 1, leads: 1 });
    expect(o.channels.find((c) => c.channel === 'ai_assistant')).toMatchObject({ visitors: 0, demos: 1 });
    expect(o.channels[0]!.channel).toBe('organic_search');
    expect(o.unattributed).toEqual({ signups: 1, leads: 1, demos: 0, paid: 0, revenueInr: 0 });
  });

  it('sources and landing pages', () => {
    const o = buildOverview(p, raw());
    expect(o.sources.find((s) => s.source === 'whatsapp' && s.campaign === 'nurture')).toMatchObject({ channel: 'whatsapp', visitors: 30, signups: 1, leads: 0 });
    // The WhatsApp lead has no campaign tag: its own row.
    expect(o.sources.find((s) => s.source === 'whatsapp' && s.campaign === null)).toMatchObject({ visitors: 0, leads: 1 });
    expect(o.landingPages[0]).toEqual({ path: '/bail-application-format', entrances: 55, pageViews: 90, signups: 1 });
  });

  it('devices, platforms and the funnel', () => {
    const o = buildOverview(p, raw());
    expect(o.devices).toEqual([{ key: 'mobile', visitors: 80, activeUsers: 8 }, { key: 'desktop', visitors: 20, activeUsers: 0 }]);
    expect(o.platforms).toEqual([{ key: 'web', visitors: 100, activeUsers: 10 }, { key: 'android', visitors: 0, activeUsers: 4 }]);
    expect(o.funnel.map((s) => [s.key, s.count, s.previous])).toEqual([
      // Context numbers (prospect browsers), then ONE cohort: the 3 sign-ups of the period.
      ['visited', 100, 50], ['signup_started', 12, 4], ['signed_up', 3, 1], ['demo_booked', 0, 0], ['paid', 0, 0], ['first_draft', 1, 0],
    ]);
    expect(o.funnel.filter((s) => s.context).map((s) => s.key)).toEqual(['visited', 'signup_started']);
  });

  it('funnel cohort: steps are shares of the sign-ups, never above 100%, whatever the period\'s demo / payment events', () => {
    const o = buildOverview(p, raw({
      people: [
        { kind: 'signup', at: ist('2026-12-02'), cf: null, bookedDemo: true, hasPaid: true, hasDraft: true },
        { kind: 'signup', at: ist('2026-12-03'), cf: null, bookedDemo: true, hasPaid: false, hasDraft: false },
        // Five demo bookings and four payments by other people in the period: not in the cohort.
        ...Array.from({ length: 5 }, (): PersonRow => ({ kind: 'demo', at: ist('2026-12-04'), cf: null })),
        ...Array.from({ length: 4 }, (): PersonRow => ({ kind: 'paid', at: ist('2026-12-05'), cf: null, revenuePaise: 100_000 })),
      ],
    }));
    const step = (k: string) => o.funnel.find((s) => s.key === k)!;
    expect(step('signed_up').count).toBe(2);
    expect(step('demo_booked').count).toBe(2);
    expect(step('paid').count).toBe(1);
    expect(step('first_draft').count).toBe(1);
    for (const s of o.funnel.filter((x) => !x.context)) expect(s.count).toBeLessThanOrEqual(step('signed_up').count);
    // The KPIs still count the period's events.
    expect(o.kpis.demos.value).toBe(5);
    expect(o.kpis.paid.value).toBe(4);
  });

  it('funnel cohort without compare has no previous values', () => {
    const o = buildOverview(parsePeriod({ from: '2026-12-01', to: '2026-12-07', compare: 'none' }, TODAY), raw());
    expect(o.funnel.filter((s) => !s.context).every((s) => s.previous === null)).toBe(true);
  });

  it('a channel filter keeps only that channel\'s people', () => {
    const o = buildOverview(parsePeriod({ from: '2026-12-01', to: '2026-12-07', channel: 'whatsapp' }, TODAY), raw());
    expect(o.kpis.signups.value).toBe(1);
    expect(o.kpis.leads.value).toBe(1);
    expect(o.unattributed).toEqual({ signups: 0, leads: 0, demos: 0, paid: 0, revenueInr: 0 });
  });

  it('a device filter uses the linked visit', () => {
    const o = buildOverview(parsePeriod({ from: '2026-12-01', to: '2026-12-07', device: 'mobile' }, TODAY), raw());
    expect(o.kpis.signups.value).toBe(1);
  });

  it('previous visits are unknown (null) before tracking began; compare=none has no previous at all', () => {
    // Began during the comparison period: a partial but real number.
    const late = buildOverview(p, raw({ trackingSince: new Date('2026-11-26T00:00:00Z') }));
    expect(late.kpis.visitors.previous).toBe(50);
    const after = buildOverview(p, raw({ trackingSince: new Date('2026-12-03T00:00:00Z') }));
    expect(after.kpis.visitors.previous).toBeNull();
    expect(after.kpis.conversionRate.previous).toBeNull();
    expect(after.kpis.signups.previous).toBe(1);
    const none = buildOverview(parsePeriod({ from: '2026-12-01', to: '2026-12-07', compare: 'none' }, TODAY), raw());
    expect(none.kpis.signups.previous).toBeNull();
    expect(none.kpis.dau.previous).toBeNull();
    expect(none.channels.every((c) => c.previousSignups === null && c.previousVisitors === null)).toBe(true);
  });

  it('empty data gives zeros, not errors', () => {
    const o = buildOverview(p, {
      sessions: [], pathViews: [], signupStarted: [], people: [], visits: [],
      activity: { dau: 0, wau: 0, mau: 0, pdau: 0, pwau: 0, pmau: 0 }, activeByDay: [], activeByPlatform: [], activeByDevice: [], trackingSince: null,
    });
    expect(o.kpis.visitors).toEqual({ value: 0, previous: null });
    expect(o.kpis.conversionRate.value).toBe(0);
    expect(o.channels).toEqual([]);
    expect(o.series).toHaveLength(7);
    expect(o.trackingSince).toBeNull();
  });
});

describe('attribute', () => {
  const visit = { vid: 'vid_12345678', channel: 'paid_social' as const, source: 'instagram', medium: 'paid', campaign: 'dec', landing_path: '/', platform: 'web' as const, device: 'mobile' as const };
  const person = (x: Partial<PersonRow>): PersonRow => ({ kind: 'signup', at: new Date(), cf: null, ...x });

  it('came_from decides the channel; the visit adds the device', () => {
    expect(attribute(person({ cf: { ref: 'www.google.com', vid: visit.vid } }), visit))
      .toMatchObject({ channel: 'organic_search', source: 'google.com', device: 'mobile', platform: 'web' });
  });
  it('a came_from holding only the vid lets the visit decide', () => {
    expect(attribute(person({ cf: { vid: visit.vid } }), visit)).toMatchObject({ channel: 'paid_social', source: 'instagram', campaign: 'dec' });
  });
  it('nothing known: unattributed, sign-ups on the web; WhatsApp leads by their source', () => {
    expect(attribute(person({}), undefined)).toMatchObject({ channel: null, platform: 'web' });
    expect(attribute(person({ kind: 'lead', leadSource: 'WHATSAPP' }), undefined)).toMatchObject({ channel: 'whatsapp', platform: null });
    expect(attribute(person({ kind: 'lead', leadSource: 'MANUAL' }), undefined)).toMatchObject({ channel: null });
  });
});
