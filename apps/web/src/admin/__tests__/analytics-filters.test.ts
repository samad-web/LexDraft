// admin-command-center.md: filter state in the URL, date ranges in India time,
// deltas, ad spend, WhatsApp links; channel labels match the API.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  addDays, daysIn, delta, parseFilter, previousRange, rangeFor, rangeText, spendInRange, todayIst, toQuery, whatsappLink, writeFilter,
} from '../analytics/filters';
import { CHANNEL_LABELS } from '../analytics/channels';
import { fmtCompact, fmtPct } from '../analytics/format';
import { niceStep } from '../analytics/TrendChart';

// 29 Dec 2026, 23:00 in India = 17:30 UTC.
const NOW = new Date('2026-12-29T17:30:00Z');

describe('dates', () => {
  it('today is the India date, even when UTC is still the day before', () => {
    expect(todayIst(new Date('2026-12-29T19:00:00Z'))).toBe('2026-12-30');
    expect(todayIst(NOW)).toBe('2026-12-29');
  });

  it.each([
    ['today', '2026-12-29', '2026-12-29'],
    ['yesterday', '2026-12-28', '2026-12-28'],
    ['7d', '2026-12-23', '2026-12-29'],
    ['30d', '2026-11-30', '2026-12-29'],
    ['90d', '2026-10-01', '2026-12-29'],
    ['this_month', '2026-12-01', '2026-12-29'],
    ['last_month', '2026-11-01', '2026-11-30'],
  ] as const)('%s → %s..%s', (p, from, to) => {
    expect(rangeFor(p, NOW)).toEqual({ from, to });
  });

  it('last month across a year end', () => {
    expect(rangeFor('last_month', new Date('2027-01-10T06:00:00Z'))).toEqual({ from: '2026-12-01', to: '2026-12-31' });
  });

  it('previous period = same number of days just before', () => {
    expect(previousRange('2026-12-23', '2026-12-29')).toEqual({ from: '2026-12-16', to: '2026-12-22' });
    expect(daysIn('2026-12-01', '2026-12-31')).toBe(31);
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
  });

  it('range text', () => {
    expect(rangeText('2026-12-01', '2026-12-29')).toBe('1 Dec – 29 Dec');
    expect(rangeText('2026-12-29', '2026-12-29')).toBe('29 Dec');
    expect(rangeText('2026-12-20', '2027-01-02')).toBe('20 Dec 2026 – 2 Jan 2027');
  });
});

describe('URL state', () => {
  it('defaults: last 30 days, compare on, no filters, nothing written to the URL', () => {
    const s = parseFilter(new URLSearchParams(), NOW);
    expect(s).toEqual({ preset: '30d', from: '2026-11-30', to: '2026-12-29', compare: true });
    expect(writeFilter(s).toString()).toBe('');
  });

  it('round-trips preset, compare off and every filter, keeping other params', () => {
    const p = new URLSearchParams('range=7d&compare=0&channel=whatsapp&platform=ios&device=mobile&lead=abc');
    const s = parseFilter(p, NOW);
    expect(s).toMatchObject({ preset: '7d', compare: false, channel: 'whatsapp', platform: 'ios', device: 'mobile' });
    const out = writeFilter(s, p);
    expect(out.get('lead')).toBe('abc');
    expect(parseFilter(out, NOW)).toEqual(s);
    expect(toQuery(s)).toEqual({ from: '2026-12-23', to: '2026-12-29', compare: 'none', channel: 'whatsapp', platform: 'ios', device: 'mobile' });
  });

  it('custom dates: swapped, clipped to today and to a year', () => {
    expect(parseFilter(new URLSearchParams('range=custom&from=2026-12-20&to=2026-12-01'), NOW)).toMatchObject({ from: '2026-12-01', to: '2026-12-20' });
    expect(parseFilter(new URLSearchParams('range=custom&from=2026-12-20&to=2027-05-01'), NOW).to).toBe('2026-12-29');
    expect(daysIn(...(Object.values(parseFilter(new URLSearchParams('range=custom&from=2020-01-01&to=2026-12-29'), NOW)).slice(1, 3) as [string, string]))).toBe(366);
  });

  it('ignores junk', () => {
    const s = parseFilter(new URLSearchParams('range=forever&channel=tiktok&platform=windows&device=fridge'), NOW);
    expect(s).toEqual({ preset: '30d', from: '2026-11-30', to: '2026-12-29', compare: true });
    expect(parseFilter(new URLSearchParams('range=custom&from=bad'), NOW).preset).toBe('30d');
  });
});

describe('numbers', () => {
  it('delta', () => {
    expect(delta(120, 100)).toEqual({ pct: 20, dir: 'up' });
    expect(delta(80, 100)).toEqual({ pct: -20, dir: 'down' });
    expect(delta(5, 0)).toEqual({ pct: null, dir: 'new' });
    expect(delta(0, 0)).toEqual({ pct: 0, dir: 'flat' });
    expect(delta(5, null)).toEqual({ pct: null, dir: 'none' });
  });

  it('Indian compact numbers and percentages', () => {
    expect(fmtCompact(1284)).toBe('1,284');
    expect(fmtCompact(125000)).toBe('1.3L');
    expect(fmtCompact(23000000)).toBe('2.3Cr');
    expect(fmtPct(0.042)).toBe('4.2%');
    expect(fmtPct(0.19)).toBe('19%');
  });

  it('axis steps land on round numbers', () => {
    expect(niceStep(0)).toBe(1);
    expect(niceStep(7)).toBe(2);
    expect(niceStep(380)).toBe(100);
    expect(niceStep(1200)).toBe(500);
  });
});

describe('Meta ad spend', () => {
  const meta = { dailyInr: 200, startedOn: '2026-12-20', endedOn: null };
  it('counts only the days the ads ran inside the range, never after today', () => {
    expect(spendInRange(meta, '2026-11-30', '2026-12-29', '2026-12-29')).toEqual({ inr: 2000, days: 10 });
    expect(spendInRange(meta, '2026-12-25', '2026-12-31', '2026-12-29')).toEqual({ inr: 1000, days: 5 });
    expect(spendInRange({ ...meta, endedOn: '2026-12-22' }, '2026-12-01', '2026-12-29', '2026-12-29')).toEqual({ inr: 600, days: 3 });
    expect(spendInRange(meta, '2026-11-01', '2026-11-30', '2026-12-29')).toEqual({ inr: 0, days: 0 });
    expect(spendInRange(null, '2026-11-01', '2026-11-30')).toEqual({ inr: 0, days: 0 });
  });
});

describe('WhatsApp links', () => {
  it.each([
    ['+91 98400 12345', 'https://wa.me/919840012345'],
    ['09840012345', 'https://wa.me/919840012345'],
    ['9840012345', 'https://wa.me/919840012345'],
    ['12345', null],
    [null, null],
  ])('%s → %s', (phone, link) => {
    expect(whatsappLink(phone)).toBe(link);
  });
});

describe('channel labels', () => {
  it('match apps/api/src/lib/traffic-channel.ts', () => {
    const api = readFileSync(resolve(__dirname, '../../../../api/src/lib/traffic-channel.ts'), 'utf8');
    for (const [k, v] of Object.entries(CHANNEL_LABELS)) expect(api, k).toContain(`${k}: '${v}'`);
  });
});
