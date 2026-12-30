// Number and date formatting for the admin analytics views (Indian grouping).
import { fmtWhenDay, isDateOnly } from '../dates';

export const fmtNum = (n: number) => Math.round(n).toLocaleString('en-IN');

/** 1,284 · 12.9K · 4.2L · 1.3Cr */
export function fmtCompact(n: number): string {
  const a = Math.abs(n);
  if (a >= 1e7) return `${(n / 1e7).toFixed(a >= 1e8 ? 0 : 1)}Cr`;
  if (a >= 1e5) return `${(n / 1e5).toFixed(a >= 1e6 ? 0 : 1)}L`;
  if (a >= 1e4) return `${(n / 1e3).toFixed(0)}K`;
  return fmtNum(n);
}

export const fmtInr = (n: number) => `₹${fmtNum(n)}`;
export const fmtInrCompact = (n: number) => `₹${fmtCompact(n)}`;

/** 0..1 → "4.2%" (one decimal under 10%, whole above). */
export function fmtPct(r: number): string {
  if (!Number.isFinite(r)) return '—';
  const p = r * 100;
  return `${p > 0 && p < 10 ? p.toFixed(1) : Math.round(p)}%`;
}

/**
 * Sign-ups per 100 visitors, capped: "3.2", "100+" when there are more
 * sign-ups than tracked visitors (some people sign up without a tracked
 * visit, e.g. from the app), "—" with no visitors.
 */
export function fmtPer100(signups: number, visitors: number): string {
  if (!visitors || !Number.isFinite(signups / visitors)) return '—';
  const r = (signups / visitors) * 100;
  if (r > 100) return '100+';
  return r >= 10 ? String(Math.round(r)) : r.toFixed(1);
}

/**
 * The sign-up rate (sign-ups per 100 visitors) as the admin shows it
 * (admin-accuracy.md): "—" when the period starts before visit tracking
 * (`known` false: sign-ups then include people visits could not see), else
 * tracked sign-ups (their browser was a tracked visitor) per 100 visitors.
 */
export function signupRateText(trackedSignups: number, visitors: number, known: boolean | undefined): string {
  if (known === false) return '—';
  return fmtPer100(trackedSignups, visitors);
}

/** "visit tracking started 29 Dec" (India day of trackingSince), or null. */
export function trackingStartedNote(trackingSince: string | null | undefined): string | null {
  if (!trackingSince) return null;
  const d = new Date(trackingSince);
  if (Number.isNaN(d.getTime())) return null;
  return `visit tracking started ${d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' })}`;
}

/** YYYY-MM-DD → "29 Dec" */
export function fmtDay(d: string): string {
  const [y, m, day] = d.split('-').map(Number);
  return new Date(Date.UTC(y!, m! - 1, day!)).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' });
}

/** ISO → "just now", "4 min ago", "3 h ago", "2 days ago". */
export function fmtAgo(iso: string, now = Date.now()): string {
  const s = Math.max(0, Math.round((now - new Date(iso).getTime()) / 1000));
  if (s < 45) return 'just now';
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24);
  return `${d} day${d === 1 ? '' : 's'} ago`;
}

/** ISO → "Today 4:30 pm", "Tomorrow 11:00 am", "31 Dec 3:00 pm" (India time).
 *  A date-only "YYYY-MM-DD" (a plan's end day) → "Tomorrow", "1 Jan", no time. */
export function fmtWhen(iso: string, now = new Date()): string {
  if (isDateOnly(iso)) return fmtWhenDay(iso, now);
  const opts = { timeZone: 'Asia/Kolkata' } as const;
  const d = new Date(iso);
  const day = (x: Date) => x.toLocaleDateString('en-CA', opts);
  const time = d.toLocaleTimeString('en-IN', { ...opts, hour: 'numeric', minute: '2-digit' }).toLowerCase();
  const tomorrow = new Date(now.getTime() + 86_400_000);
  const yesterday = new Date(now.getTime() - 86_400_000);
  if (day(d) === day(now)) return `Today ${time}`;
  if (day(d) === day(tomorrow)) return `Tomorrow ${time}`;
  if (day(d) === day(yesterday)) return `Yesterday ${time}`;
  // Far away (a free plan's end date): the date with its year, no time.
  if (Math.abs(d.getTime() - now.getTime()) > 180 * 86_400_000) {
    return d.toLocaleDateString('en-IN', { ...opts, day: 'numeric', month: 'short', year: 'numeric' });
  }
  return `${d.toLocaleDateString('en-IN', { ...opts, day: 'numeric', month: 'short' })} ${time}`;
}

/** "App use (signed-in screens): 42 sessions · 6 on staff screens · not counted as visitors" (review round 5). */
export function appUseText(a: { sessions: number; staffSessions: number }): string {
  return `App use (signed-in screens): ${fmtNum(a.sessions)} session${a.sessions === 1 ? '' : 's'}${a.staffSessions ? ` · ${fmtNum(a.staffSessions)} on staff screens` : ''} · not counted as visitors${a.sessions ? ' · iPhone app sessions can include DifAi staff (not linked to an account yet)' : ''}`;
}
