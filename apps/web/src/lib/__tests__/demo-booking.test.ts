import { describe, expect, it } from 'vitest';
import { dayCard, longDate, slotTime, todayIst, wordCount } from '../demo-booking';

describe('demo booker helpers', () => {
  it('shows times and dates in IST whatever the browser zone', () => {
    expect(slotTime('2026-12-28T05:30:00.000Z')).toBe('11:00 am');
    expect(slotTime('2026-12-28T11:15:00.000Z')).toBe('4:45 pm');
    expect(longDate('2026-12-28')).toMatch(/Monday.*28.*December/);
    expect(todayIst(new Date('2026-12-27T20:00:00Z'))).toBe('2026-12-28');
  });
  it('labels day cards and counts words', () => {
    expect(dayCard('2026-12-28')).toEqual({ day: 'MON', date: '28 Dec' });
    expect(wordCount('  I want   to see\ndrafting ')).toBe(5);
    expect(wordCount('')).toBe(0);
  });
});
