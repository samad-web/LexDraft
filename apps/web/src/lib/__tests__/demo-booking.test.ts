import { describe, expect, it } from 'vitest';
import { longDate, monthGrid, partOfDay, shiftMonth, slotTime, todayIst } from '../demo-booking';

describe('demo booker helpers', () => {
  it('lays a month out Sunday-first in whole weeks', () => {
    const weeks = monthGrid('2026-12'); // 1 Dec 2026 is a Tuesday
    expect(weeks[0]).toEqual([null, null, '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05']);
    expect(weeks.every((w) => w.length === 7)).toBe(true);
    expect(weeks.flat().filter(Boolean)).toHaveLength(31);
  });
  it('steps months across the year end', () => {
    expect(shiftMonth('2026-12', 1)).toBe('2027-01');
    expect(shiftMonth('2027-01', -1)).toBe('2026-12');
  });
  it('shows times and dates in IST whatever the browser zone', () => {
    expect(slotTime('2026-12-28T05:30:00.000Z')).toBe('11:00 am');
    expect(slotTime('2026-12-28T11:15:00.000Z')).toBe('4:45 pm');
    expect(longDate('2026-12-28')).toMatch(/Monday.*28.*December/);
    expect(todayIst(new Date('2026-12-27T20:00:00Z'))).toBe('2026-12-28');
    expect(partOfDay('2026-12-28T05:30:00.000Z')).toBe('Morning');
    expect(partOfDay('2026-12-28T09:30:00.000Z')).toBe('Afternoon');
    expect(partOfDay('2026-12-28T12:30:00.000Z')).toBe('Evening');
  });
});
