/**
 * Triggers, conditions and actions of the automation engine, with no database
 * access (build-docs/features/sales-pipeline.md), so they can be unit-tested.
 */
import type { FlowAction, SalesAccountType, SalesCondition, SalesSource, SalesTemperature, SalesTrigger } from '@lexdraft/types';
import { STAGE_KEYS } from './stages';

export const TRIGGERS: Record<SalesTrigger, { label: string; kind: 'event' | 'schedule' }> = {
  LEAD_CREATED: { label: 'New lead created', kind: 'event' },
  STAGE_CHANGED: { label: 'Pipeline stage changes', kind: 'event' },
  TEMPERATURE_CHANGED: { label: 'Lead temperature changes', kind: 'event' },
  MESSAGE_RECEIVED: { label: 'Customer sends a WhatsApp message', kind: 'event' },
  APPOINTMENT_BOOKED: { label: 'Demo call booked', kind: 'event' },
  APPOINTMENT_REMINDER: { label: 'Before a demo call', kind: 'schedule' },
  NO_RESPONSE: { label: 'No contact for a period', kind: 'schedule' },
};
export const TRIGGER_KEYS = Object.keys(TRIGGERS) as [SalesTrigger, ...SalesTrigger[]];
export const EVENT_TRIGGERS = TRIGGER_KEYS.filter((t) => TRIGGERS[t].kind === 'event');

export const TEMPERATURES: SalesTemperature[] = ['HOT', 'WARM', 'COLD'];
export const SOURCES: SalesSource[] = ['SIGNUP', 'DEMO', 'WHATSAPP', 'WEBSITE', 'REFERRAL', 'MANUAL', 'OTHER'];
export const ACCOUNT_TYPES: SalesAccountType[] = ['advocate', 'chambers', 'firm', 'student'];

/** options = pick from a list; null = a number. */
export const CONDITION_FIELDS: Record<string, { label: string; options: readonly string[] | null }> = {
  stage: { label: 'Stage', options: STAGE_KEYS },
  previousStage: { label: 'Previous stage', options: STAGE_KEYS },
  temperature: { label: 'Temperature', options: TEMPERATURES },
  source: { label: 'Source', options: SOURCES },
  accountType: { label: 'Account type', options: ACCOUNT_TYPES },
  value: { label: 'Monthly value (Rs)', options: null },
};

export const ACTION_LABELS: Record<FlowAction['type'], string> = {
  SEND_MESSAGE: 'Send WhatsApp template',
  CREATE_TASK: 'Create follow-up task',
  NOTIFY_ASSIGNEE: 'Notify assigned person',
  NOTIFY_MANAGERS: 'Notify all admins',
  SET_FOLLOW_UP: 'Set next follow-up date',
  SET_TEMPERATURE: 'Set temperature',
  SET_STAGE: 'Move to stage',
};

/** {{variables}} a message template may use. */
export const TEMPLATE_VARIABLES: Array<{ key: string; label: string }> = [
  { key: 'name', label: 'First name' },
  { key: 'fullName', label: 'Full name' },
  { key: 'firm', label: 'Practice or firm name' },
  { key: 'city', label: 'City' },
  { key: 'link', label: 'The right page for them (plan page if not paid, else the app)' },
  { key: 'salesperson', label: 'Assigned person' },
  { key: 'leadCode', label: 'Lead code' },
  { key: 'date', label: 'Demo date (demo triggers only)' },
  { key: 'time', label: 'Demo time (demo triggers only)' },
];

/** All conditions must match. No conditions = always matches. */
export function evaluateConditions(conditions: SalesCondition[], ctx: Record<string, unknown>): boolean {
  return conditions.every((c) => {
    const v = ctx[c.field];
    switch (c.op) {
      case 'eq': return typeof c.value === 'number' ? Number(v) === c.value && v != null : String(v) === String(c.value);
      case 'neq': return String(v) !== String(c.value);
      case 'gte': return v != null && Number.isFinite(Number(v)) && Number(v) >= Number(c.value);
      case 'lte': return v != null && Number.isFinite(Number(v)) && Number(v) <= Number(c.value);
      case 'in': return Array.isArray(c.value) && c.value.includes(String(v));
      default: return false;
    }
  });
}

/** First name for a greeting, without "Adv." in front. */
export function firstName(name: string): string {
  const parts = name.trim().replace(/^(adv\.?|advocate)\s+/i, '').split(/\s+/);
  return parts[0] || 'there';
}

/** Fills {{variables}}. Throws when one has no value: never send a message with a hole in it. */
export function renderTemplate(body: string, vars: Record<string, string | number | null | undefined>, key = 'message'): string {
  const missing = new Set<string>();
  const out = body.replace(/\{\{\s*(\w+)\s*\}\}/g, (_m, k: string) => {
    const v = String(vars[k] ?? '').trim();
    if (!v) missing.add(k);
    return v;
  });
  if (missing.size) throw new Error(`Template "${key}" has no value for ${[...missing].join(', ')}`);
  return out;
}

export function unknownVariables(body: string): string[] {
  const known = new Set(TEMPLATE_VARIABLES.map((v) => v.key));
  return [...new Set([...body.matchAll(/\{\{\s*(\w+)\s*\}\}/g)].map((m) => m[1]!).filter((k) => !known.has(k)))];
}

// ---- time: the business runs in IST -------------------------------------

const IST_MS = 5.5 * 3_600_000;
export const istHour = (d: Date) => new Date(d.getTime() + IST_MS).getUTCHours();
/** Flows send nothing from 21:00 to 09:00 IST, unless answering the customer. */
export const QUIET = { from: 21, to: 9 } as const;
export const inQuietHours = (d: Date) => { const h = istHour(d); return h >= QUIET.from || h < QUIET.to; };
/** The next 09:00 IST at or after `d`. */
export function quietHoursEnd(d: Date): Date {
  const ist = new Date(d.getTime() + IST_MS);
  let end = Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate(), QUIET.to) - IST_MS;
  if (end <= d.getTime()) end += 86_400_000;
  return new Date(end);
}
export const formatDate = (d: Date) => new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', weekday: 'short', day: 'numeric', month: 'short' }).format(d);
export const formatTime = (d: Date) => new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit', hour12: true }).format(d);

// ---- replies -------------------------------------------------------------

export const STOP_WORDS = new Set(['stop', 'unsubscribe', 'stop all', 'cancel']);
export const START_WORDS = new Set(['start', 'unstop', 'subscribe']);
export const normaliseReply = (text: string) => text.trim().toLowerCase().replace(/[.!\s]+$/g, '');

/**
 * Which option a reply picks: the button text, the option number ("2"), or
 * text that contains the option. Returns the option's index, or -1.
 */
export function matchReply(options: string[], reply: string): number {
  const r = normaliseReply(reply);
  if (!r) return -1;
  const opts = options.map((o) => o.trim().toLowerCase());
  const exact = opts.indexOf(r);
  if (exact !== -1) return exact;
  const num = /^(\d{1,2})$/.exec(r);
  if (num) { const i = Number(num[1]) - 1; return i >= 0 && i < opts.length ? i : -1; }
  // Longest option first, so "not now" wins over "now".
  const byLength = opts.map((o, i) => ({ o, i })).filter((x) => x.o.length >= 2).sort((a, b) => b.o.length - a.o.length);
  return byLength.find((x) => r.includes(x.o))?.i ?? -1;
}
