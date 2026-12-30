import type { AnalyticsBreakdownRow, AnalyticsChannelRow, AnalyticsPageRow, AnalyticsSourceRow } from '@lexdraft/types';
import { BarCell, DeltaBadge, TableCard } from './parts';
import { CHANNEL_HINTS, channelLabel } from './channels';
import { fmtInr, fmtNum, fmtPct, signupRateText } from './format';
import { bestChannel } from './Insight';

const R = { textAlign: 'right' as const };
const stamp = (from: string, to: string) => `${from}_to_${to}`;

/** Channels: visitors → sign-ups → paid, with conversion and change vs the previous period. */
/** People counted in the KPIs whose source is not known (sign-ups before tracking, invited members…). */
export interface Unattributed { signups: number; leads: number; demos: number; paid: number; revenueInr: number }

export function ChannelTable({ rows, compare, full = false, range, limit, unattributed, rateKnown = true, rateNote }: {
  rows: AnalyticsChannelRow[];
  compare: boolean;
  full?: boolean;
  range: { from: string; to: string };
  limit?: number;
  unattributed?: Unattributed | null;
  /** False when the period starts before visit tracking: the rate column shows "—". */
  rateKnown?: boolean;
  /** "visit tracking started 29 Dec", the rate column's tooltip when it is unknown. */
  rateNote?: string | null;
}) {
  const sorted = [...rows].sort((a, b) => b.visitors - a.visitors || b.signups - a.signups);
  const best = bestChannel(rows);
  let shown = limit ? sorted.slice(0, limit) : sorted;
  // The best-converting channel is the point of the table: never cut it off.
  if (best && !shown.includes(best)) shown = [...shown.slice(0, Math.max(0, shown.length - 1)), best];
  const max = Math.max(0, ...rows.map((r) => r.visitors));
  const unknown = unattributed && (unattributed.signups || unattributed.leads || unattributed.paid) ? unattributed : null;
  return (
    <TableCard
      title="Where visitors came from"
      note="Every visit is put in one channel, from its campaign tags or the site that sent it."
      csv={{
        filename: `difai-channels_${stamp(range.from, range.to)}`,
        headers: ['Channel', 'Visitors', 'Visitors before', 'Sessions', 'Sign-ups', 'Sign-ups before', 'Leads', 'Demo bookings', 'Paid', 'Revenue (INR, ex-GST)', 'Sign-up rate'],
        rows: sorted,
        toRow: (r) => [r.label || channelLabel(r.channel), r.visitors, r.previousVisitors ?? '', r.sessions, r.signups, r.previousSignups ?? '', r.leads, r.demos, r.paid, r.revenueInr, rateKnown ? (r.conversionRate * 100).toFixed(1) + '%' : ''],
      }}
      footer={unknown ? (
        <span className="acc-card-note">
          <strong>Unknown source:</strong> {fmtNum(unknown.signups)} sign-ups, {fmtNum(unknown.leads)} leads, {fmtNum(unknown.paid)} paid
          {unknown.revenueInr ? ` (${fmtInr(unknown.revenueInr)})` : ''} came in with no known channel (before tracking, or invited by a colleague). They count in the totals above.
        </span>
      ) : undefined}
    >
      {rows.length === 0 ? <div className="acc-empty">No visits in this period.</div> : (
        <table className="tbl acc-tbl">
          <thead>
            <tr>
              <th scope="col">Channel</th>
              <th scope="col" style={R}>Visitors</th>
              <th scope="col" style={R}>Sign-ups</th>
              <th scope="col" style={R} title={rateKnown ? 'Sign-ups that came from a tracked visit, per 100 visitors from this channel' : rateNote ?? 'Not known for this period'}>Sign-ups / 100 visitors</th>
              {full && <th scope="col" style={R}>Leads</th>}
              {full && <th scope="col" style={R} title="Demo bookings sent in this period (the demo form), by where the person came from: sign-up or not. A lead from the demo form is one per phone number, so leads from it can be fewer.">Demo bookings</th>}
              <th scope="col" style={R}>Paid</th>
              {full && <th scope="col" style={R} title="First payments in the period, before GST">Revenue, ex-GST</th>}
            </tr>
          </thead>
          <tbody>
            {shown.map((r) => (
              <tr key={r.channel}>
                <td>
                  <div className="acc-cell-title">
                    {r.label || channelLabel(r.channel)}
                    {best?.channel === r.channel && <span className="badge acc-best">Best sign-up rate</span>}
                  </div>
                  <div className="acc-cell-sub">{CHANNEL_HINTS[r.channel]}</div>
                </td>
                <td style={R}>
                  <BarCell value={r.visitors} max={max} text={fmtNum(r.visitors)} />
                  {compare && <DeltaBadge value={r.visitors} previous={r.previousVisitors} />}
                </td>
                <td style={R} className="tabular">
                  {fmtNum(r.signups)}
                  {compare && <div><DeltaBadge value={r.signups} previous={r.previousSignups} /></div>}
                </td>
                <td style={R} className="tabular" title={rateKnown ? undefined : rateNote ?? undefined}>{signupRateText(r.trackedSignups ?? r.signups, r.visitors, rateKnown)}</td>
                {full && <td style={R} className="tabular">{fmtNum(r.leads)}</td>}
                {full && <td style={R} className="tabular">{fmtNum(r.demos)}</td>}
                <td style={R} className="tabular">{fmtNum(r.paid)}</td>
                {full && <td style={R} className="tabular">{fmtInr(r.revenueInr)}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </TableCard>
  );
}

/** utm source / medium / campaign (or referring site) inside each channel. */
export function SourcesTable({ rows, range }: { rows: AnalyticsSourceRow[]; range: { from: string; to: string } }) {
  const sorted = [...rows].sort((a, b) => b.visitors - a.visitors);
  const max = Math.max(0, ...rows.map((r) => r.visitors));
  return (
    <TableCard
      title="Sources and campaigns"
      note="The exact site or campaign tag (utm_source / medium / campaign) behind each visit."
      csv={{
        filename: `difai-sources_${stamp(range.from, range.to)}`,
        headers: ['Channel', 'Source', 'Medium', 'Campaign', 'Visitors', 'Sign-ups', 'Leads', 'Paid'],
        rows: sorted,
        toRow: (r) => [channelLabel(r.channel), r.source, r.medium ?? '', r.campaign ?? '', r.visitors, r.signups, r.leads, r.paid],
      }}
    >
      {rows.length === 0 ? <div className="acc-empty">No visits in this period.</div> : (
        <table className="tbl acc-tbl">
          <thead>
            <tr>
              <th scope="col">Source</th>
              <th scope="col">Campaign</th>
              <th scope="col" style={R}>Visitors</th>
              <th scope="col" style={R}>Sign-ups</th>
              <th scope="col" style={R}>Leads</th>
              <th scope="col" style={R}>Paid</th>
            </tr>
          </thead>
          <tbody>
            {sorted.slice(0, 50).map((r, i) => (
              <tr key={`${r.source}|${r.medium}|${r.campaign}|${i}`}>
                <td>
                  <div className="acc-cell-title">{r.source}{r.medium ? <span className="acc-cell-sub"> / {r.medium}</span> : null}</div>
                  <div className="acc-cell-sub">{channelLabel(r.channel)}</div>
                </td>
                <td>{r.campaign ?? <span className="acc-cell-sub">—</span>}</td>
                <td style={R}><BarCell value={r.visitors} max={max} text={fmtNum(r.visitors)} /></td>
                <td style={R} className="tabular">{fmtNum(r.signups)}</td>
                <td style={R} className="tabular">{fmtNum(r.leads)}</td>
                <td style={R} className="tabular">{fmtNum(r.paid)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </TableCard>
  );
}

export function LandingPagesTable({ rows, range }: { rows: AnalyticsPageRow[]; range: { from: string; to: string } }) {
  const sorted = [...rows].sort((a, b) => b.entrances - a.entrances);
  const max = Math.max(0, ...rows.map((r) => r.entrances));
  return (
    <TableCard
      title="First page people saw"
      note="Where visits started, and how many of those visits ended in a sign-up."
      csv={{
        filename: `difai-landing-pages_${stamp(range.from, range.to)}`,
        headers: ['Page', 'Visits started here', 'Page views', 'Sign-ups'],
        rows: sorted,
        toRow: (r) => [r.path, r.entrances, r.pageViews, r.signups],
      }}
    >
      {rows.length === 0 ? <div className="acc-empty">No visits in this period.</div> : (
        <table className="tbl acc-tbl">
          <thead>
            <tr>
              <th scope="col">Page</th>
              <th scope="col" style={R}>Visits started here</th>
              <th scope="col" style={R}>Page views</th>
              <th scope="col" style={R}>Sign-ups</th>
            </tr>
          </thead>
          <tbody>
            {sorted.slice(0, 30).map((r) => (
              <tr key={r.path}>
                <td><span className="mono acc-path">{r.path}</span></td>
                <td style={R}><BarCell value={r.entrances} max={max} text={fmtNum(r.entrances)} /></td>
                <td style={R} className="tabular">{fmtNum(r.pageViews)}</td>
                <td style={R} className="tabular">{fmtNum(r.signups)}{r.entrances ? <span className="acc-cell-sub"> · {fmtPct(r.signups / r.entrances)}</span> : null}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </TableCard>
  );
}

export function BreakdownTable({ title, note, rows, label, range, file }: {
  title: string;
  note?: string;
  rows: AnalyticsBreakdownRow[];
  label: (key: string) => string;
  range: { from: string; to: string };
  file: string;
}) {
  const sorted = [...rows].sort((a, b) => b.visitors - a.visitors || b.activeUsers - a.activeUsers);
  const totalV = rows.reduce((s, r) => s + r.visitors, 0);
  const totalA = rows.reduce((s, r) => s + r.activeUsers, 0);
  return (
    <TableCard
      title={title}
      note={note}
      csv={{ filename: `difai-${file}_${stamp(range.from, range.to)}`, headers: [title, 'Visitors', 'Signed-in users'], rows: sorted, toRow: (r) => [label(r.key), r.visitors, r.activeUsers] }}
    >
      {rows.length === 0 ? <div className="acc-empty">Nothing in this period.</div> : (
        <table className="tbl acc-tbl">
          <thead>
            <tr>
              <th scope="col">{title}</th>
              <th scope="col" style={R}>Visitors</th>
              <th scope="col" style={R}>Signed-in users</th>
            </tr>
          </thead>
          <tbody>
            {sorted.map((r) => (
              <tr key={r.key}>
                <td className="acc-cell-title">{label(r.key)}</td>
                <td style={R}><BarCell value={r.visitors} max={totalV} text={`${fmtNum(r.visitors)}${totalV ? ` · ${fmtPct(r.visitors / totalV)}` : ''}`} /></td>
                <td style={R}><BarCell value={r.activeUsers} max={totalA} text={`${fmtNum(r.activeUsers)}${totalA ? ` · ${fmtPct(r.activeUsers / totalA)}` : ''}`} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </TableCard>
  );
}
