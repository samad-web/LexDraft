import { useState } from 'react';
import { Link } from 'react-router-dom';
import type { SalesNumbers, SalesNumbersPerson, SalesNumbersRow } from '@lexdraft/types';
import { Loading, LoadError } from '../components/bits';
import { useNumbers } from './numbers-api';
import { fmtInr, fmtMinutes, fmtPercent, fmtRange, PERIODS, periodRange, type PeriodKey } from './numbers-format';

// The pieces of the numbers pages (Phase 2): period picker, stat tiles,
// the team table / cards, and the by-source and by-type bars.

export function PeriodPicker({ value, onChange }: { value: PeriodKey; onChange: (k: PeriodKey) => void }) {
  return (
    <div className="sl-seg sl-num-period" role="group" aria-label="Period">
      {PERIODS.map((p) => (
        <button key={p.key} type="button" aria-pressed={value === p.key} onClick={() => onChange(p.key)}>{p.label}</button>
      ))}
    </div>
  );
}

export interface Tile { key: string; label: string; value: string; hint: string }

/** The tiles on a person's page, each with a one-line explanation. */
export function tilesFor(r: SalesNumbersRow): Tile[] {
  return [
    { key: 'assigned', label: 'Deals given', value: String(r.assigned), hint: 'New leads handed over in this period.' },
    { key: 'accepted', label: 'Accepted', value: String(r.accepted), hint: r.returned ? `${r.returned} given back or not accepted in time.` : 'Leads taken with Accept.' },
    { key: 'accept', label: 'Median time to accept', value: fmtMinutes(r.medianAcceptMin), hint: 'From getting a lead to pressing Accept.' },
    { key: 'first', label: 'First response', value: fmtMinutes(r.medianFirstResponseMin), hint: 'Median time to the first call, message or note.' },
    {
      key: 'held', label: 'Meetings held', value: String(r.meetingsHeld),
      hint: `${r.meetingsBooked} booked, ${r.noShows} no-show${r.noShows === 1 ? '' : 's'}${r.formsMissing ? `, ${r.formsMissing} without the form` : ''}.`,
    },
    { key: 'won', label: 'Won', value: String(r.won), hint: r.won ? `${fmtInr(r.wonValue)} in paid deals.${r.lost ? ` ${r.lost} lost.` : ''}` : r.lost ? `${r.lost} lost.` : 'Deals that paid in this period.' },
    { key: 'conversion', label: 'Conversion', value: fmtPercent(r.conversion), hint: 'Deals won out of deals given.' },
  ];
}

export function StatTiles({ row }: { row: SalesNumbersRow }) {
  return (
    <ul className="sl-num-tiles" aria-label="Numbers">
      {tilesFor(row).map((t) => (
        <li key={t.key} className="sl-num-tile" data-tile={t.key}>
          <span className="sl-num-label">{t.label}</span>
          <b className="sl-num-value">{t.value}</b>
          <span className="sl-num-hint">{t.hint}</span>
        </li>
      ))}
    </ul>
  );
}

const ROLE: Record<SalesNumbersPerson['role'], string> = { rep: 'Sales', manager: 'Manager', owner: 'Owner' };

/** Per person: cards on phones, a table from 900 px (CSS shows one of them). */
export function TeamNumbersTable({ data, linkPeople = true }: { data: SalesNumbers; linkPeople?: boolean }) {
  if (!data.people.length) return <div className="sl-card sl-empty">No one on the team yet.</div>;
  const name = (p: SalesNumbersPerson) => (linkPeople ? <Link to={`/sales/team/${p.userId}`}>{p.name}</Link> : p.name);
  const t = data.total;
  return (
    <>
      <ul className="sl-list sl-num-cards" aria-label="Numbers per person">
        {data.people.map((p) => (
          <li key={p.userId} className="sl-card">
            <div className="sl-row-title">{name(p)}</div>
            <div className="sl-meta"><span>{ROLE[p.role]}</span><span>Conversion {fmtPercent(p.conversion)}</span>{p.won > 0 && <span>{fmtInr(p.wonValue)}</span>}</div>
            <div className="sl-stats">
              <div><b>{p.assigned}</b>Given</div>
              <div><b>{p.accepted}</b>Accepted</div>
              <div><b>{p.won}</b>Won</div>
              <div><b>{fmtMinutes(p.medianAcceptMin)}</b>To accept</div>
              <div><b>{fmtMinutes(p.medianFirstResponseMin)}</b>First response</div>
              <div><b>{p.meetingsHeld}</b>Meetings held</div>
            </div>
            {(p.returned > 0 || p.noShows > 0 || p.formsMissing > 0 || p.lost > 0) && (
              <div className="body-xs" style={{ marginTop: 8 }}>
                {[p.returned && `${p.returned} given back`, p.noShows && `${p.noShows} no-show${p.noShows === 1 ? '' : 's'}`,
                  p.formsMissing && `${p.formsMissing} form${p.formsMissing === 1 ? '' : 's'} missing`, p.lost && `${p.lost} lost`].filter(Boolean).join(' · ')}
              </div>
            )}
          </li>
        ))}
      </ul>
      <div className="sl-num-table-wrap">
        <table className="sl-num-table">
          <thead>
            <tr>
              <th scope="col">Person</th><th scope="col">Given</th><th scope="col">Accepted</th><th scope="col">Given back</th>
              <th scope="col">Time to accept</th><th scope="col">First response</th><th scope="col">Meetings held</th>
              <th scope="col">No-shows</th><th scope="col">Forms missing</th><th scope="col">Won</th><th scope="col">Lost</th>
              <th scope="col">Conversion</th><th scope="col">Value won</th>
            </tr>
          </thead>
          <tbody>
            {data.people.map((p) => (
              <tr key={p.userId}>
                <th scope="row">{name(p)}<span className="sl-num-role">{ROLE[p.role]}</span></th>
                <td>{p.assigned}</td><td>{p.accepted}</td><td>{p.returned}</td>
                <td>{fmtMinutes(p.medianAcceptMin)}</td><td>{fmtMinutes(p.medianFirstResponseMin)}</td><td>{p.meetingsHeld}</td>
                <td>{p.noShows}</td><td>{p.formsMissing}</td><td>{p.won}</td><td>{p.lost}</td>
                <td>{fmtPercent(p.conversion)}</td><td>{fmtInr(p.wonValue)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">Team</th>
              <td>{t.assigned}</td><td>{t.accepted}</td><td>{t.returned}</td>
              <td>{fmtMinutes(t.medianAcceptMin)}</td><td>{fmtMinutes(t.medianFirstResponseMin)}</td><td>{t.meetingsHeld}</td>
              <td>{t.noShows}</td><td>{t.formsMissing}</td><td>{t.won}</td><td>{t.lost}</td>
              <td>{fmtPercent(t.conversion)}</td><td>{fmtInr(t.wonValue)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
    </>
  );
}

/** Team totals as small counts (above the per-person list). */
export function TeamTotals({ total }: { total: SalesNumbersRow }) {
  const items: Array<[string, string]> = [
    ['Deals given', String(total.assigned)],
    ['Accepted', String(total.accepted)],
    ['Meetings held', String(total.meetingsHeld)],
    ['Won', String(total.won)],
    ['Conversion', fmtPercent(total.conversion)],
    ['Value won', fmtInr(total.wonValue)],
  ];
  return (
    <div className="sl-counts sl-num-totals" aria-label="Team totals">
      {items.map(([label, value]) => <div key={label} className="sl-count"><b>{value}</b><span>{label}</span></div>)}
    </div>
  );
}

interface Bar { key: string; label: string; value: number; text: string }

export function Bars({ title, bars, empty }: { title: string; bars: Bar[]; empty: string }) {
  const max = Math.max(1, ...bars.map((b) => b.value));
  return (
    <section className="sl-card sl-num-bars" aria-label={title}>
      <h3 className="sl-num-bars-title">{title}</h3>
      {bars.length === 0 ? <p className="sl-num-hint" style={{ margin: 0 }}>{empty}</p> : (
        <ul>
          {bars.map((b) => (
            <li key={b.key}>
              <div className="sl-num-bar-head"><span>{b.label}</span><span>{b.text}</span></div>
              <div className="sl-num-bar" aria-hidden><span style={{ width: `${Math.round((b.value / max) * 100)}%` }} /></div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function Breakdowns({ data }: { data: SalesNumbers }) {
  return (
    <div className="sl-num-breakdowns">
      <Bars
        title="New leads by source"
        empty="No new leads in this period."
        bars={data.bySource.map((s) => ({
          key: s.source, label: s.label, value: s.leads,
          text: `${s.leads} lead${s.leads === 1 ? '' : 's'} · ${s.won} won${s.conversion != null ? ` (${fmtPercent(s.conversion)})` : ''}`,
        }))}
      />
      <Bars
        title="Meetings by type"
        empty="No meetings in this period."
        bars={data.byMode.map((m) => ({
          key: m.mode, label: m.label, value: m.booked, text: `${m.booked} booked · ${m.held} held · ${m.won} won`,
        }))}
      />
    </div>
  );
}

/** Managers, on the Team page: everyone's numbers for a period. */
export function TeamNumbers({ initial = 'month' }: { initial?: PeriodKey }) {
  const [period, setPeriod] = useState<PeriodKey>(initial);
  const range = periodRange(period);
  const q = useNumbers(range.from, range.to);
  return (
    <section aria-labelledby="sl-team-numbers">
      <h2 id="sl-team-numbers" className="sl-section-title">Team numbers <span className="sl-num-range">{fmtRange(range.from, range.to)}</span></h2>
      <PeriodPicker value={period} onChange={setPeriod} />
      {q.isPending ? <Loading /> : q.isError ? <LoadError error={q.error} retry={() => void q.refetch()} /> : (
        <>
          <TeamTotals total={q.data.total} />
          <TeamNumbersTable data={q.data} />
          <Breakdowns data={q.data} />
        </>
      )}
    </section>
  );
}
