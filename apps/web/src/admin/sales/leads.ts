// Pure helpers for the leads list and the lead page: the pipeline order, labels
// for "what to do next", follow-up dates in IST, wa.me links and the merged
// timeline. No React, so they are easy to test.
import type {
  FlowRunSummary, SalesActivity, SalesLeadDetail, SalesMessage, SalesMeta, SalesNextAction, SalesStage,
} from '@lexdraft/types';

/** The pipeline in order (New → … → Paid). Lost and Disqualified are side exits, not steps. */
export const PIPELINE: SalesStage[] = ['NEW', 'CONTACTED', 'QUALIFIED', 'DEMO_BOOKED', 'DEMO_DONE', 'PLAN_CHOSEN', 'WON'];

/** Every stage for pickers, in pipeline order, then Lost (and Disqualified). */
export function stagesInOrder(meta: SalesMeta | undefined): Array<{ key: SalesStage; label: string }> {
  const all = meta?.stages ?? [];
  const rank = (k: SalesStage) => { const i = PIPELINE.indexOf(k); return i === -1 ? PIPELINE.length + (k === 'LOST' ? 0 : 1) : i; };
  return [...all].sort((a, b) => rank(a.key) - rank(b.key)).map((s) => ({ key: s.key, label: s.label }));
}

/** Position of the lead on the stepper: index in PIPELINE, or -1 when lost / disqualified. */
export const stageStep = (stage: SalesStage) => PIPELINE.indexOf(stage);

export const NEXT_LABEL: Record<SalesNextAction, string> = {
  overdue: 'Follow-up overdue', today: 'Follow-up today', hot: 'Hot', new: 'New, not contacted', later: '', closed: 'Closed',
};

export const channelLabel = (meta: SalesMeta | undefined, channel: string | null) =>
  channel ? meta?.channels?.find((c) => c.key === channel)?.label ?? channel.replace(/_/g, ' ') : 'Not recorded';

const IST_MS = 5.5 * 3_600_000;

/** ISO → value for <input type="datetime-local"> in IST. */
export const toIstInput = (iso: string | null) => (iso ? new Date(new Date(iso).getTime() + IST_MS).toISOString().slice(0, 16) : '');
/** <input type="datetime-local"> value (IST) → ISO. */
export const fromIstInput = (v: string) => (v ? new Date(`${v}:00+05:30`).toISOString() : null);

/** Quick follow-up choices: later today, tomorrow 10:00, in 3 days 10:00, next week 10:00 (IST). */
export function followUpPresets(now = new Date()): Array<{ label: string; iso: string }> {
  const ist = new Date(now.getTime() + IST_MS);
  const at10 = (days: number) => new Date(Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate() + days, 10) - IST_MS).toISOString();
  return [
    { label: 'In 2 hours', iso: new Date(now.getTime() + 2 * 3_600_000).toISOString() },
    { label: 'Tomorrow 10 am', iso: at10(1) },
    { label: 'In 3 days', iso: at10(3) },
    { label: 'Next week', iso: at10(7) },
  ];
}

/** "Overdue since 3 Jan", "Today 4:00 pm", "Tue 5 Jan, 10:00 am", or "" when none. */
export function followUpText(iso: string | null, now = new Date()): string {
  if (!iso) return '';
  const d = new Date(iso);
  const day = (x: Date) => new Date(x.getTime() + IST_MS).toISOString().slice(0, 10);
  const time = new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit', hour12: true }).format(d);
  const date = new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', weekday: 'short', day: 'numeric', month: 'short' }).format(d);
  if (d.getTime() < now.getTime()) return day(d) === day(now) ? `Overdue (today ${time})` : `Overdue since ${date}`;
  return day(d) === day(now) ? `Today ${time}` : `${date}, ${time}`;
}

/** wa.me link that opens WhatsApp with the message typed in (the API builds the same). */
export function waMeLink(phone: string, text?: string | null): string {
  const digits = phone.replace(/\D/g, '');
  return text?.trim() ? `https://wa.me/${digits}?text=${encodeURIComponent(text)}` : `https://wa.me/${digits}`;
}

export type TimelineItem =
  | { kind: 'activity'; at: string; id: string; activity: SalesActivity }
  | { kind: 'message'; at: string; id: string; message: SalesMessage }
  | { kind: 'run'; at: string; id: string; run: FlowRunSummary; event: 'started' | 'ended' };

/**
 * Activities, WhatsApp messages and flow runs on one line, newest first. The
 * "WhatsApp message sent / stored" activity of a send from the lead page is
 * dropped: the message itself is on the timeline.
 */
export function buildTimeline(d: Pick<SalesLeadDetail, 'activities' | 'messages' | 'runs'>): TimelineItem[] {
  const items: TimelineItem[] = [
    ...d.activities
      .filter((a) => !(a.type === 'MESSAGE' && /^WhatsApp message (sent|stored)/.test(a.title)))
      .map((a) => ({ kind: 'activity' as const, at: a.createdAt, id: `a:${a.id}`, activity: a })),
    ...d.messages.map((m) => ({ kind: 'message' as const, at: m.createdAt, id: `m:${m.id}`, message: m })),
    ...d.runs.flatMap((r) => [
      { kind: 'run' as const, at: r.startedAt, id: `r:${r.id}:s`, run: r, event: 'started' as const },
      ...(r.endedAt ? [{ kind: 'run' as const, at: r.endedAt, id: `r:${r.id}:e`, run: r, event: 'ended' as const }] : []),
    ]),
  ];
  return items.sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime() || a.id.localeCompare(b.id));
}

/** The one thing to do next with a lead, in words, for the "Next step" box. */
export function nextStepText(d: Pick<SalesLeadDetail, 'lead' | 'tasks'>, now = new Date()): { title: string; detail: string } {
  const { lead } = d;
  const manual = d.tasks.find((t) => !t.done && t.kind === 'MANUAL_MESSAGE');
  if (manual) return { title: 'Send the flow’s WhatsApp message', detail: `${manual.title}. Open it in WhatsApp, send it, then mark it sent.` };
  const late = d.tasks.filter((t) => !t.done).sort((a, b) => a.dueAt.localeCompare(b.dueAt))[0];
  if (lead.stage === 'LOST' || lead.stage === 'DISQUALIFIED') return { title: 'Closed', detail: lead.lostReason ? `Lost: ${lead.lostReason}` : 'Nothing to do.' };
  if (lead.nextFollowUpAt && new Date(lead.nextFollowUpAt).getTime() < now.getTime()) return { title: 'Follow up now', detail: `The follow-up was due ${followUpText(lead.nextFollowUpAt, now).replace(/^Overdue /, '')}.` };
  if (late) return { title: late.title, detail: `Task due ${followUpText(late.dueAt, now).replace(/^Overdue /, 'was due ')}.` };
  if (lead.nextFollowUpAt) return { title: 'Follow up', detail: followUpText(lead.nextFollowUpAt, now) };
  if (!lead.lastContactAt && lead.stage === 'NEW') return { title: 'Make the first contact', detail: 'Call them or send a WhatsApp message, then set the next follow-up.' };
  if (lead.stage === 'WON') return { title: 'Paying customer', detail: 'Set a follow-up if they need help getting started.' };
  return { title: 'Set the next follow-up', detail: 'No follow-up is planned for this lead.' };
}
