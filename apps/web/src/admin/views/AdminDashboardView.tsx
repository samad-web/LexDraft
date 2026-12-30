import { Link, useLocation } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Icon } from '@lexdraft/ui';
import type { AdminBusinessOverview, AdminCommandCenter, ComposeReasonKind } from '@lexdraft/types';
import { api } from '@/lib/api';
import { useAuthStore } from '@/store/auth';
import { BusinessOverview } from './BusinessOverview';
import { ActivationFunnel } from './ActivationFunnel';
import { AiSpendCard } from './AiSpendCard';
import { useComposeQuality, usePlatformStats } from '../queries';
import { LiveStrip } from '../analytics/LiveStrip';
import { NeedsAttention } from '../analytics/NeedsAttention';
import { FilterBar } from '../analytics/FilterBar';
import { useFilterState } from '../analytics/useFilterState';
import { isNotReady, useAnalyticsOverview, useCommandCenter } from '../analytics/queries';
import { BarList, KpiSkeleton, KpiTile, LoadFailed, NotReady, Section } from '../analytics/parts';
import { CallList, hoursText, offListText, responseShare } from '../analytics/CallList';
import { channelLabel, platformLabel } from '../analytics/channels';
import { appUseText, fmtInr, fmtInrCompact, fmtNum, signupRateText, trackingStartedNote } from '../analytics/format';
import { rangeText, todayIst } from '../analytics/filters';
import { ACTIVITY_TRACKING_SINCE, activityTrackingNote, fmtAdminDateTime, fmtAdminDay } from '../dates';
import { auditActionLabel, auditTargetLabel } from './audit-format';

// The superadmin Overview (admin-command-center.md), ordered for an owner
// (admin polish 2026-12-29): the business today first, then what needs you,
// where people come from, money and plans, leads, activity, and the admin
// log last. Detail lives on each linked page (Traffic & sources, Billing,
// Leads); the Overview only summarises it.

/** Section order, top to bottom (admin/__tests__ checks the page follows it). */
export const OVERVIEW_SECTIONS = [
  ['acc-today', 'Business today'],
  ['acc-todo', 'Needs you today'],
  ['acc-acq', 'Where people come from'],
  ['acc-rev', 'Revenue & plans'],
  ['acc-leads', 'Leads'],
  ['acc-users', 'Activity'],
  ['acc-ops', 'Recent admin activity'],
] as const;

export function greeting(now = new Date()): string {
  const h = Number(now.toLocaleString('en-GB', { hour: '2-digit', hour12: false, timeZone: 'Asia/Kolkata' }));
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}

const title = (id: (typeof OVERVIEW_SECTIONS)[number][0]) => OVERVIEW_SECTIONS.find(([k]) => k === id)![1];

export function AdminDashboardView() {
  const user = useAuthStore((s) => s.user);
  const location = useLocation();
  const first = (user?.name ?? '').replace(/^(adv\.?|advocate)\s+/i, '').split(' ')[0];
  const { state, query, setState } = useFilterState();
  const analytics = useAnalyticsOverview(query);
  const command = useCommandCenter();
  const period = rangeText(state.from, state.to);

  return (
    <div className="acc-page">
      <header className="acc-page-head acc-owner-head">
        <div>
          <div className="eyebrow">{new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Asia/Kolkata' })}</div>
          <h1 className="heading-xl">{greeting()}{first ? `, ${first}` : ''}</h1>
          <p className="acc-page-desc">How DifAi is doing today, what needs you, and where the money and people come from.</p>
        </div>
        <div className="acc-owner-period">
          <FilterBar state={state} onChange={setState} dimensions={[]} />
        </div>
      </header>

      <nav className="acc-jump" aria-label="Jump to a section">
        {OVERVIEW_SECTIONS.map(([id, label]) => <a key={id} href={`#${id}-h`} className="chip chip-sm no-underline">{label}</a>)}
      </nav>

      <Section id="acc-today" eyebrow="At a glance" title={title('acc-today')} description={<>Money and people right now; sign-ups for <strong>{period}</strong>.</>}>
        <BusinessToday analytics={analytics} command={command.data} compare={state.compare} />
      </Section>

      <Section id="acc-todo" eyebrow="To-do" title={title('acc-todo')} description="Counted live from leads, demos, billing and the error log. Each card opens where you fix it.">
        <NeedsAttention compact />
        {command.data && (
          <CallList
            data={command.data.unpaidSignups}
            limit={5}
            note={(showing) => <CallNote data={command.data!} showing={showing} />}
          />
        )}
      </Section>

      <Section
        id="acc-acq"
        eyebrow="Acquisition"
        title={title('acc-acq')}
        description={<>Top channels by sign-ups for <strong>{period}</strong>.</>}
        actions={<Link to={`/admin/traffic${location.search}`} className="btn btn-sm no-underline">Traffic &amp; sources <Icon name="arrow" size={14} /></Link>}
      >
        <ChannelSummary analytics={analytics} command={command.data} />
      </Section>

      <Section
        id="acc-rev"
        eyebrow="Money"
        title={title('acc-rev')}
        description="Monthly revenue counts plans paid for and running now, before GST. Who is on which plan below."
        actions={<Link to="/admin/billing" className="btn btn-sm no-underline">Billing <Icon name="arrow" size={14} /></Link>}
      >
        <RevenueBlock periodRevenue={analytics.data?.kpis.revenueInr} paid={analytics.data?.kpis.paid} compare={state.compare} period={period} />
      </Section>

      <Section
        id="acc-leads"
        eyebrow="Sales"
        title={title('acc-leads')}
        description="Everyone in the sales pipeline. Lead values are what a lead would pay a month: expected value, not revenue."
        actions={<>
          <Link to="/admin/sales/leads" className="btn btn-sm no-underline">All leads</Link>
          <Link to="/admin/sales" className="btn btn-sm no-underline">Pipeline <Icon name="arrow" size={14} /></Link>
        </>}
      >
        <LeadsBlock data={command.data} loading={command.isLoading} failed={command.isError} />
      </Section>

      <Section id="acc-users" eyebrow="Product" title={title('acc-users')} description="Who is online, signed-in people per week and month, and AI use.">
        <LiveStrip />
        <UsersBlock analytics={analytics} compare={state.compare} />
      </Section>

      <Section id="acc-ops" eyebrow="Operations" title={title('acc-ops')} actions={<Link to="/admin/audit" className="btn btn-sm no-underline">Audit log <Icon name="arrow" size={14} /></Link>}>
        <RecentAudit />
      </Section>
    </div>
  );
}

// ---- business today ----------------------------------------------------------------

/** Six tiles, each linked to its page: MRR, paying firms, sign-ups, signed up but not paid, free accounts, active today. */
function BusinessToday({ analytics, command, compare }: {
  analytics: ReturnType<typeof useAnalyticsOverview>;
  command: AdminCommandCenter | undefined;
  compare: boolean;
}) {
  const biz = useQuery({ queryKey: ['admin', 'business'], queryFn: () => api.get<AdminBusinessOverview>('/admin/business') });
  const k = analytics.data?.kpis;
  const free = command?.buckets.find((b) => b.key === 'free_accounts');
  const paying = biz.data?.planMix.reduce((n, p) => n + p.paidFirms, 0);
  const u = command?.unpaidSignups;
  const sc = command?.signupChannels;
  const endsToday = analytics.data ? analytics.data.filter.to === todayIst() : false;
  return (
    <div className="acc-kpis acc-kpis--6">
      <KpiTile label="Monthly revenue" icon="invoices" value={biz.data ? fmtInr(biz.data.mrrInr) : '…'} note="MRR, ex-GST · paid plans running now" to="/admin/billing" />
      <KpiTile label="Paying firms" icon="building" value={paying == null ? '…' : fmtNum(paying)} note="paid and running now" to="/admin/firms?status=paying" />
      {k ? (
        <KpiTile label="Sign-ups" icon="user" value={fmtNum(k.signups.value)} metric={compare ? k.signups : undefined} note={compare ? undefined : 'in this period'} to="/admin/users" />
      ) : (
        <KpiTile label="Sign-ups" icon="user" value={sc ? fmtNum(sc.total) : '…'} note={sc ? `last ${sc.days} days` : undefined} to="/admin/users" />
      )}
      <KpiTile label={`Not paid yet (${u?.days ?? 90} days)`} icon="phone" value={u ? fmtNum(u.total) : '—'} note={u ? notPaidBreakdown(u) : undefined}
        to={`/admin/firms?status=${NOT_PAID.join(',')}&days=${u?.days ?? 90}`} />
      <KpiTile label="Free accounts" icon="handshake" value={free && !free.unavailable ? fmtNum(free.count) : '—'} note="given by DifAi · not revenue" to="/admin/complimentary" />
      <KpiTile
        label="Active users today"
        icon="pulse"
        value={k && endsToday ? fmtNum(k.dau.value) : k ? fmtNum(k.dau.value) : '—'}
        note={k ? (endsToday ? 'signed in or used AI today' : 'signed in or used AI on the last day of the period') : 'after the next update'}
        to="/admin/live"
      />
    </div>
  );
}

/** The Overview's "Not paid yet" set, in the Firms list's status names (lib/firm-status). */
const NOT_PAID = ['unpaid', 'trial', 'trial_ended', 'past_due'] as const;

/** "12 never paid (8 never picked a plan, 4 left at the payment page) · 4 trial running · 2 payment failed"
 *  (zeros left out). "Never paid" is split by how far they got when the API sends unpaidSplit. */
export function notPaidBreakdown(u: NonNullable<AdminCommandCenter['unpaidSignups']>): string {
  const b = u.byStatus;
  if (!b) return 'real firms not paying, not free accounts';
  const sp = u.unpaidSplit;
  const split = sp && b.unpaid ? [
    [sp.noPlan, 'never picked a plan'], [sp.planNoCheckout, 'picked a plan, no payment page'], [sp.checkout, 'left at the payment page'],
  ].filter(([n]) => Number(n) > 0).map(([n, l]) => `${fmtNum(Number(n))} ${l}`) : [];
  const parts = [
    [b.unpaid, split.length > 1 ? `never paid (${split.join(', ')})` : split.length === 1 ? `never paid (${String(split[0]).replace(/^\d[\d,]* /, '')})` : 'never paid'],
    [b.trial, 'trial running'], [b.trial_ended, 'trial ended'], [b.past_due, 'payment failed'],
  ].filter(([n]) => Number(n) > 0).map(([n, l]) => `${fmtNum(Number(n))} ${l}`);
  return parts.length ? parts.join(' · ') : 'everyone who signed up is paying or on a free account';
}

/** The call list's note in two short lines (fix round 4: it was one dense sentence):
 *  who is not contacted yet, then the response time. Why the bucket differs, when it does,
 *  is a third, smaller line. */
export function CallNote({ data, showing }: { data: AdminCommandCenter; showing?: string | null }) {
  const u = data.unpaidSignups;
  const r = data.responseTime;
  const first = [
    'Newest first',
    showing ? showing.replace(/\.$/, '') : null,
    u && u.total ? `${fmtNum(u.uncontacted)} of ${fmtNum(u.total)} not contacted by a person yet (open lead over 24 h old: no call, message or stage update)` : null,
  ].filter(Boolean).join(' · ');
  const why = u ? offListText(u) : null;
  const second = r && r.leads > 0
    ? `Lead response time: ${r.medianHours == null ? 'no calls yet' : `${hoursText(r.medianHours)} median`} to first contact by a person · ${responseShare(r)}`
    : 'A call in the first day is the best chance of a sale';
  return (
    <>
      <span className="acc-note-line">{first}.</span>
      <span className="acc-note-line">{second}.</span>
      {why && <span className="acc-note-line acc-note-why">{why}.</span>}
    </>
  );
}

// ---- where people come from (summary; the full report is Traffic & sources) ---------

function ChannelSummary({ analytics, command }: { analytics: ReturnType<typeof useAnalyticsOverview>; command: AdminCommandCenter | undefined }) {
  const location = useLocation();
  if (isNotReady(analytics.error)) {
    return (
      <>
        <NotReady />
        <SignupChannels data={command?.signupChannels ?? null} />
      </>
    );
  }
  if (analytics.isError) return <LoadFailed what="visitor numbers" onRetry={() => void analytics.refetch()} />;
  const d = analytics.data;
  if (!d) return <KpiSkeleton count={3} />;
  const top = topChannels(d.channels, 5);
  // Fix round 4: the rows add up to the header totals: the channels after the top 5 go in
  // one "Other channels" row, people with no known channel in a "No source recorded" row.
  const rows = [...top, ...channelRemainderRows(d.channels, top, d.unattributed)];
  const k = d.kpis;
  return (
    <div className="card acc-tablecard">
      <div className="acc-tablecard-head">
        <div>
          <h3 className="acc-card-title">Top channels</h3>
          <div className="acc-card-note">
            {fmtNum(k.visitors.value)} visitors · {fmtNum(k.signups.value)} sign-up{k.signups.value === 1 ? '' : 's'} (
            {d.signupRateKnown === false
              ? <>sign-up rate —: {trackingStartedNote(d.trackingSince) ?? 'visit tracking started later'}</>
              : <>{signupRateText(k.trackedSignups?.value ?? k.signups.value, k.visitors.value, d.signupRateKnown)} per 100 visitors</>}
            ) · {fmtNum(k.paid.value)} first payment{k.paid.value === 1 ? '' : 's'}
          </div>
        </div>
      </div>
      {rows.length === 0 ? <div className="acc-empty">No visits or sign-ups in this period.</div> : (
        <div className="acc-tablecard-body">
          <table className="tbl acc-tbl acc-chsum">
            <thead>
              <tr>
                <th scope="col">Came from</th>
                <th scope="col" style={{ textAlign: 'right' }}>Sign-ups</th>
                <th scope="col" style={{ textAlign: 'right' }}>Visitors</th>
                <th scope="col" style={{ textAlign: 'right' }}>Paid</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((c) => (
                <tr key={c.channel}>
                  <td className="acc-cell-title">{summaryRowLabel(c)}</td>
                  <td className="tabular" style={{ textAlign: 'right' }}>{fmtNum(c.signups)}</td>
                  <td className="tabular" style={{ textAlign: 'right' }}>{fmtNum(c.visitors)}</td>
                  <td className="tabular" style={{ textAlign: 'right' }}>{fmtNum(c.paid)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {/* Phone: one line per channel instead of a tall card per row. */}
          <ul className="acc-chsum-list">
            {rows.map((c) => (
              <li key={c.channel}>
                <span className="acc-chsum-name">{summaryRowLabel(c)}</span>
                <span className="acc-chsum-nums">{fmtNum(c.signups)} sign-up{c.signups === 1 ? '' : 's'} · {fmtNum(c.visitors)} visitors · {fmtNum(c.paid)} paid</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="acc-tablecard-foot">
        <Link to={`/admin/traffic${location.search}`} className="no-underline">Every channel, source, page and device, with the funnel and Meta ads cost → </Link>
      </div>
    </div>
  );
}

type ChannelSummaryRow = { channel: string; label?: string; signups: number; visitors: number; paid: number };

/** The rows under the top channels so the table adds up to its header (fix round 4):
 *  "Other channels" = every channel not shown (sign-ups, visitors, paid summed), and
 *  "No source recorded" = sign-ups / paid with no known channel. Rows that are all zero are left out. */
export function channelRemainderRows(
  all: ChannelSummaryRow[], shown: ChannelSummaryRow[],
  unattributed?: { signups: number; paid: number } | null,
): ChannelSummaryRow[] {
  const out: ChannelSummaryRow[] = [];
  const shownKeys = new Set(shown.map((r) => r.channel));
  const rest = all.filter((r) => !shownKeys.has(r.channel));
  const sum = (k: 'signups' | 'visitors' | 'paid') => rest.reduce((n, r) => n + (r[k] ?? 0), 0);
  if (sum('signups') || sum('visitors') || sum('paid')) {
    const n = rest.filter((r) => r.signups || r.visitors || r.paid).length;
    out.push({ channel: '__other', label: `Other channels (${n})`, signups: sum('signups'), visitors: sum('visitors'), paid: sum('paid') });
  }
  if (unattributed && (unattributed.signups || unattributed.paid)) {
    out.push({ channel: '__unknown', label: 'No source recorded', signups: unattributed.signups, visitors: 0, paid: unattributed.paid });
  }
  return out;
}

/** The two summed rows carry their own label; a channel reads as its channel name. */
const summaryRowLabel = (c: ChannelSummaryRow) => (c.channel.startsWith('__') && c.label ? c.label : channelLabel(c.channel));

/** Channels with any sign-ups or visitors, most sign-ups first (then visitors). */
export function topChannels<T extends { channel: string; signups: number; visitors: number }>(rows: T[], n = 5): T[] {
  return rows.filter((r) => r.signups > 0 || r.visitors > 0)
    .sort((a, b) => b.signups - a.signups || b.visitors - a.visitors)
    .slice(0, n);
}

/** Before visitor tracking: sign-ups of the last 30 days by where they first came from. */
function SignupChannels({ data }: { data: AdminCommandCenter['signupChannels'] }) {
  if (!data) return null;
  return (
    <div className="card acc-tablecard">
      <div className="acc-tablecard-head">
        <div>
          <h3 className="acc-card-title">Sign-ups by where they came from</h3>
          <div className="acc-card-note">
            Last {data.days} days · {fmtNum(data.total)} sign-ups{data.unknown ? ` · ${fmtNum(data.unknown)} with no source recorded` : ''}
          </div>
        </div>
        <Link to="/admin/users" className="btn btn-sm no-underline">Users</Link>
      </div>
      <BarList
        label="Sign-ups by channel"
        empty="No sign-ups with a recorded source in the last 30 days."
        format={fmtNum}
        rows={data.rows.slice(0, 6).map((r) => ({ key: r.channel, label: r.label, value: r.count }))}
      />
    </div>
  );
}

// ---- leads ---------------------------------------------------------------------------

/** What a stage's lead values mean: they are hopes, not money. */
export function leadValueNote(stage: string, value: number): string | undefined {
  if (!value) return undefined;
  if (stage === 'LOST') return `${fmtInr(value)} a month lost potential value`;
  if (stage === 'WON') return `${fmtInr(value)} a month in lead values (not MRR)`;
  return `${fmtInr(value)} a month expected value`;
}

function LeadsBlock({ data, loading, failed }: { data: AdminCommandCenter | undefined; loading: boolean; failed: boolean }) {
  if (failed) return <LoadFailed what="leads" />;
  if (loading || !data) return <KpiSkeleton count={3} />;
  const l = data.leads;
  if (!l) return <NotReady title="Leads could not be read">Open the pipeline to check it.</NotReady>;
  const open = l.byStage.filter((s) => s.key !== 'WON' && s.key !== 'LOST');
  const openCount = open.reduce((s, r) => s + r.count, 0);
  const openValue = open.reduce((s, r) => s + r.value, 0);
  const won = l.byStage.find((s) => s.key === 'WON');
  return (
    <>
      <div className="acc-kpis acc-kpis--3">
        <KpiTile label="Leads in total" icon="leads" value={fmtNum(l.total)} note={`${fmtNum(l.newLast7Days)} new in 7 days`} to="/admin/sales/leads" />
        <KpiTile label="Open leads" icon="tasks" value={fmtNum(openCount)}
          note={openValue ? `${fmtInr(openValue)} a month: expected monthly value of open leads (not revenue)` : 'not paid or lost yet'} to="/admin/sales" />
        <KpiTile label="Won (paid)" icon="check" value={fmtNum(won?.count ?? 0)}
          note={`all time${won?.value ? ` · ${fmtInr(won.value)} a month in lead values, not MRR` : ''}`} to="/admin/sales" />
      </div>
      <div className="acc-grid-2">
        <div className="card acc-tablecard">
          <div className="acc-tablecard-head">
            <div>
              <h3 className="acc-card-title">Where leads came from</h3>
              <div className="acc-card-note">“Demo booking” = leads from the demo form: one lead per phone number, so it can be fewer than the demo bookings on Traffic.</div>
            </div>
          </div>
          <BarList label="Leads by source" empty="No leads yet." format={fmtNum} rows={l.bySource.map((s) => ({ key: s.key, label: s.label, value: s.count }))} />
        </div>
        <div className="card acc-tablecard">
          <div className="acc-tablecard-head"><h3 className="acc-card-title">Pipeline by stage</h3></div>
          <BarList
            label="Leads by stage"
            format={fmtNum}
            rows={l.byStage.map((s) => ({ key: s.key, label: s.label, value: s.count, note: leadValueNote(s.key, s.value), to: '/admin/sales' }))}
          />
        </div>
      </div>
    </>
  );
}

// ---- revenue ---------------------------------------------------------------------------

function RevenueBlock({ periodRevenue, paid, compare, period }: {
  periodRevenue: { value: number; previous: number | null } | undefined;
  paid: { value: number; previous: number | null } | undefined;
  compare: boolean;
  period: string;
}) {
  const biz = useQuery({ queryKey: ['admin', 'business'], queryFn: () => api.get<AdminBusinessOverview>('/admin/business') });
  const paying = biz.data?.planMix.reduce((n, p) => n + p.paidFirms, 0) ?? 0;
  return (
    <>
      <div className="acc-kpis acc-kpis--3">
        <KpiTile label="Average per paying firm" icon="invoices" value={biz.data && paying ? fmtInr(Math.round(biz.data.mrrInr / paying)) : '—'}
          note={paying ? `a month, ex-GST · MRR ${biz.data ? fmtInr(biz.data.mrrInr) : '…'} ÷ ${fmtNum(paying)} paying firms` : 'no paying firms yet'} to="/admin/firms?status=paying" />
        <KpiTile label="Yearly run rate" icon="trend" value={biz.data ? fmtInrCompact(biz.data.arrInr) : '…'} note="ARR = MRR × 12, ex-GST" />
        <KpiTile
          label="First payments in period"
          icon="sparkle"
          value={periodRevenue ? fmtInrCompact(periodRevenue.value) : '—'}
          metric={compare && periodRevenue ? periodRevenue : undefined}
          note={`${paid ? `${fmtNum(paid.value)} new customer${paid.value === 1 ? '' : 's'} · ` : ''}${period} · ex-GST, yearly plans paid in full, so not comparable with MRR (Billing has all money collected)`}
        />
      </div>
      <BusinessOverview plansOnly />
    </>
  );
}

// ---- users -----------------------------------------------------------------------------

function UsersBlock({ analytics, compare }: { analytics: ReturnType<typeof useAnalyticsOverview>; compare: boolean }) {
  const stats = usePlatformStats();
  const k = analytics.data?.kpis;
  const s = stats.data;
  const noUsers = s?.noUserFirms ?? 0;
  return (
    <>
      <div className="acc-kpis acc-kpis--4">
        {k ? (
          <>
            <KpiTile label="Active this week" icon="user" value={fmtNum(k.wau.value)} metric={compare ? k.wau : undefined}
              note={activeWindowNote('last 7 days', analytics.data?.activityPartial?.wau)} />
            <KpiTile label="Active this month" icon="clients" value={fmtNum(k.mau.value)} metric={compare ? k.mau : undefined}
              note={activeWindowNote('last 30 days', analytics.data?.activityPartial?.mau)} />
          </>
        ) : (
          <>
            <KpiTile label="Active accounts" icon="user" value={s ? fmtNum(s.users.active) : '…'} note={s ? `of ${fmtNum(s.users.total)} accounts` : undefined} to="/admin/users" />
            <KpiTile label="Accounts" icon="clients" value={s ? fmtNum(s.users.total) : '…'} note="real customers' people" to="/admin/users" />
          </>
        )}
        <KpiTile label="Firms" icon="building" value={s ? fmtNum(s.firms.total) : '…'}
          note={s ? [
            s.firms.suspended ? `${fmtNum(s.firms.suspended)} suspended` : null,
            s.internalFirms ? `${fmtNum(s.internalFirms)} internal / test left out` : 'internal / test left out',
            noUsers ? `${fmtNum(noUsers)} with no users left out` : null,
          ].filter(Boolean).join(' · ') : undefined} to="/admin/firms" />
        <KpiTile label="Matters" icon="cases" value={s ? fmtNum(s.caseCount) : '…'} note="not deleted, real customers' firms" />
      </div>
      {analytics.data && analytics.data.platforms.some((p) => p.activeUsers > 0) && (
        <div className="card acc-tablecard">
          <div className="acc-tablecard-head">
            <div>
              <h3 className="acc-card-title">Website, Android or iPhone</h3>
              {/* Review round 5: signed-in users only; visitors (prospects) are on Traffic & sources. */}
              <div className="acc-card-note">Signed-in users in this period, by where they used DifAi. One person can use more than one.</div>
            </div>
          </div>
          <BarList
            label="Users by platform"
            format={fmtNum}
            rows={analytics.data.platforms.filter((p) => p.activeUsers > 0).map((p) => ({ key: p.key, label: platformLabel(p.key), value: p.activeUsers }))}
          />
          {analytics.data.appUse && (analytics.data.appUse.sessions > 0 || analytics.data.appUse.staffSessions > 0) && (
            <div className="acc-card-note" style={{ padding: '0 16px 12px' }}>{appUseText(analytics.data.appUse)}</div>
          )}
        </div>
      )}
      {analytics.data && (
        <p className="acc-card-note" role="note" style={{ margin: 0 }}>
          Active users count people who signed in or used AI that India day. {activityTrackingNote()}
        </p>
      )}
      <div className="acc-grid-2">
        <AiSpendCard compact />
        <AiTokensCard />
      </div>
      <details className="card acc-collapsible">
        <summary>
          <span className="acc-collapsible-title">Drafting quality and the weekly sign-up funnel</span>
          <span className="acc-collapsible-note muted">Last 30 days of drafts; sign-up → paid → first draft by week</span>
        </summary>
        <div className="col" style={{ gap: 16, padding: '0 16px 16px' }}>
          <DraftingQuality />
          <ActivationFunnel />
        </div>
      </details>
    </>
  );
}

/** "last 30 days" or "last 30 days · partial: tracking since 29 Dec" when the window starts before
 *  activity tracking began (review round 5). */
export function activeWindowNote(base: string, partial: boolean | undefined): string {
  return partial ? `${base} · partial: tracking since ${fmtAdminDay(ACTIVITY_TRACKING_SINCE).replace(/ \d{4}$/, '')}` : base;
}

function AiTokensCard() {
  const { data } = usePlatformStats();
  const ai = data?.aiUsage;
  if (!ai) return null;
  const t = (n: number) => (n >= 1e9 ? `${(n / 1e9).toFixed(2)}B` : n >= 1e6 ? `${(n / 1e6).toFixed(2)}M` : n >= 1e3 ? `${(n / 1e3).toFixed(1)}K` : String(n));
  return (
    <Link to="/admin/ai-usage" className="card acc-tablecard acc-linkcard no-underline">
      <div className="acc-tablecard-head">
        <div>
          <h3 className="acc-card-title">AI use, last 30 days</h3>
          <div className="acc-card-note">{t(ai.tokensIn)} in · {t(ai.tokensOut)} out</div>
        </div>
        <Icon name="arrow" size={16} />
      </div>
      <div className="acc-kpi-value">{t(ai.totalTokens)} <span className="acc-kpi-unit">tokens</span></div>
      <div className="acc-card-note">About {fmtInr(ai.estCostInr)} in AI cost (DifAi estimate) · India days · internal / test accounts left out, like AI usage</div>
    </Link>
  );
}

const REASON_LABELS: Record<ComposeReasonKind, string> = {
  dropped: 'dropped a particular',
  unlocated: 'untraceable claim',
  reply_drift: 'reply changed',
  empty: 'nothing survived',
  unavailable: 'check unavailable',
  splice: 'Word splice failed',
};

/** Per doc type: how often the drafted body reached the advocate (30 days). */
function DraftingQuality() {
  const { data } = useComposeQuality(30);
  const rows = data?.rows ?? [];
  return (
    <div className="card acc-tablecard">
      <div className="acc-tablecard-head">
        <div>
          <h3 className="acc-card-title">Drafting quality, last 30 days</h3>
          <div className="acc-card-note">How often the full drafted body reached the advocate, by document type.</div>
        </div>
      </div>
      {rows.length === 0 ? (
        <div className="acc-empty">No drafts composed yet.</div>
      ) : (
        <div className="acc-tablecard-body">
          <table className="tbl acc-tbl">
            <thead>
              <tr>
                <th scope="col">Document type</th>
                <th scope="col" style={{ textAlign: 'right' }}>Drafts</th>
                <th scope="col" style={{ textAlign: 'right' }}>Full body</th>
                <th scope="col">Fell back because</th>
                <th scope="col" style={{ textAlign: 'right' }}>Repaired</th>
                <th scope="col" style={{ textAlign: 'right' }}>Law cited / draft</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.docType}>
                  <td className="acc-cell-title">{r.docType.replace(/_/g, ' ')}</td>
                  <td className="tabular" style={{ textAlign: 'right' }}>{r.total}</td>
                  <td className="tabular" style={{ textAlign: 'right' }}>{Math.round(r.composedRate * 100)}%</td>
                  <td className="body-sm">
                    {Object.entries(r.byReason)
                      .map(([k, n]) => `${REASON_LABELS[k as ComposeReasonKind]} ×${n}`)
                      .join(' · ') || '—'}
                  </td>
                  <td className="tabular" style={{ textAlign: 'right' }}>{r.repaired}</td>
                  <td className="tabular" style={{ textAlign: 'right' }}>{r.avgCited.toFixed(1)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

/** "Nair & Associates", "Whole platform", or "Firm (no longer exists)": never a raw id. */
export function auditTargetText(e: { targetType: string; targetId?: string | null; targetName?: string | null; targetFirmName?: string | null }): string {
  if (e.targetName) return e.targetFirmName && e.targetFirmName !== e.targetName ? `${e.targetName} · ${e.targetFirmName}` : e.targetName;
  if (e.targetType === 'platform') return 'Whole platform';
  if (!e.targetId) return '—';
  return `${auditTargetLabel(e.targetType)} (no longer exists)`;
}

function RecentAudit() {
  const { data, isLoading } = usePlatformStats();
  if (isLoading || !data) return <KpiSkeleton count={1} />;
  return (
    <div className="card acc-tablecard">
      {data.recentAudit.length === 0 ? (
        <div className="acc-empty">No activity yet.</div>
      ) : (
        <div className="acc-tablecard-body">
          {/* Same words and names as the Audit log page (views/audit-format, audit-names on the API). */}
          <table className="tbl acc-tbl">
            <thead>
              <tr>
                <th scope="col">What happened</th>
                <th scope="col">When</th>
                <th scope="col">Firm / user</th>
                <th scope="col">Done by</th>
              </tr>
            </thead>
            <tbody>
              {data.recentAudit.slice(0, 5).map((e) => (
                <tr key={e.id}>
                  <td className="acc-cell-title" title={e.action}>{auditActionLabel(e.action, e.payload)}</td>
                  <td className="body-sm" style={{ whiteSpace: 'nowrap' }}>{fmtAdminDateTime(e.createdAt)}</td>
                  <td className="body-sm">{auditTargetText(e)}</td>
                  <td className="body-sm">{e.actorName || e.actorEmail || 'DifAi (automatic)'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
