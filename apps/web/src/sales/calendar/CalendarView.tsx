import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import type { SalesCalendar, SalesMe, SalesMeeting } from '@lexdraft/types';
import { Modal } from '@/components/Modal';
import { Loading, LoadError } from '../components/bits';
import { OutcomeSheet } from '../components/OutcomeSheet';
import { dayKey, fmtTime, isManager, modeLabel } from '../format';
import { useSalesViewer } from '../queries';
import { MeetingList } from '../views/MeetingsView';
import { MeetingActions } from '../visits/MeetingActions';
import { useCalendar } from './api';
import {
  addDays, blockLines, colourOf, dayLabel, gridHours, gridName, meetingsOn, mondayOf, offBanner, offOn, onCalendar, placeWeek, todayYmd, weekLabel, weekStrip,
  type Placed,
} from './week';

// Team calendar (sales-team.md Phase 2) at /sales/calendar.
// Phone: a week strip, then that day's meetings (the Meetings list rows).
// From 900 px: a week grid, one colour per person, with a legend.
// Reps see their own; managers see everyone, or one person.

export function CalendarView() {
  const me = useSalesViewer();
  const [day, setDay] = useState(() => todayYmd());
  const [who, setWho] = useState('all');
  const [outcome, setOutcome] = useState<SalesMeeting | null>(null);
  const monday = mondayOf(day);
  const q = useCalendar(monday, addDays(monday, 6), who);
  const manager = isManager(me?.role);
  return (
    <>
      <div className="sl-page-head">
        <h2>Calendar</h2>
        <button type="button" className="btn" onClick={() => setDay(addDays(day, -7))} aria-label="Previous week">‹ Week</button>
        {day !== todayYmd() && <button type="button" className="btn" onClick={() => setDay(todayYmd())}>Today</button>}
        <button type="button" className="btn" onClick={() => setDay(addDays(day, 7))} aria-label="Next week">Week ›</button>
      </div>
      {manager && me && (
        <div className="sl-filters">
          <div className="sl-field">
            <label htmlFor="cal-who">Show</label>
            <select id="cal-who" className="input" value={who} onChange={(e) => setWho(e.target.value)}>
              <option value="all">Everyone</option>
              {(q.data?.people ?? me.team).map((p) => <option key={p.id} value={p.id}>{p.id === me.id ? `${p.name} (me)` : p.name}</option>)}
            </select>
          </div>
        </div>
      )}
      {q.isPending ? <Loading /> : q.isError ? <LoadError error={q.error} retry={() => void q.refetch()} /> : (
        <CalendarBody cal={q.data} me={me} day={day} onDay={setDay} who={who} onOutcome={setOutcome} />
      )}
      {outcome && <OutcomeSheet meeting={outcome} me={me} onClose={() => setOutcome(null)} />}
    </>
  );
}

/** Both layouts; CSS shows the strip + agenda on phones and the grid from 900 px. */
export function CalendarBody({ cal, me, day, onDay, who, onOutcome, now = new Date() }: {
  cal: SalesCalendar; me: SalesMe | undefined; day: string; onDay: (d: string) => void; who: string;
  onOutcome: (m: SalesMeeting) => void; now?: Date;
}) {
  const meetings = useMemo(() => cal.meetings.filter(onCalendar), [cal.meetings]);
  const showLegend = isManager(me?.role) && who === 'all';
  // The grid's detail sheet follows the latest data (a refresh after an action updates it).
  // A "+N more" list (many) and one meeting's details (one); closing details opened from the list goes back to it.
  const [many, setMany] = useState<string[]>([]);
  const [one, setOne] = useState<string | null>(null);
  const find = (id: string) => cal.meetings.find((m) => m.id === id);
  const listed = many.map(find).filter((m): m is SalesMeeting => !!m);
  const opened = one ? find(one) : undefined;
  const closeAll = () => { setOne(null); setMany([]); };
  return (
    <>
      <div className="sl-cal-phone">
        <WeekStrip day={day} meetings={meetings} onDay={onDay} now={now} />
        <DayAgenda cal={cal} meetings={meetings} me={me} day={day} onOutcome={onOutcome} now={now} />
      </div>
      <div className="sl-cal-wide">
        <div className="sl-cal-week-title">{weekLabel(mondayOf(day))}</div>
        {showLegend && <Legend people={cal.people} />}
        <WeekGrid cal={cal} meetings={meetings} me={me} monday={mondayOf(day)} who={who} now={now}
          onOpen={(m) => { setMany([]); setOne(m.id); }} onOpenMany={(ms) => { setOne(null); setMany(ms.map((m) => m.id)); }} />
      </div>
      {opened && (
        <MeetingDetailSheet meeting={opened} me={me} onClose={() => (listed.length > 1 ? setOne(null) : closeAll())}
          onOutcome={(m) => { closeAll(); onOutcome(m); }} />
      )}
      {!opened && listed.length > 1 && (
        <MeetingPickSheet meetings={listed} me={me} people={cal.people} onPick={(m) => setOne(m.id)} onClose={closeAll} />
      )}
    </>
  );
}

export function WeekStrip({ day, meetings, onDay, now = new Date() }: { day: string; meetings: SalesMeeting[]; onDay: (d: string) => void; now?: Date }) {
  const days = weekStrip(day, meetings, now);
  return (
    <div className="sl-cal-strip" role="group" aria-label={`Week of ${weekLabel(mondayOf(day))}`}>
      {days.map((d) => (
        <button key={d.ymd} type="button" className="sl-cal-strip-day" aria-pressed={d.selected} data-today={d.today || undefined}
          aria-label={`${dayLabel(d.ymd)}${d.today ? ', today' : ''}${d.meetings ? `, ${d.meetings} meeting${d.meetings === 1 ? '' : 's'}` : ''}`}
          onClick={() => onDay(d.ymd)}>
          <span className="sl-cal-dow">{d.dow}</span>
          <span className="sl-cal-date">{d.date}</span>
          <span className="sl-cal-dot" data-on={d.meetings > 0 || undefined} aria-hidden="true" />
        </button>
      ))}
    </div>
  );
}

function DayAgenda({ cal, meetings, me, day, onOutcome, now }: {
  cal: SalesCalendar; meetings: SalesMeeting[]; me: SalesMe | undefined; day: string; onOutcome: (m: SalesMeeting) => void; now: Date;
}) {
  const list = meetingsOn(meetings, day);
  const off = offOn(cal.timeOff, day);
  return (
    <section aria-label={dayLabel(day)}>
      {off.map((t) => (
        <div key={t.id} className="sl-banner sl-cal-off-banner" role="status">
          <span><strong>{offBanner(t, day, me?.id, now)}</strong>{t.note ? ` · ${t.note}` : ''}</span>
        </div>
      ))}
      {list.length ? <MeetingList meetings={list} me={me} onOutcome={onOutcome} /> : (
        <>
          <h3 className="sl-section-title">{day === todayYmd(now) ? `Today · ${dayLabel(day)}` : dayLabel(day)}</h3>
          <div className="sl-card sl-empty">No meetings on this day.</div>
        </>
      )}
    </section>
  );
}

export function Legend({ people }: { people: SalesCalendar['people'] }) {
  return (
    <ul className="sl-cal-legend" aria-label="Colours">
      {people.map((p) => (
        <li key={p.id}><span className="sl-cal-swatch" data-c={colourOf(people, p.id)} aria-hidden="true" />{p.name}</li>
      ))}
      <li><span className="sl-cal-swatch" data-c="none" aria-hidden="true" />Nobody yet</li>
    </ul>
  );
}

/** Everything about a meeting in one line, for the block's label and tooltip. */
export function meetingSummary(m: SalesMeeting, me: SalesMe | undefined): string {
  return [
    `${dayLabel(dayKey(m.startsAt))}, ${fmtTime(m.startsAt)}, ${m.durationMin} min`,
    m.leadName, modeLabel(me, m.mode),
    isManager(me?.role) ? m.assignedToName ?? 'Nobody yet' : null,
    m.outcomeMissing ? 'Form missing' : null,
  ].filter(Boolean).join(' · ');
}

const STATUS: Record<SalesMeeting['status'], string> = { SCHEDULED: 'Booked', HELD: 'Held', NO_SHOW: 'No-show', RESCHEDULED: 'Moved', CANCELLED: 'Cancelled' };

/** Tapping a block in the week grid: the full details, the meeting buttons, and the deal. */
export function MeetingDetailSheet({ meeting: m, me, onClose, onOutcome }: {
  meeting: SalesMeeting; me: SalesMe | undefined; onClose: () => void; onOutcome: (m: SalesMeeting) => void;
}) {
  return (
    <Modal open onClose={onClose} eyebrow={`${dayLabel(dayKey(m.startsAt))}, ${fmtTime(m.startsAt)}`} title={m.leadName} width={480}>
      <div className="sl-stack">
        <dl className="sl-cal-details">
          <dt>When</dt><dd>{dayLabel(dayKey(m.startsAt))}, {fmtTime(m.startsAt)} · {m.durationMin} min</dd>
          <dt>How</dt><dd>{modeLabel(me, m.mode)}</dd>
          <dt>Status</dt><dd>{STATUS[m.status]}{m.outcomeMissing ? ' · Form missing' : ''}</dd>
          {isManager(me?.role) && <><dt>Who goes</dt><dd>{m.assignedToName ?? 'Nobody yet'}</dd></>}
          {m.leadCity && <><dt>City</dt><dd>{m.leadCity}</dd></>}
          {m.address && <><dt>Address</dt><dd>{m.address}</dd></>}
          {m.note && <><dt>Note</dt><dd>{m.note}</dd></>}
        </dl>
        {(m.mapUrl || (m.joinUrl && m.status === 'SCHEDULED')) && (
          <div className="sl-row-links">
            {m.mapUrl && <a className="btn" href={m.mapUrl} target="_blank" rel="noreferrer">Map</a>}
            {m.joinUrl && m.status === 'SCHEDULED' && <a className="btn" href={m.joinUrl} target="_blank" rel="noreferrer">Join the call</a>}
          </div>
        )}
        {m.outcomeMissing && <button type="button" className="btn btn-primary" onClick={() => onOutcome(m)}>Fill the meeting form</button>}
        <MeetingActions meeting={m} me={me} />
        <div className="sl-composer-row">
          <button type="button" className="btn" onClick={onClose}>Close</button>
          <Link className="btn" to={`/sales/leads/${m.leadId}`} onClick={onClose}>Open deal</Link>
        </div>
      </div>
    </Modal>
  );
}

/** "+N more" in the week grid: those meetings, one row each; tapping one opens its details. */
export function MeetingPickSheet({ meetings, me, people, onPick, onClose }: {
  meetings: SalesMeeting[]; me: SalesMe | undefined; people: SalesCalendar['people']; onPick: (m: SalesMeeting) => void; onClose: () => void;
}) {
  const first = meetings[0]!;
  const sameStart = meetings.every((m) => m.startsAt === first.startsAt);
  const title = `${meetings.length} meetings ${sameStart ? 'at' : 'from'} ${fmtTime(first.startsAt)}`;
  return (
    <Modal open onClose={onClose} eyebrow={dayLabel(dayKey(first.startsAt))} title={title} width={480}>
      <div className="sl-stack">
        <ul className="sl-list sl-cal-pick">
          {meetings.map((m) => (
            <li key={m.id}>
              <button type="button" className="sl-cal-pick-row" data-c={colourOf(people, m.assignedToId)} onClick={() => onPick(m)}
                aria-label={meetingSummary(m, me)}>
                <span className="sl-cal-pick-time">{fmtTime(m.startsAt)} · {m.durationMin} min</span>
                <span className="sl-row-title">{m.leadName}</span>
                <span className="sl-row-sub">{modeLabel(me, m.mode)}{isManager(me?.role) ? ` · ${m.assignedToName ?? 'Nobody yet'}` : ''}</span>
              </button>
            </li>
          ))}
        </ul>
        <div className="sl-composer-row">
          <button type="button" className="btn" onClick={onClose}>Close</button>
        </div>
      </div>
    </Modal>
  );
}

const moreLabel = (p: Placed) => {
  const ms = p.more ?? [];
  return `${ms.length} more meetings from ${fmtTime(ms[0]!.startsAt)}: ${ms.map((m) => m.leadName).join(', ')}`;
};

export function WeekGrid({ cal, meetings, me, monday, who, now = new Date(), onOpen, onOpenMany }: {
  cal: SalesCalendar; meetings: SalesMeeting[]; me: SalesMe | undefined; monday: string; who: string; now?: Date;
  onOpen?: (m: SalesMeeting) => void; onOpenMany?: (ms: SalesMeeting[]) => void;
}) {
  const range = gridHours(meetings);
  const placed = placeWeek(meetings, monday, range);
  const hours = Array.from({ length: (range.end - range.start) / 60 }, (_, i) => range.start / 60 + i);
  const today = todayYmd(now);
  // One person shown (a rep, or a filter): their day off hatches the whole column.
  const single = !isManager(me?.role) || who !== 'all';
  return (
    <div className="sl-cal-grid" style={{ ['--sl-cal-rows' as string]: hours.length }}>
      <div className="sl-cal-corner" aria-hidden="true" />
      {Array.from({ length: 7 }, (_, col) => {
        const ymd = addDays(monday, col);
        const off = offOn(cal.timeOff, ymd);
        return (
          <div key={ymd} className="sl-cal-colhead" data-today={ymd === today || undefined} style={{ gridColumn: col + 2 }}>
            <div>{dayLabel(ymd)}</div>
            {off.map((t) => (
              <span key={t.id} className="sl-cal-off-chip" data-c={colourOf(cal.people, t.userId)} title={t.note ?? undefined}>
                {t.userId === me?.id ? 'You are off' : `${t.userName} off`}
              </span>
            ))}
          </div>
        );
      })}
      <div className="sl-cal-times" aria-hidden="true">
        {hours.map((h) => <div key={h} className="sl-cal-time">{h % 12 || 12} {h < 12 ? 'am' : 'pm'}</div>)}
      </div>
      {Array.from({ length: 7 }, (_, col) => {
        const ymd = addDays(monday, col);
        const off = single && offOn(cal.timeOff, ymd).length > 0;
        return (
          <div key={ymd} className="sl-cal-col" data-off={off || undefined} data-today={ymd === today || undefined} style={{ gridColumn: col + 2 }}
            aria-label={`${dayLabel(ymd)}${off ? ', day off' : ''}`} role="group">
            {placed.filter((p) => p.col === col).map((p) => {
              const box = { top: `${p.top}%`, height: `${p.height}%`, left: `${(p.lane / p.lanes) * 100}%`, width: `${100 / p.lanes}%` };
              if (p.more) {
                return (
                  <button key={`more-${p.meeting.id}`} type="button" className="sl-cal-more" style={box} onClick={() => onOpenMany?.(p.more!)}
                    title={moreLabel(p)} aria-label={moreLabel(p)}>
                    +{p.more.length}<span className="sl-cal-more-word"> more</span>
                  </button>
                );
              }
              // Narrow lanes: the name alone on up to two lines (it tells blocks apart; the place in
              // the grid gives the time), and the time under it when the block is tall enough.
              const narrow = p.lanes > 1;
              const time = <span className="sl-cal-block-time">{fmtTime(p.meeting.startsAt)}</span>;
              const name = <span className="sl-cal-block-name">{narrow ? gridName(p.meeting.leadName) : p.meeting.leadName}</span>;
              return (
                <button key={p.meeting.id} type="button" className="sl-cal-block" onClick={() => onOpen?.(p.meeting)}
                  data-c={colourOf(cal.people, p.meeting.assignedToId)} data-status={p.meeting.status}
                  data-short={blockLines(p) === 2 || undefined} data-narrow={narrow || undefined} style={box}
                  title={meetingSummary(p.meeting, me)} aria-label={meetingSummary(p.meeting, me)}>
                  {narrow ? <>{name}{p.meeting.durationMin >= 70 && time}</> : <>{time}{name}</>}
                  {blockLines(p) === 3 && (
                    <span className="sl-cal-block-meta">
                      {modeLabel(me, p.meeting.mode)}{isManager(me?.role) ? ` · ${p.meeting.assignedToName ?? 'Nobody yet'}` : ''}
                      {p.meeting.outcomeMissing ? ' · Form missing' : ''}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        );
      })}
    </div>
  );
}
