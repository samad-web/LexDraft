// Pure helpers for the sales screens: describing rules in words, money,
// dates and small state rules. No React, so they are easy to test.
import type {
  ConditionOp, FlowAction, SalesCondition, SalesMeta, SalesStage, SalesTemplate, SalesTrigger,
} from '@lexdraft/types';

const IST = 'Asia/Kolkata';
const moneyFmt = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', notation: 'compact', maximumFractionDigits: 1 });
const moneyFull = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 });
const dateTimeFmt = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: IST });
const dateFmt = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: IST });

export const money = (v: number | null | undefined) => moneyFmt.format(v ?? 0);
export const moneyExact = (v: number | null | undefined) => moneyFull.format(v ?? 0);
export const fmtDateTime = (iso: string | null | undefined) => (iso ? dateTimeFmt.format(new Date(iso)) : '-');
export const fmtDate = (iso: string | null | undefined) => (iso ? dateFmt.format(new Date(iso)) : '-');

/** "3 days", "1 day 2 hours", "45 minutes". */
export function duration(minutes: number): string {
  const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;
  const m = Math.max(0, Math.round(minutes));
  const d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60), mm = m % 60;
  const parts = [d && plural(d, 'day'), h && plural(h, 'hour'), mm && plural(mm, 'minute')].filter(Boolean);
  return parts.length ? parts.join(' ') : '0 minutes';
}

/** Free text and buttons can go only within 24 hours of the customer's last message. */
export function windowOpen(lastInboundAt: string | null, now = Date.now()): boolean {
  return !!lastInboundAt && now - new Date(lastInboundAt).getTime() < 24 * 3_600_000;
}

export const stageLabel = (meta: SalesMeta | undefined, key: string) => meta?.stages.find((s) => s.key === key)?.label ?? key;
const triggerOf = (meta: SalesMeta | undefined, key: string) => meta?.triggers.find((t) => t.key === key);
const fieldOf = (meta: SalesMeta | undefined, key: string) => meta?.conditionFields.find((f) => f.key === key);

const LABELS: Record<string, string> = {
  HOT: 'Hot', WARM: 'Warm', COLD: 'Cold',
  SIGNUP: 'Sign-up', DEMO: 'Demo booking', WHATSAPP: 'WhatsApp', WEBSITE: 'Website', REFERRAL: 'Referral', MANUAL: 'Added by hand', OTHER: 'Other',
  advocate: 'Advocate', chambers: 'Chambers', firm: 'Law firm', student: 'Law student',
};

/** Words for a condition value: stage labels from meta, friendly names for the rest. */
export function valueLabel(meta: SalesMeta | undefined, field: string, value: string | number): string {
  if (field === 'stage' || field === 'previousStage') return stageLabel(meta, String(value));
  if (field === 'value') return moneyExact(Number(value));
  return LABELS[String(value)] ?? String(value);
}

const OP_WORDS: Record<ConditionOp, string> = { eq: 'is', neq: 'is not', gte: 'is at least', lte: 'is at most', in: 'is any of' };

export function describeCondition(meta: SalesMeta | undefined, c: SalesCondition): string {
  const f = fieldOf(meta, c.field);
  const values = Array.isArray(c.value) ? c.value : [c.value];
  return `${f?.label ?? c.field} ${OP_WORDS[c.op]} ${values.map((v) => valueLabel(meta, c.field, v)).join(', ')}`;
}

/** WHEN part: the trigger, with its timing for scheduled triggers. */
export function describeTrigger(meta: SalesMeta | undefined, trigger: SalesTrigger, delayMinutes: number): string {
  const t = triggerOf(meta, trigger);
  const label = t?.label ?? trigger;
  if (trigger === 'APPOINTMENT_REMINDER') return `${duration(delayMinutes)} before a demo call`;
  if (trigger === 'NO_RESPONSE') return `No contact for ${duration(delayMinutes)}`;
  return label;
}

export function describeAction(a: FlowAction, meta?: SalesMeta, templates?: SalesTemplate[]): string {
  switch (a.type) {
    case 'SEND_MESSAGE': {
      const t = templates?.find((x) => x.key === a.templateKey);
      return `Send WhatsApp "${t?.name ?? a.templateKey}"`;
    }
    case 'CREATE_TASK': return `Task "${a.title}", due in ${a.dueInHours}h${a.priority && a.priority !== 'NORMAL' ? ` (${a.priority.toLowerCase()} priority)` : ''}`;
    case 'NOTIFY_ASSIGNEE': return `Tell the assigned person: "${a.title}"`;
    case 'NOTIFY_MANAGERS': return `Tell all admins: "${a.title}"`;
    case 'SET_FOLLOW_UP': return `Set next follow-up in ${a.inHours}h`;
    case 'SET_TEMPERATURE': return `Mark as ${LABELS[a.temperature] ?? a.temperature}`;
    case 'SET_STAGE': return `Move to ${stageLabel(meta, a.stage)}`;
    case 'SET_WHATSAPP_CONSENT': return a.granted ? 'Record: yes to WhatsApp tips' : 'Record: no more WhatsApp tips';
  }
}

/** Operators offered for a field: a list field (is / is not / is any of) or a number field (≥ ≤ is). */
export function opsFor(meta: SalesMeta | undefined, field: string): Array<{ op: ConditionOp; label: string }> {
  const f = fieldOf(meta, field);
  return f?.options
    ? [{ op: 'eq', label: 'is' }, { op: 'neq', label: 'is not' }, { op: 'in', label: 'is any of' }]
    : [{ op: 'gte', label: '≥' }, { op: 'lte', label: '≤' }, { op: 'eq', label: 'is' }];
}

/** A fresh condition for `field`: changing the field resets the operator and value. */
export function conditionFor(meta: SalesMeta | undefined, field: string): SalesCondition {
  const f = fieldOf(meta, field);
  if (f?.options) return { field, op: 'eq', value: f.options[0] ?? '' };
  return { field, op: 'gte', value: 0 };
}

/** Changing the operator keeps what fits: 'in' needs a list, the others one value. */
export function withOp(c: SalesCondition, op: ConditionOp): SalesCondition {
  if (op === 'in') return { ...c, op, value: Array.isArray(c.value) ? c.value : [String(c.value)] };
  if (Array.isArray(c.value)) return { ...c, op, value: c.value[0] ?? '' };
  return { ...c, op };
}

/** What happens when a card is dropped on a stage. Lost needs a reason first. */
export function planMove(from: SalesStage, to: SalesStage): 'none' | 'ask-reason' | 'move' {
  if (from === to) return 'none';
  return to === 'LOST' ? 'ask-reason' : 'move';
}

/** A blank action of each type, for the editors. */
export function blankAction(type: FlowAction['type'], templates: SalesTemplate[] = []): FlowAction {
  switch (type) {
    case 'SEND_MESSAGE': return { type, templateKey: templates.find((t) => t.active)?.key ?? '' };
    case 'CREATE_TASK': return { type, title: 'Call the customer', dueInHours: 4, priority: 'NORMAL' };
    case 'NOTIFY_ASSIGNEE': return { type, title: 'Have a look at this lead' };
    case 'NOTIFY_MANAGERS': return { type, title: 'Have a look at this lead' };
    case 'SET_FOLLOW_UP': return { type, inHours: 24 };
    case 'SET_TEMPERATURE': return { type, temperature: 'WARM' };
    case 'SET_STAGE': return { type, stage: 'CONTACTED' };
    case 'SET_WHATSAPP_CONSENT': return { type, granted: true, source: 'flow' };
  }
}

export const tempLabel = (t: string) => LABELS[t] ?? t;
export const sourceLabel = (s: string) => LABELS[s] ?? s;
export const accountLabel = (a: string | null) => (a ? LABELS[a] ?? a : 'Not set');

export const MESSAGE_STATUS_LABEL: Record<string, string> = {
  QUEUED: 'Sending', SENT: 'Sent', DELIVERED: 'Delivered', READ: 'Read', FAILED: 'Not delivered',
  SIMULATED: 'Not sent (test mode)', RECEIVED: 'Received',
};
export const RUN_STATUS_LABEL: Record<string, string> = {
  ACTIVE: 'Running', WAITING_REPLY: 'Waiting for reply', COMPLETED: 'Finished', STOPPED: 'Stopped', FAILED: 'Failed',
};

export type MetaApproval = 'approved' | 'pending' | 'rejected' | 'not_submitted' | 'unknown';
export const META_APPROVAL_LABEL: Record<MetaApproval, string> = {
  approved: 'Approved by Meta', pending: 'Waiting for Meta', rejected: 'Rejected by Meta', not_submitted: 'Not submitted', unknown: 'Linked (status not checked)',
};

/**
 * Meta approval of a template, from what we already have: the status the API
 * stores on the template (when it has one), else the linked Wasi template's
 * status in the Wasi list, else "not submitted" when nothing is linked.
 */
export function metaApproval(
  t: SalesTemplate & { approvalStatus?: string | null; wasiStatus?: string | null },
  wasi: Array<{ name: string; status: string }> | undefined,
): MetaApproval {
  const norm = (s: string): MetaApproval => {
    const v = s.toLowerCase();
    if (v === 'approved' || v === 'active') return 'approved';
    if (v === 'rejected' || v === 'disabled' || v === 'paused') return 'rejected';
    if (v === 'not_submitted' || v === 'none' || v === '') return 'not_submitted';
    return 'pending';
  };
  const stored = t.approvalStatus ?? t.wasiStatus;
  if (stored) return norm(stored);
  if (!t.wasiTemplate) return 'not_submitted';
  const w = wasi?.find((x) => x.name === t.wasiTemplate);
  return w ? norm(w.status) : wasi?.length ? 'pending' : 'unknown';
}
