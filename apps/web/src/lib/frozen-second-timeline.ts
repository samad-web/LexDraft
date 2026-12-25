// The clock's 12-second story, kept apart from three.js so it can be tested:
// ticking, burst, time frozen (a slow drift), rewind, whole again.

export const LOOP = 12;
/** A moment inside the freeze, used as the still picture for reduced motion. */
export const FROZEN_AT = 6;

export const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
/** 0..1 progress of `p` between `a` and `b`. */
export const seg = (p: number, a: number, b: number) => clamp((p - a) / (b - a));

export interface Burst {
  /** Position in the loop, 0..1. */
  p: number;
  /** How far apart the clock is: 0 whole, 1 fully open. */
  k: number;
  /** 0 before the burst, then 0..1 through the freeze. */
  drift: number;
  /** Size of the jolt at the moment it breaks. */
  shake: number;
}

export function burstAt(t: number): Burst {
  const p = (((t % LOOP) + LOOP) % LOOP) / LOOP;
  const out = 1 - (1 - seg(p, 0.17, 0.28)) ** 3;
  const drift = seg(p, 0.17, 0.78);
  const rewind = seg(p, 0.76, 0.89) ** 2.4;
  return { p, k: (out * 0.8 + drift * 0.2) * (1 - rewind), drift, shake: p > 0.17 && p < 0.2 ? (0.2 - p) * 1.5 : 0 };
}
