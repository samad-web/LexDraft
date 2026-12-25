import { describe, expect, it } from 'vitest';
import { burstAt, FROZEN_AT, LOOP } from '../frozen-second-timeline';

describe('landing clock timeline', () => {
  it('is whole at both ends of the loop, so the repeat has no jump', () => {
    expect(burstAt(0).k).toBe(0);
    expect(burstAt(1.5).k).toBe(0);
    expect(burstAt(LOOP * 0.9).k).toBe(0);
    expect(burstAt(LOOP).k).toBe(0);
    expect(burstAt(LOOP * 3 + 5).k).toBeCloseTo(burstAt(5).k, 10);
  });

  it('is open through the freeze, including the still picture', () => {
    for (const t of [4, 5, FROZEN_AT, 7, 8.5]) expect(burstAt(t).k).toBeGreaterThan(0.8);
    expect(burstAt(FROZEN_AT).shake).toBe(0);
  });

  it('never jumps between frames', () => {
    for (let t = 0; t < LOOP * 2; t += 1 / 60) expect(Math.abs(burstAt(t + 1 / 60).k - burstAt(t).k)).toBeLessThan(0.06);
  });
});
