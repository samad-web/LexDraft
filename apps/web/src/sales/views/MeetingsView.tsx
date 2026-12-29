import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import type { SalesMe, SalesMeeting } from '@lexdraft/types';
import { Loading, LoadError } from '../components/bits';
import { OutcomeSheet } from '../components/OutcomeSheet';
import { dayKey, fmtDay, fmtTime, isManager, modeLabel, weekRange } from '../format';
import { useMeetings, useSalesViewer } from '../queries';
import { MeetingActions } from '../visits/MeetingActions';

/** Meetings grouped by day (India time), each day in time order. */
export function byDay(meetings: SalesMeeting[]): Array<{ day: string; label: string; meetings: SalesMeeting[] }> {
  const map = new Map<string, SalesMeeting[]>();
  for (const m of [...meetings].sort((a, b) => a.startsAt.localeCompare(b.startsAt))) {
    const k = dayKey(m.startsAt);
    map.set(k, [...(map.get(k) ?? []), m]);
  }
  return [...map.entries()].map(([day, ms]) => ({ day, label: fmtDay(ms[0]!.startsAt), meetings: ms }));
}

const STATUS: Record<SalesMeeting['status'], string> = { SCHEDULED: 'Booked', HELD: 'Held', NO_SHOW: 'No-show', RESCHEDULED: 'Moved', CANCELLED: 'Cancelled' };

export function MeetingList({ meetings, me, onOutcome }: { meetings: SalesMeeting[]; me: SalesMe | undefined; onOutcome: (m: SalesMeeting) => void }) {
  const days = byDay(meetings);
  if (!days.length) return <div className="sl-card sl-empty">No meetings this week.</div>;
  return (
    <>
      {days.map((d) => (
        <section key={d.day} aria-label={d.label}>
          <h3 className="sl-section-title">{d.day === dayKey(new Date()) ? `Today · ${d.label}` : d.label}</h3>
          <ul className="sl-list">
            {d.meetings.map((m) => (
              <li key={m.id} className="sl-card sl-row">
                <div className="sl-row-top">
                  <div className="sl-row-when">{fmtTime(m.startsAt)}</div>
                  <div className="sl-row-main">
                    <div className="sl-row-title"><Link to={`/sales/leads/${m.leadId}`} className="sl-tap-link">{m.leadName}</Link></div>
                    <div className="sl-meta">
                      <span>{modeLabel(me, m.mode)}</span><span>{m.durationMin} min</span>
                      <span className="sl-pill">{STATUS[m.status]}</span>
                      {m.outcomeMissing && <span className="sl-pill sl-pill-ink">Form missing</span>}
                      {m.leadCity && <span>{m.leadCity}</span>}
                      {isManager(me?.role) && <span>{m.assignedToName ?? 'Unassigned'}</span>}
                    </div>
                    {m.address && <div className="sl-row-sub">{m.address}</div>}
                    {(m.mapUrl || (m.joinUrl && m.status === 'SCHEDULED')) && (
                      <div className="sl-row-links">
                        {m.mapUrl && <a className="btn" href={m.mapUrl} target="_blank" rel="noreferrer">Map</a>}
                        {m.joinUrl && m.status === 'SCHEDULED' && <a className="btn" href={m.joinUrl} target="_blank" rel="noreferrer">Join the call</a>}
                      </div>
                    )}
                  </div>
                </div>
                {m.outcomeMissing && <div className="sl-row-actions"><button type="button" className="btn btn-primary" onClick={() => onOutcome(m)}>Fill the meeting form</button></div>}
                <MeetingActions meeting={m} me={me} />
              </li>
            ))}
          </ul>
        </section>
      ))}
    </>
  );
}

export function MeetingsView() {
  const me = useSalesViewer();
  const [offset, setOffset] = useState(0);
  const [outcome, setOutcome] = useState<SalesMeeting | null>(null);
  const range = useMemo(() => weekRange(new Date(), offset), [offset]);
  const from = range.from.toISOString();
  const to = range.to.toISOString();
  const q = useMeetings(from, to);
  const last = new Date(range.to.getTime() - 86_400_000);
  return (
    <>
      <div className="sl-page-head">
        <h2>{offset === 0 ? 'This week' : offset === 1 ? 'Next week' : offset === -1 ? 'Last week' : `${fmtDay(from)} – ${fmtDay(last.toISOString())}`}</h2>
        <button type="button" className="btn btn-sm" onClick={() => setOffset((o) => o - 1)} aria-label="Previous week">Earlier</button>
        {offset !== 0 && <button type="button" className="btn btn-sm" onClick={() => setOffset(0)}>This week</button>}
        <button type="button" className="btn btn-sm" onClick={() => setOffset((o) => o + 1)} aria-label="Next week">Later</button>
      </div>
      {q.isPending ? <Loading /> : q.isError ? <LoadError error={q.error} retry={() => void q.refetch()} /> : (
        <MeetingList meetings={q.data} me={me} onOutcome={setOutcome} />
      )}
      {outcome && <OutcomeSheet meeting={outcome} me={me} onClose={() => setOutcome(null)} />}
    </>
  );
}
