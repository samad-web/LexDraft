/**
 * Pure helpers for following up leads (build-docs/features/sales-pipeline.md,
 * "Leads list" and "Manual follow-up"): the "what to do next" order, where a
 * lead came from, filling a message for one lead, and why a message can't be
 * sent right now. No database access, so they are unit-tested.
 */
import type { CameFrom, SalesLeadSort, SalesNextAction, SalesSource, SalesStage, SalesTemperature, TrafficChannel } from '@lexdraft/types';
import { channelOfCameFrom } from '../traffic-channel';
import { STAGES, STAGE_KEYS } from './stages';

const IST_MS = 5.5 * 3_600_000;

/** Start of tomorrow in IST: follow-ups before it are "due today" (or overdue). */
export function endOfIstDay(now: Date): Date {
  const ist = new Date(now.getTime() + IST_MS);
  return new Date(Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate() + 1) - IST_MS);
}

/** Start of today in IST. */
export function startOfIstDay(now: Date): Date {
  return new Date(endOfIstDay(now).getTime() - 86_400_000);
}

/**
 * A follow-up dated today in India time, whether its time has passed or not.
 * The "Due today" chip counts these, so a row reading "Overdue (today
 * 8:28 pm)" is in it too (it used to count only the ones still ahead, and
 * showed 0 next to rows saying "today").
 */
export function dueTodayIst(nextFollowUpAt: Date | string | null, now = new Date()): boolean {
  if (nextFollowUpAt == null) return false;
  const t = new Date(nextFollowUpAt).getTime();
  return t >= startOfIstDay(now).getTime() && t < endOfIstDay(now).getTime();
}

/** A follow-up is due (review round 5): an OPEN lead whose next follow-up is before the end of today
 *  (India). The Overview "Follow-ups due" card's rule (admin-command.service followups_due), in code,
 *  used by the leads list `?followUp=due` (which also leaves out free accounts, like the card). */
export function isFollowUpDue(l: { stage: string; nextFollowUpAt: string | Date | null }, now = new Date()): boolean {
  if (!l.nextFollowUpAt || !OPEN_STAGES.includes(l.stage)) return false;
  return new Date(l.nextFollowUpAt).getTime() < endOfIstDay(now).getTime();
}
const OPEN_STAGES: string[] = STAGE_KEYS.filter((k) => STAGES[k].kind === 'open');

export interface NextActionInput {
  stage: SalesStage;
  temperature: SalesTemperature;
  nextFollowUpAt: Date | string | null;
  lastContactAt: Date | string | null;
}

const time = (d: Date | string | null) => (d == null ? null : new Date(d).getTime());

/**
 * What to do next with a lead, in the order the list shows them:
 * overdue follow-up, follow-up due today, hot, new and never contacted, the
 * rest; lost and disqualified leads last. Paid customers still show a
 * follow-up someone set for them.
 */
export function nextActionOf(l: NextActionInput, now = new Date()): SalesNextAction {
  if (l.stage === 'LOST' || l.stage === 'DISQUALIFIED') return 'closed';
  const due = time(l.nextFollowUpAt);
  if (due != null && due < now.getTime()) return 'overdue';
  if (due != null && due < endOfIstDay(now).getTime()) return 'today';
  if (l.stage === 'WON') return 'later';
  if (l.temperature === 'HOT') return 'hot';
  if (l.stage === 'NEW' && l.lastContactAt == null) return 'new';
  return 'later';
}

export const NEXT_ACTION_ORDER: SalesNextAction[] = ['overdue', 'today', 'hot', 'new', 'later', 'closed'];

export interface SortableLead extends NextActionInput {
  name: string;
  value: number | null;
  createdAt: Date | string;
  next: SalesNextAction;
}

/** Comparator for the leads list. 'next' = what to do next, then the earliest follow-up, then newest. */
export function compareLeads(sort: SalesLeadSort): (a: SortableLead, b: SortableLead) => number {
  const created = (l: SortableLead) => new Date(l.createdAt).getTime();
  const newest = (a: SortableLead, b: SortableLead) => created(b) - created(a);
  switch (sort) {
    case 'newest': return newest;
    case 'oldest': return (a, b) => created(a) - created(b);
    case 'name': return (a, b) => a.name.localeCompare(b.name, 'en-IN', { sensitivity: 'base' }) || newest(a, b);
    case 'value': return (a, b) => (b.value ?? -1) - (a.value ?? -1) || newest(a, b);
    case 'followup': return (a, b) => {
      const fa = time(a.nextFollowUpAt), fb = time(b.nextFollowUpAt);
      if (fa == null || fb == null) return fa == null && fb == null ? newest(a, b) : fa == null ? 1 : -1;
      return fa - fb || newest(a, b);
    };
    case 'next':
    default: return (a, b) => {
      const r = NEXT_ACTION_ORDER.indexOf(a.next) - NEXT_ACTION_ORDER.indexOf(b.next);
      if (r) return r;
      // Overdue and today: the one due first comes first.
      if (a.next === 'overdue' || a.next === 'today') return (time(a.nextFollowUpAt) ?? 0) - (time(b.nextFollowUpAt) ?? 0) || newest(a, b);
      return newest(a, b);
    };
  }
}

/**
 * Where a lead came from: the linked account's first visit, else what the
 * lead source says (a WhatsApp enquiry, a referral). Null = not recorded.
 */
export function channelOfLead(cameFrom: CameFrom | null | undefined, source: SalesSource): TrafficChannel | null {
  const fromVisit = channelOfCameFrom(cameFrom ?? null);
  if (fromVisit) return fromVisit;
  if (source === 'WHATSAPP') return 'whatsapp';
  if (source === 'REFERRAL') return 'referral';
  return null;
}

/** Fills {{variables}}; an empty one stays visible as [name] and is listed in `missing`. */
export function fillTemplate(body: string, vars: Record<string, string | number | null | undefined>): { text: string; missing: string[] } {
  const missing = new Set<string>();
  const text = body.replace(/\{\{\s*(\w+)\s*\}\}/g, (_m, k: string) => {
    const v = String(vars[k] ?? '').trim();
    if (!v) { missing.add(k); return `[${k}]`; }
    return v;
  });
  return { text, missing: [...missing] };
}

export interface SendCheck {
  optIn: boolean;
  windowOpen: boolean;
  /** A template is chosen (else own words). */
  isTemplate: boolean;
  /** The template has a Meta-approved Wasi template name linked. */
  hasWasiTemplate: boolean;
  missing: string[];
  sendMode: 'simulated' | 'live';
}

/**
 * Why "Send now" is not possible, in plain words, or null. WhatsApp's rule:
 * own words only within 24 hours of the customer's last message; after that,
 * only a template Meta has approved.
 */
export function sendBlockReason(c: SendCheck): string | null {
  if (!c.optIn) return 'They said STOP, so nothing can be sent to them.';
  if (c.missing.length) return `Fill in ${c.missing.map((m) => `{{${m}}}`).join(', ')} first: this lead has no value for it.`;
  if (c.sendMode === 'simulated') return null; // test mode stores the message; nothing leaves
  if (c.windowOpen) return null;
  if (!c.isTemplate) return 'More than 24 hours since they last wrote: WhatsApp allows only an approved template now. Pick a template, or use Open in WhatsApp to send it from your phone.';
  if (!c.hasWasiTemplate) return 'More than 24 hours since they last wrote, and this template is not approved by Meta yet. Use Open in WhatsApp to send it from your phone.';
  return null;
}

/** wa.me link that opens WhatsApp with the message typed in, for sending from your own phone. */
export function waMeLink(phone: string, text?: string | null): string {
  const digits = phone.replace(/\D/g, '');
  return text?.trim() ? `https://wa.me/${digits}?text=${encodeURIComponent(text)}` : `https://wa.me/${digits}`;
}

export const CALL_OUTCOMES = {
  spoke: { label: 'Spoke to them', contact: true },
  call_back: { label: 'Asked us to call back', contact: true },
  not_interested: { label: 'Not interested', contact: true },
  no_answer: { label: 'No answer', contact: false },
  busy: { label: 'Busy / cut the call', contact: false },
  wrong_number: { label: 'Wrong number', contact: false },
} as const;
