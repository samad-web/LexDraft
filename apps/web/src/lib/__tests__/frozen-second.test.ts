import { describe, expect, it } from 'vitest';
import { burstAt, FROZEN_AT, LOOP } from '../frozen-second-timeline';

describe('landing clock timeline', () => {
  it('is whole at both ends of the loop, so the repeat has no jump', () => {
    for (const t of [0, 1.1, LOOP - 0.5, LOOP]) expect(burstAt(t).k).toBe(0);
    expect(burstAt(LOOP - 0.01).ticks).toBe(burstAt(0).ticks);
    expect(burstAt(LOOP * 3 + 5).k).toBeCloseTo(burstAt(5).k, 10);
  });

  it('is open while it floats, including the still picture', () => {
    for (const t of [5, 6, FROZEN_AT, 9, 10]) expect(burstAt(t).k).toBeGreaterThan(0.75);
    expect(burstAt(FROZEN_AT).shake).toBe(0);
  });

  it('breaks and rewinds in slow motion: never more than 40% of the way in a second', () => {
    for (let t = 0; t < LOOP; t += 1 / 60) expect(Math.abs(burstAt(t + 1).k - burstAt(t).k)).toBeLessThan(0.4);
  });
});
