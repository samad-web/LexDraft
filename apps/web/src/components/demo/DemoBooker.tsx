import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { readCameFrom } from '@/lib/came-from';
import { trackEvent } from '@/lib/track';
import {
  dayCard, longDate, MIN_PURPOSE_WORDS, slotTime, todayIst, wordCount,
  type DemoBooked, type DemoSlots, type DemoVerified, type DemoVerifyStart,
} from '@/lib/demo-booking';
import { FOREIGN_NUMBER_MESSAGE, isIndianMobile, readIndianMobile, toE164India } from '@/lib/indian-phone';
import './demo-booker.css';

// =============================================================================
// DifAi's own demo booking form (owner 2026-12-27: "should show according to
// our application UI", then NUSI's form as "how it should be"). One card:
// details, WhatsApp number proved with a code, purpose, and a day strip with
// times. Free times come from the demo hours (and the owner's Google Calendar
// when connected) via api demo-booking.service.
// =============================================================================

type Size = 'solo' | 'small' | 'large';
const SIZES: Array<[Size, string]> = [['solo', 'Just me'], ['small', '2–5 people'], ['large', '6 or more']];
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const errCode = (err: unknown) => (err as { response?: { data?: { code?: string } } }).response?.data?.code;

export function DemoBooker(props: { minutes: number; meet: boolean; onUnavailable: () => void }): JSX.Element {
  const slots = useQuery({
    queryKey: ['demo', 'slots'],
    queryFn: () => api.get<DemoSlots>('/demo/slots'),
    refetchInterval: 120_000,
    retry: 1,
  });
  const { onUnavailable } = props;
  // Analytics funnel (admin-analytics.md).
  useEffect(() => { trackEvent('demo_opened'); }, []);
  useEffect(() => { if (slots.isError) onUnavailable(); }, [slots.isError, onUnavailable]);

  const days = useMemo(() => slots.data?.days ?? [], [slots.data]);
  const minutes = slots.data?.minutes ?? props.minutes;

  const [name, setName] = useState('');
  const [city, setCity] = useState('');
  const [phone, setPhone] = useState('');
  const [phoneError, setPhoneError] = useState<string | null>(null);
  const [email, setEmail] = useState('');
  const [size, setSize] = useState<Size>('solo');
  const [advocate, setAdvocate] = useState(false);
  const [purpose, setPurpose] = useState('');
  const [date, setDate] = useState<string | null>(null);
  const [start, setStart] = useState<string | null>(null);
  const [verified, setVerified] = useState<DemoVerified | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [booked, setBooked] = useState<DemoBooked | null>(null);

  // Open on the first day that has a free time.
  useEffect(() => { if (!date && days.length) setDate(days[0]!.date); }, [days, date]);
  // A day that filled up meanwhile: move on to the next free one.
  useEffect(() => {
    if (date && days.length && !days.some((d) => d.date === date)) { setDate(days[0]!.date); setStart(null); }
  }, [days, date]);

  const daySlots = days.find((d) => d.date === date)?.slots ?? [];
  const words = wordCount(purpose);
  const emailOk = EMAIL_RE.test(email.trim());
  const missing = !verified ? 'Verify your number to book'
    : !name.trim() ? 'Enter your name'
      : !emailOk ? 'Enter your email'
        : words < MIN_PURPOSE_WORDS ? `Tell us the purpose in ${MIN_PURPOSE_WORDS} words or more`
          : !start ? 'Pick a time' : null;

  const book = useMutation({
    mutationFn: () => api.post<DemoBooked>('/demo/book', {
      start, verifyToken: verified!.verifyToken,
      name: name.trim(), email: email.trim(), city: city.trim() || undefined,
      practiceSize: size, isAdvocate: advocate, purpose: purpose.trim(),
      // Where the booker came from (came-from.md, admin-analytics.md).
      cameFrom: readCameFrom(),
    }),
  });

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (missing || book.isPending) return;
    setNotice(null);
    try {
      setBooked(await book.mutateAsync());
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      const code = errCode(err);
      if (code === 'slot_gone') { setStart(null); void slots.refetch(); }
      if (code === 'demo_verify_expired') setVerified(null);
      setNotice((err as Error).message || 'Could not book that. Please try again.');
    }
  };

  if (booked) return <Done booked={booked} phone={verified?.phone ?? ''} />;

  return (
    <form className="db-card db-rise" onSubmit={onSubmit} noValidate>
      <div className="db-row">
        <label className="db-field">
          <span className="db-label">Your name <i>*</i></span>
          <input className="db-input" autoComplete="name" maxLength={120} value={name} onChange={(e) => setName(e.target.value)} placeholder="Adv. Priya Sharma" />
        </label>
        <label className="db-field">
          <span className="db-label">City</span>
          <input className="db-input" autoComplete="address-level2" maxLength={80} value={city} onChange={(e) => setCity(e.target.value)} placeholder="Chennai" />
        </label>
      </div>

      <PhoneVerify
        phone={phone}
        phoneError={phoneError}
        email={emailOk ? email.trim() : undefined}
        verified={verified}
        onPhone={(raw) => {
          const r = readIndianMobile(raw);
          setPhone(r.digits);
          setPhoneError(r.foreign ? FOREIGN_NUMBER_MESSAGE : null);
        }}
        onVerified={setVerified}
        onChange={() => setVerified(null)}
      />

      <label className="db-field">
        <span className="db-label">Email <i>*</i></span>
        <input className="db-input" type="email" autoComplete="email" maxLength={254} value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@chambers.in" />
      </label>

      <div className="db-field">
        <span className="db-label" id="db-size">How many people in your practice?</span>
        <div className="db-pills" role="radiogroup" aria-labelledby="db-size">
          {SIZES.map(([k, label]) => (
            <button key={k} type="button" role="radio" aria-checked={size === k} className="db-pill" onClick={() => setSize(k)}>
              {size === k && <Tick />}{label}
            </button>
          ))}
        </div>
      </div>

      <label className="db-check-row">
        <input type="checkbox" checked={advocate} onChange={(e) => setAdvocate(e.target.checked)} />
        <span>I am an advocate enrolled with a Bar Council</span>
      </label>

      <label className="db-field">
        <span className="db-label">What is the purpose of the call? <i>*</i></span>
        <textarea
          className="db-input"
          rows={3}
          maxLength={1000}
          value={purpose}
          onChange={(e) => setPurpose(e.target.value)}
          placeholder="E.g. I want to draft bail applications faster and see how DifAi tracks my 40 cases in the district court."
        />
        <small className={words >= MIN_PURPOSE_WORDS ? 'db-ok' : undefined}>{words} / {MIN_PURPOSE_WORDS} words minimum</small>
      </label>

      <div className="db-field">
        <span className="db-label" id="db-when">When should we call you? <i>*</i></span>
        {slots.isLoading ? (
          <div className="db-days"><span className="db-shimmer" /></div>
        ) : days.length === 0 ? (
          <p className="db-note">No free times in the next 30 days. Please check back soon.</p>
        ) : (
          <>
            <div className="db-days" role="radiogroup" aria-labelledby="db-when">
              {days.map((d) => {
                const c = dayCard(d.date);
                return (
                  <button
                    key={d.date}
                    type="button"
                    role="radio"
                    aria-checked={d.date === date}
                    aria-label={longDate(d.date)}
                    className="db-daycard"
                    onClick={() => { setDate(d.date); setStart(null); }}
                  >
                    <span>{d.date === todayIst() ? 'TODAY' : c.day}</span>
                    <strong>{c.date}</strong>
                  </button>
                );
              })}
            </div>
            <div className="db-times" role="radiogroup" aria-label={date ? `Times on ${longDate(date)}` : 'Times'}>
              {daySlots.map((s, i) => (
                <button
                  key={`${date}-${s}`}
                  type="button"
                  role="radio"
                  aria-checked={s === start}
                  className="db-pill db-time"
                  style={{ animationDelay: `${i * 30}ms` }}
                  onClick={() => setStart(s)}
                >
                  {slotTime(s)}
                </button>
              ))}
            </div>
          </>
        )}
        <small className="db-tz"><CalIcon />All times are IST · {minutes}-minute {props.meet ? 'Google Meet call' : 'call'}</small>
      </div>

      {notice && <p className="db-notice" role="alert">{notice}</p>}

      <div className="db-submit">
        <button type="submit" className="db-cta" disabled={!!missing || book.isPending}>
          {book.isPending ? <><span className="db-spin" aria-hidden="true" />Booking…</> : <>Book a call with us <Arrow /></>}
        </button>
        {missing && <span className="db-hint">{missing}</span>}
      </div>
    </form>
  );
}

function PhoneVerify(props: {
  phone: string; phoneError: string | null; email?: string; verified: DemoVerified | null;
  onPhone: (raw: string) => void; onVerified: (v: DemoVerified) => void; onChange: () => void;
}): JSX.Element {
  const [challenge, setChallenge] = useState<(DemoVerifyStart & { sentAt: number }) | null>(null);
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!challenge) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [challenge]);

  const send = useMutation({
    mutationFn: () => api.post<DemoVerifyStart>('/demo/verify/start', { phone: toE164India(props.phone), email: props.email }),
    onSuccess: (r) => { setChallenge({ ...r, sentAt: Date.now() }); setCode(''); setError(null); },
    onError: (err) => setError((err as Error).message || 'Could not send the code. Try again.'),
  });
  const check = useMutation({
    mutationFn: (c: string) => api.post<DemoVerified>('/demo/verify/check', { challengeId: challenge!.challengeId, code: c }),
    onSuccess: (v) => { props.onVerified(v); setChallenge(null); setError(null); },
    onError: (err) => { setError((err as Error).message || 'That code did not work.'); setCode(''); },
  });

  const wait = challenge ? Math.max(0, Math.ceil((challenge.sentAt + challenge.resendAfterSeconds * 1000 - now) / 1000)) : 0;
  const canSend = isIndianMobile(props.phone) && !props.phoneError;

  return (
    <div className="db-field">
      <span className="db-label">Phone / WhatsApp <i>*</i></span>
      <div className="db-phone" data-verified={props.verified ? '' : undefined}>
        <span className="db-cc" aria-hidden="true">+91</span>
        <input
          className="db-input"
          inputMode="numeric"
          autoComplete="tel-national"
          aria-label="WhatsApp number"
          aria-invalid={props.phoneError ? true : undefined}
          value={props.phone}
          readOnly={!!props.verified || !!challenge}
          onChange={(e) => props.onPhone(e.target.value)}
          placeholder="98765 43210"
        />
        {props.verified ? (
          <span className="db-verified"><Tick />Verified
            <button type="button" className="db-link" onClick={() => { props.onChange(); setChallenge(null); }}>Change</button>
          </span>
        ) : challenge ? (
          <button type="button" className="db-link db-inline" onClick={() => { setChallenge(null); setError(null); }}>Change</button>
        ) : (
          <button type="button" className="db-verify" disabled={!canSend || send.isPending} onClick={() => send.mutate()}>
            {send.isPending ? 'Sending…' : 'Verify'}
          </button>
        )}
      </div>
      {props.phoneError ? <small className="db-err">{props.phoneError}</small>
        : !challenge && !props.verified && <small>We&apos;ll only use this to contact you about your DifAi demo.</small>}

      {challenge && !props.verified && (
        <div className="db-otp db-rise">
          <p>
            {challenge.whatsappSent ? 'We sent a 6-digit code on WhatsApp' : 'WhatsApp could not take this number, so we emailed a code'}
            {challenge.whatsappSent && challenge.emailedTo ? <> and another to {challenge.emailedTo}. Either works.</> : challenge.emailedTo && !challenge.whatsappSent ? <> to {challenge.emailedTo}.</> : '.'}
            {' '}WhatsApp codes can take a minute.
          </p>
          <div className="db-otp-row">
            <input
              className="db-input db-code"
              inputMode="numeric"
              autoComplete="one-time-code"
              aria-label="6-digit code"
              maxLength={6}
              value={code}
              autoFocus
              onChange={(e) => {
                const v = e.target.value.replace(/\D/g, '').slice(0, 6);
                setCode(v);
                if (v.length === 6 && !check.isPending) check.mutate(v);
              }}
              placeholder="••••••"
            />
            <button type="button" className="db-verify" disabled={code.length !== 6 || check.isPending} onClick={() => check.mutate(code)}>
              {check.isPending ? 'Checking…' : 'Confirm'}
            </button>
            <button type="button" className="db-link" disabled={wait > 0 || send.isPending} onClick={() => send.mutate()}>
              {wait > 0 ? `Resend in ${wait}s` : 'Resend code'}
            </button>
          </div>
        </div>
      )}
      {error && <small className="db-err" role="alert">{error}</small>}
    </div>
  );
}

function Done({ booked, phone }: { booked: DemoBooked; phone: string }): JSX.Element {
  const date = todayIst(new Date(booked.start));
  const [copied, setCopied] = useState(false);
  return (
    <div className="db-card db-done db-rise">
      <svg className="db-tickmark" viewBox="0 0 64 64" aria-hidden="true">
        <circle cx="32" cy="32" r="29" />
        <path d="M20 33.5l8 8 16-18" />
      </svg>
      <h2>You&apos;re booked.</h2>
      <p className="db-done-when">{longDate(date)} · {slotTime(booked.start)} – {slotTime(booked.end)} IST</p>
      {booked.meetUrl ? (
        <>
          <p className="db-done-sub">We&apos;ve emailed you a calendar invite with the Google Meet link. See you there.</p>
          <div className="db-meet">
            <a href={booked.meetUrl} target="_blank" rel="noopener noreferrer">{booked.meetUrl.replace(/^https:\/\//, '')}</a>
            <button type="button" className="db-link" onClick={() => { void navigator.clipboard?.writeText(booked.meetUrl!).then(() => setCopied(true)); }}>
              {copied ? 'Copied' : 'Copy'}
            </button>
          </div>
        </>
      ) : (
        <p className="db-done-sub">
          We&apos;ll call you on WhatsApp{phone ? ` at ${phone.replace(/^\+91(\d{5})(\d{5})$/, '+91 $1 $2')}` : ''} at this time.
          A confirmation with a calendar file is on its way to your email.
        </p>
      )}
      <a className="db-cta" href="/signup?intent=trial">Or start using DifAi now <Arrow /></a>
    </div>
  );
}

const Tick = () => (
  <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3.5 8.5l3 3 6-7" /></svg>
);
const Arrow = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M3 8h10M9 4l4 4-4 4" /></svg>
);
const CalIcon = () => (
  <svg width="13" height="13" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.5"><rect x="2" y="3" width="12" height="11" rx="2" /><path d="M2 6.5h12M5.5 1.5v3M10.5 1.5v3" strokeLinecap="round" /></svg>
);
