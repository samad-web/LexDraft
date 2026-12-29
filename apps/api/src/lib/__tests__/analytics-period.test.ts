import { describe, expect, it } from 'vitest';
import { ZodError } from 'zod';
import { addDays, daysBetween, istMidnight, istToday, parsePeriod, periodOfInstant } from '../analytics-period';

// build-docs/features/admin-analytics.md: dates are IST days, both inclusive.

const TODAY = '2026-12-29';

describe('parsePeriod', () => {
  it('defaults to the 30 days ending today, compared with the 30 before', () => {
    const p = parsePeriod({}, TODAY);
    expect(p.filter).toEqual({ from: '2026-11-30', to: '2026-12-29', compare: 'previous' });
    expect(p.days).toBe(30);
    expect(p.prevFrom).toBe('2026-10-31');
    expect(p.prevTo).toBe('2026-11-29');
    expect(p.dates).toHaveLength(30);
    expect(p.dates[0]).toBe('2026-11-30');
    expect(p.dates[29]).toBe('2026-12-29');
  });

  it('IST midnights bound the queries: [start, end), split at curStart', () => {
    const p = parsePeriod({ from: '2026-12-01', to: '2026-12-07' }, TODAY);
    expect(p.prevFrom).toBe('2026-11-24');
    expect(p.prevTo).toBe('2026-11-30');
    expect(p.start.toISOString()).toBe('2026-11-23T18:30:00.000Z');
    expect(p.curStart.toISOString()).toBe('2026-11-30T18:30:00.000Z');
    expect(p.end.toISOString()).toBe('2026-12-07T18:30:00.000Z');
  });

  it('compare=none has no previous period', () => {
    const p = parsePeriod({ from: '2026-12-01', to: '2026-12-01', compare: 'none' }, TODAY);
    expect(p).toMatchObject({ days: 1, prevFrom: null, prevTo: null });
    expect(p.start.getTime()).toBe(p.curStart.getTime());
  });

  it('keeps the filters and cuts a future `to` to today', () => {
    const p = parsePeriod({ from: '2026-12-20', to: '2027-01-10', channel: 'whatsapp', platform: 'ios', device: 'mobile' }, TODAY);
    expect(p.filter).toEqual({ from: '2026-12-20', to: TODAY, compare: 'previous', channel: 'whatsapp', platform: 'ios', device: 'mobile' });
  });

  it('refuses bad input with a ZodError (400)', () => {
    for (const q of [
      { from: '2026-13-01' }, { from: '2026-02-30' }, { to: '29-12-2026' }, { channel: 'tiktok' }, { platform: 'windows' },
      { compare: 'yes' }, { from: '2026-12-10', to: '2026-12-01' }, { from: '2024-01-01', to: TODAY }, { extra: '1' },
    ]) {
      expect(() => parsePeriod(q, TODAY), JSON.stringify(q)).toThrow(ZodError);
    }
  });
});

describe('date helpers', () => {
  it('adds days across months and years', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2027-03-01', -1)).toBe('2027-02-28');
    expect(daysBetween('2026-12-01', '2026-12-31')).toBe(31);
  });
  it('IST today flips at 18:30 UTC', () => {
    expect(istToday(Date.parse('2026-12-29T18:29:00Z'))).toBe('2026-12-29');
    expect(istToday(Date.parse('2026-12-29T18:30:00Z'))).toBe('2026-12-30');
  });
  it('places instants in the current or previous half', () => {
    const p = parsePeriod({ from: '2026-12-01', to: '2026-12-07' }, TODAY);
    expect(periodOfInstant(p, istMidnight('2026-12-01'))).toBe('cur');
    expect(periodOfInstant(p, new Date('2026-12-07T18:29:59Z'))).toBe('cur');
    expect(periodOfInstant(p, new Date('2026-12-07T18:30:00Z'))).toBeNull();
    expect(periodOfInstant(p, new Date('2026-11-30T18:29:59Z'))).toBe('prev');
    expect(periodOfInstant(p, new Date('2026-11-23T18:29:59Z'))).toBeNull();
  });
});
