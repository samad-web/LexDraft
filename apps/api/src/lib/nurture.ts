/**
 * WhatsApp nurture rules with no database access (build-docs/features/whatsapp-nurture.md),
 * kept here so they can be unit-tested on their own.
 */
import type { NurtureLead, NurtureSegment, NurtureTrack } from '@lexdraft/types';

export const NURTURE_CONSENT_TYPE = 'whatsapp_updates';
export const NURTURE_CONSENT_VERSION = '1';
/** Placeholders a message may use. Wasi templates take the same names as params. */
export const NURTURE_PLACEHOLDERS = ['name', 'firm', 'link'] as const;
/** Auto-send window, IST hours [from, to). */
export const SEND_HOURS = { from: 10, to: 19 } as const;
const DAY_MS = 86_400_000;
/** A round is closed this many days after it starts even if a step was never sent. */
export const ROUND_CLOSE_DAYS = 10;

export type Profile = NurtureLead['profile'];

/** What the person picked at onboarding: advocate / student, and the plan size. */
export function profileOf(accountType: string | null, selectedPlan: string | null): Profile {
  if (accountType === 'student') return 'student';
  if (accountType === 'advocate') return 'solo';
  if (accountType === 'firm') return selectedPlan === 'chambers' ? 'chambers' : 'firm';
  return 'unknown';
}

export function segmentOf(profile: Profile): NurtureSegment {
  return profile === 'solo' || profile === 'chambers' || profile === 'firm' ? profile : 'all';
}

export function trackOf(profile: Profile, paid: boolean): NurtureTrack {
  if (profile === 'student') return 'student';
  return paid ? 'paid' : 'unpaid';
}

export function firstName(name: string): string {
  const parts = name.trim().replace(/^(adv\.?|advocate)\s+/i, '').split(/\s+/);
  return parts[0] || 'there';
}

/** Unknown {words} in a message body, so a typo is caught before it is sent. */
export function unknownPlaceholders(body: string): string[] {
  const found = [...body.matchAll(/\{([^{}]*)\}/g)].map((m) => m[1]!);
  return [...new Set(found.filter((p) => !(NURTURE_PLACEHOLDERS as readonly string[]).includes(p)))];
}

export function renderBody(body: string, vars: { name: string; firm: string; link: string }): string {
  return body.replace(/\{(name|firm|link)\}/g, (_m, k: 'name' | 'firm' | 'link') => vars[k]);
}

/** wa.me link that opens the chat with the text filled in (sent from the admin's own WhatsApp). */
export function waLink(phone: string, text: string): string {
  return `https://wa.me/${phone.replace(/\D/g, '')}?text=${encodeURIComponent(text)}`;
}

export interface MessageRow { id: string; track: NurtureTrack; segment: NurtureSegment; day: number; body: string; wasi_template: string | null; active: boolean }

/** The message for this day: the segment's own wording if there is one, else the 'all' one. */
export function pickMessage(messages: MessageRow[], track: NurtureTrack, segment: NurtureSegment, day: number): MessageRow | null {
  const forDay = messages.filter((m) => m.active && m.track === track && m.day === day);
  return forDay.find((m) => m.segment === segment) ?? forDay.find((m) => m.segment === 'all') ?? null;
}

export function plannedDays(messages: MessageRow[], track: NurtureTrack, segment: NurtureSegment): number[] {
  const days = new Set<number>();
  for (const m of messages) if (m.active && m.track === track && (m.segment === segment || m.segment === 'all')) days.add(m.day);
  return [...days].sort((a, b) => a - b);
}

/**
 * The step to send now: the latest planned day that has come and is after the
 * last day already sent or skipped. Earlier unsent days are passed over, so a
 * lead who joins late (or a missed run) gets one message, never a burst.
 */
export function dueDay(startedAt: Date, now: Date, planned: number[], done: number[]): number | null {
  const lastDone = done.length ? Math.max(...done) : -1;
  const elapsed = now.getTime() - startedAt.getTime();
  const open = planned.filter((d) => d > lastDone && d * DAY_MS <= elapsed);
  return open.length ? Math.max(...open) : null;
}

/** The round is over: its last step is done, or it ran past ROUND_CLOSE_DAYS. */
export function roundFinished(startedAt: Date, now: Date, planned: number[], done: number[]): boolean {
  if (now.getTime() - startedAt.getTime() >= ROUND_CLOSE_DAYS * DAY_MS) return true;
  if (!planned.length) return false;
  const lastDone = done.length ? Math.max(...done) : -1;
  return lastDone >= Math.max(...planned);
}

export function istHour(now: Date): number {
  return new Date(now.getTime() + 5.5 * 3_600_000).getUTCHours();
}

export function inSendHours(now: Date): boolean {
  const h = istHour(now);
  return h >= SEND_HOURS.from && h < SEND_HOURS.to;
}

/** Start of today in IST, as an instant. */
export function istDayStart(now: Date): Date {
  const ist = new Date(now.getTime() + 5.5 * 3_600_000);
  return new Date(Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate()) - 5.5 * 3_600_000);
}
