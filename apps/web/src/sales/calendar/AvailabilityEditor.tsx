import { useEffect, useState, type FormEvent } from 'react';
import type { SalesAvailability, SalesTimeOff, SalesWorkHours } from '@lexdraft/types';
import { useUIStore } from '@/store/ui';
import { errorText } from '../api';
import { Loading, LoadError } from '../components/bits';
import { useSalesViewer } from '../queries';
import { calendarApi, useAvailability, useAvailabilityAction } from './api';
import { addDays, todayYmd } from './week';

// Working hours and time off for one person (Phase 2). Used on the person
// page (numbers/PersonView.tsx). The server checks the same rules.

export const COMPANY: SalesWorkHours = { days: [1, 2, 3, 4, 5, 6], from: '10:00', to: '19:00' };
/** Monday first, as people read a week here. */
const DAY_CHIPS = [
  { d: 1, label: 'Mon' }, { d: 2, label: 'Tue' }, { d: 3, label: 'Wed' }, { d: 4, label: 'Thu' },
  { d: 5, label: 'Fri' }, { d: 6, label: 'Sat' }, { d: 0, label: 'Sun' },
];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** 06:00 to 23:30, every half hour. */
export const TIME_OPTIONS = Array.from({ length: 36 }, (_, i) => {
  const m = 6 * 60 + i * 30;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${m % 60 ? '30' : '00'}`;
});
/** "14:30" -> "2:30 pm". */
export function timeLabel(hhmm: string): string {
  const h = Number(hhmm.slice(0, 2));
  return `${h % 12 || 12}:${hhmm.slice(3)} ${h < 12 ? 'am' : 'pm'}`;
}

export interface HoursDraft { own: boolean; days: number[]; from: string; to: string }
const COMPANY_DRAFT: HoursDraft = { own: false, days: [...COMPANY.days], from: COMPANY.from, to: COMPANY.to };

export function hoursDraftOf(a: SalesAvailability): HoursDraft {
  return { own: !a.usesCompanyHours, days: [...a.workHours.days], from: a.workHours.from, to: a.workHours.to };
}

/** What is wrong with the hours, in plain words; null when they can be saved. */
export function hoursDraftProblem(d: HoursDraft): string | null {
  if (!d.own) return null;
  if (!d.days.length) return 'Pick at least one working day.';
  if (!/^\d{2}:\d{2}$/.test(d.from) || !/^\d{2}:\d{2}$/.test(d.to)) return 'Pick the start and end times.';
  if (d.from >= d.to) return 'The start time must be before the end time.';
  return null;
}
/** What goes to PATCH /availability/:userId/hours (null = company hours). */
export const hoursBody = (d: HoursDraft): SalesWorkHours | null =>
  d.own ? { days: [...new Set(d.days)].sort((a, b) => a - b), from: d.from, to: d.to } : null;

export interface TimeOffDraft { startsOn: string; endsOn: string; note: string }

/** The last day may be left empty: one day off. */
export function timeOffDraftProblem(d: TimeOffDraft, today = todayYmd()): string | null {
  if (!d.startsOn) return 'Pick the first day off.';
  const end = d.endsOn || d.startsOn;
  if (end < d.startsOn) return 'The last day must be on or after the first day.';
  if (end < today) return 'That time is already over.';
  if ((Date.parse(end) - Date.parse(d.startsOn)) / 86_400_000 > 90) return 'Time off can be at most 90 days at once.';
  return null;
}

/** The same check as the server's 409 time_off_overlap: "Priya already has time off on 31 Dec". */
export function timeOffOverlap(d: TimeOffDraft, name: string, timeOff: SalesTimeOff[]): string | null {
  if (!d.startsOn) return null;
  const end = d.endsOn || d.startsOn;
  const clash = timeOff.filter((t) => t.startsOn <= end && t.endsOn >= d.startsOn).sort((a, b) => a.startsOn.localeCompare(b.startsOn))[0];
  if (!clash) return null;
  const from = clash.startsOn > d.startsOn ? clash.startsOn : d.startsOn;
  const to = clash.endsOn < end ? clash.endsOn : end;
  return `${name} already has time off on ${rangeLabel(from, to)}`;
}

/** "2 Jan", "2–3 Jan", "30 Dec – 2 Jan". */
export function rangeLabel(startsOn: string, endsOn: string): string {
  const [am, ad] = [Number(startsOn.slice(5, 7)), Number(startsOn.slice(8))];
  const [bm, bd] = [Number(endsOn.slice(5, 7)), Number(endsOn.slice(8))];
  if (startsOn === endsOn) return `${ad} ${MONTHS[am - 1]}`;
  return am === bm ? `${ad}–${bd} ${MONTHS[am - 1]}` : `${ad} ${MONTHS[am - 1]} – ${bd} ${MONTHS[bm - 1]}`;
}

/** "Working now", "Off today", "Not working now". */
export const statusLine = (a: SalesAvailability) => (a.offToday ? 'Off today' : a.workingNow ? 'Working now' : 'Not working now');

function daysText(days: number[]): string {
  if (days.length === 7) return 'Every day';
  if (days.length === 6 && !days.includes(0)) return 'Mon to Sat';
  return DAY_CHIPS.filter((c) => days.includes(c.d)).map((c) => c.label).join(', ');
}

export function AvailabilityEditor({ userId, canEdit }: { userId: string; canEdit: boolean }) {
  const q = useAvailability();
  if (q.isPending) return <Loading />;
  if (q.isError) return <LoadError error={q.error} retry={() => void q.refetch()} />;
  const a = q.data.find((p) => p.userId === userId);
  if (!a) return <div className="sl-card sl-empty">Working hours are kept for sales staff only.</div>;
  return <AvailabilityCard a={a} canEdit={canEdit} />;
}

export function AvailabilityCard({ a, canEdit }: { a: SalesAvailability; canEdit: boolean }) {
  const me = useSalesViewer();
  return (
    <section className="sl-card sl-stack" aria-label="Working hours and time off">
      <div className="sl-avail-head">
        <h3 className="sl-section-title" style={{ margin: 0 }}>Working hours</h3>
        <span className="sl-pill" data-state={a.offToday ? 'off' : a.workingNow ? 'on' : 'idle'}>{statusLine(a)}</span>
      </div>
      {canEdit ? <HoursForm a={a} self={me?.id === a.userId} /> : (
        <p className="sl-row-sub" style={{ margin: 0 }}>
          {a.usesCompanyHours ? 'Company hours: ' : ''}{daysText(a.workHours.days)}, {timeLabel(a.workHours.from)} to {timeLabel(a.workHours.to)}
        </p>
      )}
      <TimeOffList a={a} canEdit={canEdit} />
    </section>
  );
}

/** Saved hours like 09:15 still show in the list. */
const withValue = (opts: string[], v: string) => (opts.includes(v) ? opts : [...opts, v].sort());

function HoursForm({ a, self }: { a: SalesAvailability; self: boolean }) {
  const [d, setD] = useState<HoursDraft>(() => hoursDraftOf(a));
  const [tried, setTried] = useState(false);
  useEffect(() => { setD(hoursDraftOf(a)); }, [a]);
  const showToast = useUIStore((s) => s.showToast);
  const save = useAvailabilityAction(() => calendarApi.setHours(a.userId, hoursBody(d)));
  const problem = hoursDraftProblem(d);
  const toggle = (day: number) => setD({ ...d, days: d.days.includes(day) ? d.days.filter((x) => x !== day) : [...d.days, day] });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    setTried(true);
    if (problem) return;
    save.mutate(undefined, { onSuccess: () => showToast({ type: 'sage', text: 'Working hours saved' }) });
  };
  const id = (k: string) => `av-${a.userId}-${k}`;
  return (
    <form className="sl-stack" onSubmit={submit} aria-label="Working hours">
      <fieldset className="sl-choice sl-avail-choice" aria-label="Which hours">
        <label><input type="radio" name={id('own')} checked={!d.own} onChange={() => setD({ ...COMPANY_DRAFT })} />Company hours</label>
        <label><input type="radio" name={id('own')} checked={d.own} onChange={() => setD({ ...d, own: true })} />{self ? 'My own hours' : 'Own hours'}</label>
      </fieldset>
      {!d.own && <p className="sl-row-sub" style={{ margin: 0 }}>Mon to Sat, 10:00 am to 7:00 pm.</p>}
      {d.own && (
        <>
          <fieldset className="sl-choice sl-day-chips" aria-label="Working days">
            {DAY_CHIPS.map((c) => (
              <label key={c.d}><input type="checkbox" checked={d.days.includes(c.d)} onChange={() => toggle(c.d)} />{c.label}</label>
            ))}
          </fieldset>
          <div className="sl-two">
            <div className="sl-field">
              <label htmlFor={id('from')}>From</label>
              <select id={id('from')} className="input" value={d.from} onChange={(e) => setD({ ...d, from: e.target.value })}>
                {withValue(TIME_OPTIONS, d.from).map((t) => <option key={t} value={t}>{timeLabel(t)}</option>)}
              </select>
            </div>
            <div className="sl-field">
              <label htmlFor={id('to')}>To</label>
              <select id={id('to')} className="input" value={d.to} onChange={(e) => setD({ ...d, to: e.target.value })}>
                {withValue(TIME_OPTIONS, d.to).map((t) => <option key={t} value={t}>{timeLabel(t)}</option>)}
              </select>
            </div>
          </div>
        </>
      )}
      {(tried || d.own) && problem && <div className="sl-field-error" role="alert">{problem}</div>}
      {save.isError && <div className="sl-error" data-tone="danger" role="alert">{errorText(save.error, 'Could not save the hours.')}</div>}
      <button type="submit" className="btn btn-primary" disabled={save.isPending}>{save.isPending ? 'Saving…' : 'Save hours'}</button>
    </form>
  );
}

function TimeOffList({ a, canEdit }: { a: SalesAvailability; canEdit: boolean }) {
  const [adding, setAdding] = useState(false);
  // The row asking "Cancel time off for 31 Dec?" (one at a time).
  const [asking, setAsking] = useState<string | null>(null);
  const showToast = useUIStore((s) => s.showToast);
  const cancel = useAvailabilityAction((id: string) => calendarApi.cancelTimeOff(id));
  return (
    <div className="sl-stack">
      <div className="sl-avail-head">
        <h3 className="sl-section-title" style={{ margin: 0 }}>Time off</h3>
        {canEdit && !adding && <button type="button" className="btn" onClick={() => setAdding(true)}>Add time off</button>}
      </div>
      {a.timeOff.length === 0 && <p className="sl-row-sub" style={{ margin: 0 }}>No time off coming up.</p>}
      {a.timeOff.length > 0 && (
        <ul className="sl-list">
          {a.timeOff.map((t) => (
            <TimeOffRow key={t.id} t={t} canEdit={canEdit} asking={asking === t.id} pending={cancel.isPending}
              onAsk={() => setAsking(t.id)} onNo={() => setAsking(null)}
              onYes={() => cancel.mutate(t.id, {
                onSuccess: () => { setAsking(null); showToast({ type: 'sage', text: 'Time off cancelled' }); },
                onError: (err) => showToast({ type: 'vermillion', text: errorText(err, 'Could not cancel.') }),
              })} />
          ))}
        </ul>
      )}
      {canEdit && adding && <TimeOffForm userId={a.userId} name={a.name} timeOff={a.timeOff} onDone={() => setAdding(false)} />}
    </div>
  );
}

/** One time off; "Cancel time off" asks first, in the row: "Cancel time off for 31 Dec? Yes / No". */
export function TimeOffRow({ t, canEdit, asking, pending, onAsk, onYes, onNo }: {
  t: SalesTimeOff; canEdit: boolean; asking: boolean; pending: boolean; onAsk: () => void; onYes: () => void; onNo: () => void;
}) {
  const label = rangeLabel(t.startsOn, t.endsOn);
  return (
    <li className="sl-timeoff-row" data-asking={asking || undefined}>
      <div className="sl-row-main">
        <div className="sl-row-title">{label}</div>
        {t.note && <div className="sl-row-sub">{t.note}</div>}
      </div>
      {canEdit && !asking && (
        <button type="button" className="btn" onClick={onAsk} aria-label={`Cancel time off ${label}`}>Cancel time off</button>
      )}
      {canEdit && asking && (
        <div className="sl-timeoff-confirm" role="group" aria-label={`Cancel time off for ${label}?`}>
          <span>Cancel time off for {label}?</span>
          <span className="sl-timeoff-confirm-btns">
            <button type="button" className="btn btn-primary" disabled={pending} onClick={onYes}>{pending ? 'Cancelling…' : 'Yes'}</button>
            <button type="button" className="btn" disabled={pending} onClick={onNo}>No</button>
          </span>
        </div>
      )}
    </li>
  );
}

export function TimeOffForm({ userId, name = 'This person', timeOff = [], onDone }: {
  userId: string; name?: string; timeOff?: SalesTimeOff[]; onDone: () => void;
}) {
  const today = todayYmd();
  const [d, setD] = useState<TimeOffDraft>({ startsOn: addDays(today, 1), endsOn: '', note: '' });
  const [tried, setTried] = useState(false);
  const showToast = useUIStore((s) => s.showToast);
  const add = useAvailabilityAction(() => calendarApi.addTimeOff(userId, { startsOn: d.startsOn, endsOn: d.endsOn || d.startsOn, note: d.note.trim() || null }));
  // Time off already there for these days: said here, before the server's 409 says the same.
  const problem = timeOffDraftProblem(d, today) ?? timeOffOverlap(d, name, timeOff);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    setTried(true);
    if (problem) return;
    add.mutate(undefined, { onSuccess: () => { showToast({ type: 'sage', text: 'Time off added' }); onDone(); } });
  };
  const id = (k: string) => `to-${userId}-${k}`;
  return (
    <form className="sl-stack sl-timeoff-form" onSubmit={submit} aria-label="Add time off" noValidate>
      <div className="sl-two">
        <div className="sl-field">
          <label htmlFor={id('from')}>First day</label>
          <input id={id('from')} className="input" type="date" min={today} value={d.startsOn} onChange={(e) => setD({ ...d, startsOn: e.target.value })} />
        </div>
        <div className="sl-field">
          <label htmlFor={id('to')}>Last day <span className="hint">(optional)</span></label>
          <input id={id('to')} className="input" type="date" min={d.startsOn || today} value={d.endsOn} onChange={(e) => setD({ ...d, endsOn: e.target.value })} />
        </div>
      </div>
      <div className="sl-field">
        <label htmlFor={id('note')}>Note <span className="hint">(optional)</span></label>
        <input id={id('note')} className="input" maxLength={300} placeholder="Leave, family function, training…" value={d.note} onChange={(e) => setD({ ...d, note: e.target.value })} />
      </div>
      {tried && problem && <div className="sl-field-error" role="alert">{problem}</div>}
      {add.isError && <div className="sl-error" data-tone="danger" role="alert">{errorText(add.error, 'Could not add the time off.')}</div>}
      <div className="sl-composer-row">
        <button type="button" className="btn" onClick={onDone}>Close</button>
        <button type="submit" className="btn btn-primary" disabled={add.isPending}>{add.isPending ? 'Adding…' : 'Add'}</button>
      </div>
    </form>
  );
}
