// The clock's 16-second story, kept apart from three.js so it can be tested:
// ticking, a slow-motion break, floating, a slow rewind, whole again. Nothing
// is quick and nothing stands still: the first version (break 1.3 s, 5 s
// almost still, rewind 1.6 s) read as "speedy" and "not running" (owner,
// 2026-12-26).

export const LOOP = 16;
/** A moment while everything floats, used as the still picture for reduced motion. */
export const FROZEN_AT = 7.5;

const BREAK = 1.2, OPEN = 5.8, BACK = 10, WHOLE = 15.2; // seconds

export const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
/** 0..1 progress of `p` between `a` and `b`. */
export const seg = (p: number, a: number, b: number) => clamp((p - a) / (b - a));

export interface Burst {
  /** How far apart the clock is: 0 whole, 1 fully open. */
  k: number;
  /** Ticks the second hand has moved on; the rewind takes them back. */
  ticks: number;
  /** Size of the jolt at the moment it breaks. */
  shake: number;
}

export function burstAt(time: number): Burst {
  const t = ((time % LOOP) + LOOP) % LOOP;
  const out = 1 - (1 - seg(t, BREAK, OPEN) ** 1.5) ** 2.2;
  const drift = seg(t, BREAK, BACK + 1);
  const r = seg(t, BACK, WHOLE), rewind = r * r * r * (r * (r * 6 - 15) + 10);
  return {
    k: (out * 0.82 + drift * 0.18) * (1 - rewind),
    ticks: t < BREAK ? Math.floor(t + 0.4) : 1 - rewind,
    shake: t > BREAK && t < BREAK + 0.5 ? (BREAK + 0.5 - t) * 0.03 : 0,
  };
}
