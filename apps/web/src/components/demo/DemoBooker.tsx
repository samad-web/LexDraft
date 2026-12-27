import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import {
  longDate, monthGrid, monthLabel, partOfDay, shiftMonth, slotTime, todayIst,
  type DemoBooked, type DemoSlots,
} from '@/lib/demo-booking';
import { FOREIGN_NUMBER_MESSAGE, isIndianMobile, readIndianMobile, toE164India } from '@/lib/indian-phone';
import './demo-booker.css';

// =============================================================================
// DifAi's own demo booker (owner 2026-12-27: "should show according to our
// application UI ... trendy, modern and impressive"). Free times come from the
// owner's Google Calendar (api: demo-booking.service); booking puts the demo
// on that calendar with a Meet link and Google emails the invite.
// =============================================================================

type Step = 'when' | 'details' | 'done';
const WEEK = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const SEE = [
  { t: 'AI drafting', d: 'Complaints, affidavits, notices and bail applications, in the format Indian courts expect.' },
  { t: 'Case diary', d: 'Hearings, deadlines and matters in one place.' },
  { t: 'eCourts tracking', d: 'Case status and next dates, updated for you.' },
];

export function DemoBooker(props: { minutes: number; onUnavailable: () => void }): JSX.Element {
  const slots = useQuery({
    queryKey: ['demo', 'slots'],
    queryFn: () => api.get<DemoSlots>('/demo/slots'),
    refetchInterval: 120_000,
    retry: 1,
  });
  const { onUnavailable } = props;
  useEffect(() => { if (slots.isError) onUnavailable(); }, [slots.isError, onUnavailable]);

  const days = slots.data?.days ?? [];
  const byDate = useMemo(() => new Map(days.map((d) => [d.date, d.slots])), [days]);
  const minutes = slots.data?.minutes ?? props.minutes;
  const today = todayIst();
  const [month, setMonth] = useState(today.slice(0, 7));
  const [date, setDate] = useState<string | null>(null);
  const [start, setStart] = useState<string | null>(null);
  const [step, setStep] = useState<Step>('when');
  const [booked, setBooked] = useState<DemoBooked | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const mainRef = useRef<HTMLElement>(null);

  // On a phone the booking pane sits below the brand panel: bring each new
  // step into view.
  const firstStep = useRef(true);
  useEffect(() => {
    if (firstStep.current) { firstStep.current = false; return; }
    if (window.innerWidth <= 900) mainRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [step]);

  // Open on the first day that has a free time.
  useEffect(() => {
    if (date || !days.length) return;
    setDate(days[0]!.date);
    setMonth(days[0]!.date.slice(0, 7));
  }, [days, date]);

  const firstMonth = today.slice(0, 7);
  const lastMonth = days.length ? days[days.length - 1]!.date.slice(0, 7) : firstMonth;
  const daySlots = date ? byDate.get(date) ?? [] : [];
  const groups = useMemo(() => {
    const g = new Map<string, string[]>();
    for (const s of daySlots) g.set(partOfDay(s), [...(g.get(partOfDay(s)) ?? []), s]);
    return [...g];
  }, [daySlots]);

  return (
    <div className="db-shell">
      <aside className="db-brand" aria-label="About the demo">
        <div className="db-aurora" aria-hidden="true" />
        <div className="db-brand-inner">
          <div className="db-kicker"><span className="db-live" aria-hidden="true" />Live walkthrough</div>
          <h1 className="db-title">See DifAi draft your next matter.</h1>
          <div className="db-meta">
            <span><ClockIcon />{minutes} min</span>
            <span><VideoIcon />Google Meet</span>
            <span><GlobeIcon />India time (IST)</span>
          </div>
          <ul className="db-see">
            {SEE.map((s, i) => (
              <li key={s.t} style={{ animationDelay: `${120 + i * 90}ms` }}>
                <span className="db-see-n">{String(i + 1).padStart(2, '0')}</span>
                <span><strong>{s.t}</strong><br />{s.d}</span>
              </li>
            ))}
          </ul>
          <p className="db-bring">Bring a matter you&apos;re working on (no client details needed) and we&apos;ll draft it with you on the call.</p>
          <ol className="db-steps" aria-label="Booking steps">
            {(['when', 'details', 'done'] as Step[]).map((s, i) => (
              <li key={s} data-on={step === s || (s === 'when' && step !== 'when') || (s === 'details' && step === 'done') ? '' : undefined}>
                <span>{i + 1}</span>{s === 'when' ? 'Pick a time' : s === 'details' ? 'Your details' : 'Confirmed'}
              </li>
            ))}
          </ol>
        </div>
      </aside>

      <section className="db-main" ref={mainRef}>
        {step === 'when' && (
          <div className="db-when db-in" key="when">
            <div className="db-cal">
              <div className="db-cal-head">
                <h2>{monthLabel(month)}</h2>
                <div className="db-cal-nav">
                  <button type="button" aria-label="Previous month" disabled={month <= firstMonth} onClick={() => setMonth(shiftMonth(month, -1))}><Chevron dir="left" /></button>
                  <button type="button" aria-label="Next month" disabled={month >= lastMonth} onClick={() => setMonth(shiftMonth(month, 1))}><Chevron dir="right" /></button>
                </div>
              </div>
              <div className="db-grid" role="grid" aria-label={`Days in ${monthLabel(month)}`}>
                {WEEK.map((w) => <div key={w} className="db-wd" role="columnheader">{w.slice(0, 2)}</div>)}
                {monthGrid(month).flat().map((d, i) => {
                  if (!d) return <div key={`pad-${i}`} />;
                  const open = byDate.has(d);
                  return (
                    <button
                      key={d}
                      type="button"
                      role="gridcell"
                      className="db-day"
                      data-open={open ? '' : undefined}
                      data-today={d === today ? '' : undefined}
                      aria-selected={d === date}
                      aria-label={`${longDate(d)}${open ? `, ${byDate.get(d)!.length} times free` : ', no times'}`}
                      disabled={!open}
                      onClick={() => { setDate(d); setStart(null); setNotice(null); }}
                    >
                      {Number(d.slice(8))}
                    </button>
                  );
                })}
              </div>
              {slots.isLoading && <p className="db-hint">Checking the calendar…</p>}
              {slots.isSuccess && !days.length && <p className="db-hint">No free times in the next 30 days. Please check back soon.</p>}
            </div>

            <div className="db-times" aria-live="polite">
              {date ? (
                <>
                  <h3>{longDate(date)}</h3>
                  {notice && <p className="db-notice" role="alert">{notice}</p>}
                  {groups.map(([label, list]) => (
                    <div key={label} className="db-group">
                      <div className="db-group-label">{label}</div>
                      <div className="db-chips">
                        {list.map((s, i) => (
                          <button
                            key={`${date}-${s}`}
                            type="button"
                            className="db-chip"
                            aria-pressed={s === start}
                            style={{ animationDelay: `${i * 35}ms` }}
                            onClick={() => setStart(s)}
                          >
                            {slotTime(s)}
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
                </>
              ) : (
                <div className="db-times-empty">{slots.isLoading ? <span className="db-shimmer" /> : 'Pick a day to see the free times.'}</div>
              )}
              <button
                type="button"
                className="btn btn-primary db-next"
                disabled={!start}
                onClick={() => setStep('details')}
              >
                {start ? `Continue with ${slotTime(start)}` : 'Choose a time'}
                <Chevron dir="right" />
              </button>
            </div>
          </div>
        )}

        {step === 'details' && start && (
          <DetailsStep
            start={start}
            minutes={minutes}
            onBack={() => setStep('when')}
            onBooked={(b) => { setBooked(b); setStep('done'); }}
            onSlotGone={(msg) => { setNotice(msg); setStart(null); setStep('when'); void slots.refetch(); }}
          />
        )}

        {step === 'done' && booked && <DoneStep booked={booked} />}
      </section>
    </div>
  );
}

function DetailsStep(props: {
  start: string; minutes: number; onBack: () => void;
  onBooked: (b: DemoBooked) => void; onSlotGone: (msg: string) => void;
}): JSX.Element {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [phoneError, setPhoneError] = useState<string | null>(null);
  const [firm, setFirm] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);
  const book = useMutation({
    mutationFn: () => api.post<DemoBooked>('/demo/book', {
      start: props.start,
      name: name.trim(),
      email: email.trim(),
      phone: toE164India(phone),
      firmName: firm.trim() || undefined,
      notes: notes.trim() || undefined,
    }),
  });
  const date = todayIst(new Date(props.start));
  const end = new Date(new Date(props.start).getTime() + props.minutes * 60_000).toISOString();

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!isIndianMobile(phone)) { setPhoneError('Enter your 10-digit WhatsApp number.'); return; }
    try {
      props.onBooked(await book.mutateAsync());
    } catch (err) {
      const code = (err as { response?: { data?: { code?: string } } }).response?.data?.code;
      if (code === 'slot_gone') props.onSlotGone((err as Error).message);
      else setError((err as Error).message || 'Could not book that. Please try again.');
    }
  };

  return (
    <form className="db-details db-in" key="details" onSubmit={onSubmit} noValidate={false}>
      <button type="button" className="db-back" onClick={props.onBack}><Chevron dir="left" />Change time</button>
      <div className="db-pick">
        <div className="db-pick-date">
          <span>{new Intl.DateTimeFormat('en-IN', { month: 'short', timeZone: 'Asia/Kolkata' }).format(new Date(props.start))}</span>
          <strong>{Number(date.slice(8))}</strong>
        </div>
        <div>
          <div className="db-pick-day">{longDate(date)}</div>
          <div className="db-pick-time">{slotTime(props.start)} – {slotTime(end)} IST · {props.minutes} min on Google Meet</div>
        </div>
      </div>

      <div className="db-fields">
        <label className="db-field">
          <span>Your name</span>
          <input className="input" required autoComplete="name" maxLength={120} value={name} onChange={(e) => setName(e.target.value)} placeholder="Adv. Priya Sharma" />
        </label>
        <label className="db-field">
          <span>Email</span>
          <input className="input" required type="email" autoComplete="email" maxLength={254} value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" />
          <small>The Meet invite goes here.</small>
        </label>
        <label className="db-field">
          <span>WhatsApp number</span>
          <div className="db-phone">
            <span aria-hidden="true">+91</span>
            <input
              className="input"
              required
              inputMode="numeric"
              autoComplete="tel-national"
              value={phone}
              aria-invalid={phoneError ? true : undefined}
              onChange={(e) => {
                const r = readIndianMobile(e.target.value);
                setPhone(r.digits);
                setPhoneError(r.foreign ? FOREIGN_NUMBER_MESSAGE : null);
              }}
              placeholder="98765 43210"
            />
          </div>
          {phoneError && <small className="db-err">{phoneError}</small>}
        </label>
        <label className="db-field">
          <span>Firm or chambers <em>optional</em></span>
          <input className="input" autoComplete="organization" maxLength={160} value={firm} onChange={(e) => setFirm(e.target.value)} />
        </label>
        <label className="db-field db-wide">
          <span>What would you like to see? <em>optional</em></span>
          <textarea className="input" rows={3} maxLength={1000} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="For example: bail applications, or tracking my cases in the district court" />
        </label>
      </div>
      {error && <p className="db-notice" role="alert">{error}</p>}
      <button type="submit" className="btn btn-primary db-confirm" disabled={book.isPending}>
        {book.isPending ? <><span className="db-spin" aria-hidden="true" />Booking…</> : 'Confirm booking'}
      </button>
      <p className="db-fine">By booking you agree we may contact you about DifAi on email and WhatsApp.</p>
    </form>
  );
}

function DoneStep({ booked }: { booked: DemoBooked }): JSX.Element {
  const date = todayIst(new Date(booked.start));
  const [copied, setCopied] = useState(false);
  return (
    <div className="db-done db-in" key="done">
      <svg className="db-check" viewBox="0 0 64 64" aria-hidden="true">
        <circle cx="32" cy="32" r="29" />
        <path d="M20 33.5l8 8 16-18" />
      </svg>
      <h2>You&apos;re booked.</h2>
      <p className="db-done-when">{longDate(date)} · {slotTime(booked.start)} – {slotTime(booked.end)} IST</p>
      <p className="db-done-sub">We&apos;ve emailed you a calendar invite with the Google Meet link. See you there.</p>
      {booked.meetUrl && (
        <div className="db-meet">
          <VideoIcon />
          <a href={booked.meetUrl} target="_blank" rel="noopener noreferrer">{booked.meetUrl.replace(/^https:\/\//, '')}</a>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => { void navigator.clipboard?.writeText(booked.meetUrl!).then(() => setCopied(true)); }}
          >
            {copied ? 'Copied' : 'Copy'}
          </button>
        </div>
      )}
      <a className="btn btn-primary" href="/signup?intent=trial">Or start using DifAi now</a>
    </div>
  );
}

const Chevron = ({ dir }: { dir: 'left' | 'right' }) => (
  <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d={dir === 'left' ? 'M10 3.5L5.5 8 10 12.5' : 'M6 3.5L10.5 8 6 12.5'} />
  </svg>
);
const ClockIcon = () => (
  <svg width="15" height="15" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.5"><circle cx="8" cy="8" r="6.25" /><path d="M8 4.5V8l2.5 1.5" strokeLinecap="round" /></svg>
);
const VideoIcon = () => (
  <svg width="15" height="15" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round"><rect x="1.75" y="4" width="8.5" height="8" rx="1.75" /><path d="M10.25 7l4-2.25v6.5l-4-2.25" /></svg>
);
const GlobeIcon = () => (
  <svg width="15" height="15" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.5"><circle cx="8" cy="8" r="6.25" /><path d="M1.75 8h12.5M8 1.75c1.8 2 2.6 4 2.6 6.25S9.8 12.25 8 14.25C6.2 12.25 5.4 10.25 5.4 8S6.2 3.75 8 1.75z" /></svg>
);
