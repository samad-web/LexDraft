import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import { api } from '@/lib/api';
import { useUIStore } from '@/store/ui';

// =============================================================================
// DifAi's own demo booking form (owner 2026-12-27): set the demo hours and
// length, and optionally connect Google Calendar. Free times = these hours
// minus calls already booked (minus busy times on that calendar when
// connected, which also adds each call to it with a Meet link).
// =============================================================================

const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const;
type Day = (typeof DAYS)[number];
const DAY_LABEL: Record<Day, string> = { mon: 'Monday', tue: 'Tuesday', wed: 'Wednesday', thu: 'Thursday', fri: 'Friday', sat: 'Saturday', sun: 'Sunday' };
type Hours = Record<Day, Array<[string, string]>>;

interface CalendarStatus {
  configured: boolean;
  connected: boolean;
  email: string | null;
  connectedAt: string | null;
  hours: Hours;
  minutes: number;
}
const KEY = ['admin', 'demo-calendar'];

export function DemoCalendarPanel({ bare = false }: { bare?: boolean } = {}) {
  const qc = useQueryClient();
  const showToast = useUIStore((s) => s.showToast);
  const [params, setParams] = useSearchParams();
  const { data, isLoading, isError } = useQuery({ queryKey: KEY, queryFn: () => api.get<CalendarStatus>('/admin/demo-calendar') });
  const [hours, setHours] = useState<Hours | null>(null);
  const [minutes, setMinutes] = useState(45);

  useEffect(() => { if (data) { setHours(data.hours); setMinutes(data.minutes); } }, [data]);

  // Back from Google's consent screen.
  useEffect(() => {
    const r = params.get('calendar');
    if (!r) return;
    if (r === 'connected') showToast({ type: 'sage', text: 'Google Calendar connected. New demo calls go on it with a Meet link.' });
    else showToast({ type: 'vermillion', text: `Couldn’t connect: ${params.get('reason') || 'please try again.'}` });
    params.delete('calendar'); params.delete('reason');
    setParams(params, { replace: true });
  }, [params, setParams, showToast]);

  const connect = useMutation({
    mutationFn: () => api.post<{ url: string }>('/admin/demo-calendar/connect'),
    onSuccess: ({ url }) => { window.location.href = url; },
    onError: (e) => showToast({ type: 'vermillion', text: (e as Error).message }),
  });
  const disconnect = useMutation({
    mutationFn: () => api.delete('/admin/demo-calendar'),
    onSuccess: () => { void qc.invalidateQueries({ queryKey: KEY }); showToast({ type: 'cobalt', text: 'Disconnected. Bookings still come in here and by email.' }); },
  });
  const save = useMutation({
    mutationFn: () => api.put<CalendarStatus>('/admin/demo-calendar/settings', { hours, minutes }),
    onSuccess: (d) => { qc.setQueryData(KEY, d); showToast({ type: 'sage', text: 'Demo hours saved.' }); },
    onError: (e) => showToast({ type: 'vermillion', text: (e as Error).message }),
  });

  if (isLoading) return null;
  if (isError || !data || !hours) return <p className="body-sm" role="alert">Couldn’t load the demo calendar settings.</p>;

  const dirty = JSON.stringify(hours) !== JSON.stringify(data.hours) || minutes !== data.minutes;
  const setDay = (d: Day, list: Array<[string, string]>) => setHours({ ...hours, [d]: list });

  return (
    <section className={bare ? undefined : 'card'} style={{ padding: bare ? '4px 20px 20px' : 20, display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap', alignItems: 'flex-start' }}>
        <div style={{ maxWidth: 620 }}>
          <h2 style={{ fontSize: 16, fontWeight: 600, margin: 0 }}>Demo booking page</h2>
          <p className="muted" style={{ fontSize: 13, marginTop: 6, lineHeight: 1.55 }}>
            Visitors verify their WhatsApp number and pick a free time on difai.in. Each booking appears in the list below,
            and both you and the visitor get an email with a calendar file.{' '}
            {data.connected
              ? <>Google Calendar <strong>{data.email ?? ''}</strong> is connected: busy times there are hidden, and each call goes on it with a Meet link (Google emails the invite).</>
              : data.configured
                ? <>Optional: connect Google Calendar to hide your busy times and add each call to it with a Meet link.</>
                : <>Optional: connecting Google Calendar (hides busy times, adds Meet links) needs the Google key on the server first.</>}
          </p>
        </div>
        {data.connected ? (
          <button type="button" className="btn btn-ghost" disabled={disconnect.isPending} onClick={() => disconnect.mutate()}>Disconnect</button>
        ) : (
          <button type="button" className="btn btn-primary" disabled={!data.configured || connect.isPending} onClick={() => connect.mutate()}>
            {connect.isPending ? 'Opening Google…' : 'Connect Google Calendar'}
          </button>
        )}
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 13 }}>
          <span style={{ fontWeight: 600, width: 110 }}>Demo length</span>
          <select className="input" value={minutes} onChange={(e) => setMinutes(Number(e.target.value))} style={{ width: 120 }} aria-label="Demo length">
            {[15, 20, 30, 45, 60, 90].map((m) => <option key={m} value={m}>{m} min</option>)}
          </select>
          <span className="muted">Times in India (IST). Bookings need 3 hours’ notice, up to 30 days ahead.</span>
        </div>
        {DAYS.map((d) => (
          <div key={d} style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 13, flexWrap: 'wrap' }}>
            <span style={{ fontWeight: 600, width: 110 }}>{DAY_LABEL[d]}</span>
            {hours[d].length === 0 && <span className="muted">Closed</span>}
            {hours[d].map(([a, b], i) => (
              <span key={i} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <input type="time" className="input" value={a} step={900} aria-label={`${DAY_LABEL[d]} from`} style={{ width: 120 }}
                  onChange={(e) => setDay(d, hours[d].map((r, j) => (j === i ? [e.target.value, r[1]] : r)) as Array<[string, string]>)} />
                <span className="muted">to</span>
                <input type="time" className="input" value={b} step={900} aria-label={`${DAY_LABEL[d]} until`} style={{ width: 120 }}
                  onChange={(e) => setDay(d, hours[d].map((r, j) => (j === i ? [r[0], e.target.value] : r)) as Array<[string, string]>)} />
                <button type="button" className="btn btn-ghost" aria-label="Remove these hours" onClick={() => setDay(d, hours[d].filter((_, j) => j !== i))}>×</button>
              </span>
            ))}
            {hours[d].length < 6 && (
              <button type="button" className="btn btn-ghost" onClick={() => setDay(d, [...hours[d], hours[d].length ? ['14:00', '19:00'] : ['10:00', '13:00']])}>+ Add hours</button>
            )}
          </div>
        ))}
        <div>
          <button type="button" className="btn btn-primary" disabled={!dirty || save.isPending} onClick={() => save.mutate()}>
            {save.isPending ? 'Saving…' : 'Save hours'}
          </button>
        </div>
      </div>
    </section>
  );
}
