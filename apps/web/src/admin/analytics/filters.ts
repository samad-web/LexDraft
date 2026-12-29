import type { AnalyticsFilter, TrafficChannel, TrafficDevice, TrafficPlatform } from '@lexdraft/types';
import { CHANNELS, DEVICES, PLATFORMS } from './channels';

// Filter state for every admin analytics view. Lives in the URL
// (?range=30d&compare=0&channel=whatsapp…) so a view can be shared and
// survives a reload. Dates are India dates, YYYY-MM-DD, both ends included.

export type DatePreset = 'today' | 'yesterday' | '7d' | '30d' | '90d' | 'this_month' | 'last_month' | 'custom';

export const PRESETS: Array<{ key: DatePreset; label: string }> = [
  { key: 'today', label: 'Today' },
  { key: 'yesterday', label: 'Yesterday' },
  { key: '7d', label: 'Last 7 days' },
  { key: '30d', label: 'Last 30 days' },
  { key: '90d', label: 'Last 90 days' },
  { key: 'this_month', label: 'This month' },
  { key: 'last_month', label: 'Last month' },
  { key: 'custom', label: 'Custom dates' },
];
const PRESET_KEYS = new Set(PRESETS.map((p) => p.key));
export const DEFAULT_PRESET = '30d' satisfies DatePreset;

export interface FilterState {
  preset: DatePreset;
  from: string;
  to: string;
  compare: boolean;
  channel?: TrafficChannel;
  platform?: TrafficPlatform;
  device?: TrafficDevice;
}

const DAY = 86_400_000;
const ISO = /^\d{4}-\d{2}-\d{2}$/;

const toDate = (d: string) => {
  const [y, m, day] = d.split('-').map(Number);
  return Date.UTC(y!, m! - 1, day!);
};
const fromMs = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** Today's date in India. */
export function todayIst(now = new Date()): string {
  return now.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
}

export const addDays = (d: string, n: number) => fromMs(toDate(d) + n * DAY);

/** Number of days in from..to, both included. */
export const daysIn = (from: string, to: string) => Math.round((toDate(to) - toDate(from)) / DAY) + 1;

export const isIsoDate = (s: string | null | undefined): s is string => !!s && ISO.test(s) && !Number.isNaN(toDate(s));

export function rangeFor(preset: Exclude<DatePreset, 'custom'>, now = new Date()): { from: string; to: string } {
  const today = todayIst(now);
  switch (preset) {
    case 'today': return { from: today, to: today };
    case 'yesterday': { const y = addDays(today, -1); return { from: y, to: y }; }
    case '7d': return { from: addDays(today, -6), to: today };
    case '30d': return { from: addDays(today, -29), to: today };
    case '90d': return { from: addDays(today, -89), to: today };
    case 'this_month': return { from: `${today.slice(0, 8)}01`, to: today };
    case 'last_month': {
      const firstThis = `${today.slice(0, 8)}01`;
      const lastPrev = addDays(firstThis, -1);
      return { from: `${lastPrev.slice(0, 8)}01`, to: lastPrev };
    }
  }
}

/** The same number of days just before `from` (what "compare" compares with). */
export function previousRange(from: string, to: string): { from: string; to: string } {
  const n = daysIn(from, to);
  return { from: addDays(from, -n), to: addDays(from, -1) };
}

export function parseFilter(params: URLSearchParams, now = new Date()): FilterState {
  const raw = params.get('range') as DatePreset | null;
  let preset: DatePreset = raw && PRESET_KEYS.has(raw) ? raw : DEFAULT_PRESET;
  let from: string;
  let to: string;
  const pf = params.get('from');
  const pt = params.get('to');
  if (preset === 'custom' && isIsoDate(pf) && isIsoDate(pt)) {
    [from, to] = pf <= pt ? [pf, pt] : [pt, pf];
    // Never ask for more than a year at once, nor the future.
    const today = todayIst(now);
    if (to > today) to = today;
    if (from > to) from = to;
    if (daysIn(from, to) > 366) from = addDays(to, -365);
  } else {
    if (preset === 'custom') preset = DEFAULT_PRESET;
    ({ from, to } = rangeFor(preset, now));
  }
  const channel = params.get('channel') as TrafficChannel | null;
  const platform = params.get('platform') as TrafficPlatform | null;
  const device = params.get('device') as TrafficDevice | null;
  return {
    preset,
    from,
    to,
    compare: params.get('compare') !== '0',
    ...(channel && CHANNELS.includes(channel) ? { channel } : {}),
    ...(platform && PLATFORMS.includes(platform) ? { platform } : {}),
    ...(device && DEVICES.includes(device) ? { device } : {}),
  };
}

/** Writes only what differs from the defaults; other params on the page are kept. */
export function writeFilter(state: FilterState, base: URLSearchParams = new URLSearchParams()): URLSearchParams {
  const p = new URLSearchParams(base);
  for (const k of ['range', 'from', 'to', 'compare', 'channel', 'platform', 'device']) p.delete(k);
  if (state.preset !== DEFAULT_PRESET) p.set('range', state.preset);
  if (state.preset === 'custom') { p.set('from', state.from); p.set('to', state.to); }
  if (!state.compare) p.set('compare', '0');
  if (state.channel) p.set('channel', state.channel);
  if (state.platform) p.set('platform', state.platform);
  if (state.device) p.set('device', state.device);
  return p;
}

export function toQuery(s: FilterState): AnalyticsFilter {
  return {
    from: s.from,
    to: s.to,
    compare: s.compare ? 'previous' : 'none',
    ...(s.channel ? { channel: s.channel } : {}),
    ...(s.platform ? { platform: s.platform } : {}),
    ...(s.device ? { device: s.device } : {}),
  };
}

export const activeFilterCount = (s: FilterState) => [s.channel, s.platform, s.device].filter(Boolean).length;

export interface Delta {
  /** Change in percent, rounded; null when there is nothing to compare with. */
  pct: number | null;
  dir: 'up' | 'down' | 'flat' | 'new' | 'none';
}

/** Change from previous to value. 0 → 5 is "new", null previous is "none". */
export function delta(value: number, previous: number | null | undefined): Delta {
  if (previous == null) return { pct: null, dir: 'none' };
  if (previous === 0) return value === 0 ? { pct: 0, dir: 'flat' } : { pct: null, dir: 'new' };
  const pct = Math.round(((value - previous) / Math.abs(previous)) * 100);
  return { pct, dir: pct > 0 ? 'up' : pct < 0 ? 'down' : 'flat' };
}

/** "1 Dec – 30 Dec", or one date for a single day. */
export function rangeText(from: string, to: string): string {
  const f = (d: string) => new Date(toDate(d)).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' });
  const withYear = from.slice(0, 4) !== to.slice(0, 4);
  const fy = (d: string) => (withYear ? `${f(d)} ${d.slice(0, 4)}` : f(d));
  return from === to ? fy(from) : `${fy(from)} – ${fy(to)}`;
}

/** Ad spend that falls inside from..to: ₹/day × the days the ads ran in that range (never after today). */
export function spendInRange(
  meta: { dailyInr: number; startedOn: string; endedOn: string | null } | null | undefined,
  from: string,
  to: string,
  today = todayIst(),
): { inr: number; days: number } {
  if (!meta || meta.dailyInr <= 0) return { inr: 0, days: 0 };
  const start = meta.startedOn > from ? meta.startedOn : from;
  const lastRun = meta.endedOn && meta.endedOn < today ? meta.endedOn : today;
  const end = lastRun < to ? lastRun : to;
  if (end < start) return { inr: 0, days: 0 };
  const days = daysIn(start, end);
  return { inr: days * meta.dailyInr, days };
}

/** wa.me link for an Indian number typed any way (+91 98…, 098…, 98…). Null when it doesn't look like a phone. */
export function whatsappLink(phone: string | null | undefined, text?: string): string | null {
  if (!phone) return null;
  let d = phone.replace(/\D/g, '');
  if (d.length === 11 && d.startsWith('0')) d = d.slice(1);
  if (d.length === 10) d = `91${d}`;
  if (d.length < 11 || d.length > 15) return null;
  return `https://wa.me/${d}${text ? `?text=${encodeURIComponent(text)}` : ''}`;
}
