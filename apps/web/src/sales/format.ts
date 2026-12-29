import type { SalesMe, SalesMeetingMode, SalesTemperature, SalesTodayItem } from '@lexdraft/types';

// Dates and labels for the sales dashboard. Times show in India time (the
// team works 10:00–19:00 IST), whatever the phone's clock says.

const TZ = 'Asia/Kolkata';
const time = new Intl.DateTimeFormat('en-IN', { timeZone: TZ, hour: 'numeric', minute: '2-digit', hour12: true });
const day = new Intl.DateTimeFormat('en-IN', { timeZone: TZ, weekday: 'short', day: 'numeric', month: 'short' });
const dayKeyFmt = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' });

export const fmtTime = (iso: string) => time.format(new Date(iso)).replace(/\s?(am|pm)/i, (m) => ` ${m.trim().toLowerCase()}`);
export const fmtDay = (iso: string) => day.format(new Date(iso));
/** YYYY-MM-DD in India time, for grouping by day. */
export const dayKey = (iso: string | Date) => dayKeyFmt.format(typeof iso === 'string' ? new Date(iso) : iso);

/** "Today 3:30 pm", "Tomorrow 10:00 am", "Wed, 2 Jan 4:00 pm". */
export function fmtWhen(iso: string, now = new Date()): string {
  const k = dayKey(iso);
  if (k === dayKey(now)) return `Today ${fmtTime(iso)}`;
  if (k === dayKey(new Date(now.getTime() + 86_400_000))) return `Tomorrow ${fmtTime(iso)}`;
  if (k === dayKey(new Date(now.getTime() - 86_400_000))) return `Yesterday ${fmtTime(iso)}`;
  return `${fmtDay(iso)} ${fmtTime(iso)}`;
}

/** Value for <input type="datetime-local"> from an ISO time (the phone's own clock). */
export function toLocalInput(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}
/** ISO time from a datetime-local value, or null when empty or not a date. */
export function fromLocalInput(v: string): string | null {
  if (!v) return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

export const TEMP_LABEL: Record<SalesTemperature, string> = { HOT: 'Hot', WARM: 'Warm', COLD: 'Cold' };

const MODE_FALLBACK: Record<SalesMeetingMode, string> = {
  VISIT: 'Office visit', VIDEO: 'Video call', PHONE: 'Phone call', WHATSAPP: 'WhatsApp call', EVENT: 'At an event',
};
export const modeLabel = (me: SalesMe | undefined, m: SalesMeetingMode) => me?.labels.meetingModes.find((x) => x.key === m)?.label ?? MODE_FALLBACK[m];
export const stageLabel = (me: SalesMe | undefined, s: string) => me?.labels.stages.find((x) => x.key === s)?.label ?? s;

export const KIND_LABEL: Record<SalesTodayItem['kind'], string> = {
  meeting: 'Meeting', task: 'Task', follow_up: 'Follow-up', reply: 'Replied', accept: 'Accept',
};

export const MESSAGE_STATUS: Record<string, string> = {
  QUEUED: 'Sending', SENT: 'Sent', DELIVERED: 'Delivered', READ: 'Read', FAILED: 'Failed',
  SIMULATED: 'Not sent (test mode)', RECEIVED: '',
};

/** tel: link from a revealed number (spaces and dashes dropped). */
export const telHref = (phone: string) => `tel:${phone.replace(/[^\d+]/g, '')}`;
/** wa.me link: digits only, with an optional message. */
export function waHref(phone: string, text?: string): string {
  const digits = phone.replace(/\D/g, '');
  return `https://wa.me/${digits}${text ? `?text=${encodeURIComponent(text)}` : ''}`;
}

/** Monday 00:00 to next Monday 00:00 (the phone's clock) for the week holding `d`, shifted by `offset` weeks. */
export function weekRange(d: Date, offset = 0): { from: Date; to: Date } {
  const start = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const dow = (start.getDay() + 6) % 7; // Monday = 0
  start.setDate(start.getDate() - dow + offset * 7);
  const end = new Date(start);
  end.setDate(end.getDate() + 7);
  return { from: start, to: end };
}

export const isManager = (role: SalesMe['role'] | undefined) => role === 'manager' || role === 'owner';
