import { Link, useLocation } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Icon } from '@lexdraft/ui';
import type { AdminBusinessOverview, AdminCommandCenter, ComposeReasonKind } from '@lexdraft/types';
import { api } from '@/lib/api';
import { useAuthStore } from '@/store/auth';
import { LandRecordsSwitchCard } from './Firm360Cards';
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
import { TrendCard } from '../analytics/TrendCard';
import { ChannelTable, type Unattributed } from '../analytics/tables';
import { CallFigures, CallList } from '../analytics/CallList';
import { MetaAdsCard } from '../analytics/MetaAdsCard';
import { ChannelInsight } from '../analytics/Insight';
import { Funnel } from '../analytics/Funnel';
import { platformLabel } from '../analytics/channels';
import { fmtInr, fmtInrCompact, fmtNum, fmtPct, fmtPer100 } from '../analytics/format';
import { addDays, rangeText, todayIst } from '../analytics/filters';
import { channelLabel } from '../analytics/channels';

// The superadmin Overview (admin-command-center.md): one page that answers
// "who is on DifAi, what needs me, where do people come from, how is money
// coming in, and is the product being used". Each answer is its own row.

const JUMPS = [
  ['acc-todo', 'To-do'],
  ['acc-acq', 'Where people come from'],
  ['acc-leads', 'Leads & sales'],
  ['acc-rev', 'Revenue'],
  ['acc-users', 'Users & activity'],
  ['acc-ops', 'Admin activity'],
] as const;

export function greeting(now = new Date()): string {
  const h = Number(now.toLocaleString('en-GB', { hour: '2-digit', hour12: false, timeZone: 'Asia/Kolkata' }));
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}

export function AdminDashboardView() {
  const user = useAuthStore((s) => s.user);
  const location = useLocation();
  const first = (user?.name ?? '').replace(/^(adv\.?|advocate)\s+/i, '').split(' ')[0];
  const { state, query, setState } = useFilterState();
  const analytics = useAnalyticsOverview(query);
  const command = useCommandCenter();

  return (
    <div className="acc-page">
      <header className="acc-page-head">
        <div className="eyebrow">{new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Asia/Kolkata' })}</div>
        <h1 className="heading-xl">{greeting()}{first ? `, ${first}` : ''}</h1>
        <p className="acc-page-desc">Everything about DifAi in one place: who is online, what needs you today, where people come from and how the business is doing.</p>
      </header>

      <nav className="acc-jump" aria-label="Jump to a section">
        {JUMPS.map(([id, label]) => <a key={id} href={`#${id}-h`} className="chip chip-sm no-underline">{label}</a>)}
      </nav>

      <LiveStrip />

      <Section id="acc-todo" eyebrow="Needs you" title="Today’s to-do" description="People to call first, then everything else counted live from leads, demos, billing and the error log. Each item opens where you fix it.">
        {command.data && <CallFigures data={command.data} />}
        {command.data && <CallList data={command.data.unpaidSignups} />}
        <NeedsAttention />
      </Section>

      <Section
        id="acc-acq"
        eyebrow="Acquisition"
        title="Where people come from"
        description={<>Visits, sign-ups and payments by channel for <strong>{rangeText(state.from, state.to)}</strong>.</>}
        actions={<Link to={`/admin/traffic${location.search}`} className="btn btn-sm no-underline">Full traffic report <Icon name="arrow" size={14} /></Link>}
      >
        <FilterBar state={state} onChange={setState} />
        <Acquisition analytics={analytics} compare={state.compare} range={state} command={command.data} />
      </Section>

      <Section
        id="acc-leads"
        eyebrow="Leads & sales"
        title="Leads by source and stage"
        description="Everyone in the sales pipeline: where the lead came from and how far they have got."
        actions={<>
          <Link to="/admin/sales/leads" className="btn btn-sm no-underline">All leads</Link>
          <Link to="/admin/sales" className="btn btn-sm no-underline">Pipeline <Icon name="arrow" size={14} /></Link>
        </>}
      >
        <LeadsBlock data={command.data} loading={command.isLoading} failed={command.isError} />
      </Section>

      <Section
        id="acc-rev"
        eyebrow="Revenue & billing"
        title="Money coming in"
        description="Monthly revenue from plans that are paid and running (before GST), and who is on which plan."
        actions={<Link to="/admin/billing" className="btn btn-sm no-underline">Billing <Icon name="arrow" size={14} /></Link>}
      >
        <RevenueBlock command={command.data} periodRevenue={analytics.data?.kpis.revenueInr} compare={state.compare} />
      </Section>

      <Section id="acc-users" eyebrow="Users & activity" title="Is DifAi being used" description="Signed-in people per day, week and month, which app they use, and how well drafting works.">
        <UsersBlock analytics={analytics} compare={state.compare} />
      </Section>

      <Section id="acc-ops" eyebrow="Operations" title="Recent admin activity" actions={<Link to="/admin/audit" className="btn btn-sm no-underline">Audit log <Icon name="arrow" size={14} /></Link>}>
        <RecentAudit />
        <LandRecordsSwitchCard />
      </Section>
    </div>
  );
}

// ---- acquisition -----------------------------------------------------------------

function Acquisition({ analytics, compare, range, command }: {
  analytics: ReturnType<typeof useAnalyticsOverview>;
  compare: boolean;
  range: { from: string; to: string };
  command: AdminCommandCenter | undefined;
}) {
  if (isNotReady(analytics.error)) {
    const today = todayIst();
    const sc = command?.signupChannels ?? null;
    return (
      <>
        <NotReady />
        <SignupChannels data={sc} />
        {command && (
          <MetaAdsCard
            meta={command.metaAds}
            visitors={null}
            signups={sc?.rows.find((r) => r.channel === 'paid_social')?.count ?? 0}
            paid={null}
            range={{ from: addDays(today, -((sc?.days ?? 30) - 1)), to: today }}
            source={`Last ${sc?.days ?? 30} days · sign-ups tagged as Instagram / Facebook ads`}
          />
        )}
      </>
    );
  }
  if (analytics.isError) return <LoadFailed what="visitor numbers" onRetry={() => void analytics.refetch()} />;
  const d = analytics.data;
  if (!d) return <KpiSkeleton count={7} />;
  const k = d.kpis;
  return (
    <>
      <div className="acc-kpis acc-kpis--7">
        <KpiTile label="Visitors" icon="globe" value={fmtNum(k.visitors.value)} metric={compare ? k.visitors : undefined} note={`${fmtNum(k.pageViews.value)} page views`} to="/admin/traffic" />
        <KpiTile label="Sign-ups" icon="user" value={fmtNum(k.signups.value)} metric={compare ? k.signups : undefined} to="/admin/users" />
        <KpiTile label="Sign-up rate" icon="trend" value={fmtPer100(k.signups.value, k.visitors.value)} metric={compare ? k.conversionRate : undefined} note="sign-ups per 100 visitors" />
        <KpiTile label="Leads" icon="leads" value={fmtNum(k.leads.value)} metric={compare ? k.leads : undefined} to="/admin/sales/leads" />
        <KpiTile label="Demos booked" icon="calendar" value={fmtNum(k.demos.value)} metric={compare ? k.demos : undefined} to="/admin/demo-requests" />
        <KpiTile label="Paid" icon="check" value={fmtNum(k.paid.value)} metric={compare ? k.paid : undefined} note="first payments" to="/admin/billing" />
        <KpiTile label="Revenue" icon="invoices" value={fmtInrCompact(k.revenueInr.value)} metric={compare ? k.revenueInr : undefined} note="new, ex-GST" />
      </div>
      {d.trackingSince && d.trackingSince.slice(0, 10) > range.from && (
        <p className="acc-footnote">Visitor tracking started on {new Date(d.trackingSince).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}; days before that show sign-ups only.</p>
      )}
      <TrendCard series={d.series} />
      <ChannelInsight rows={d.channels} />
      <ChannelTable rows={d.channels} compare={compare} range={range} limit={6} unattributed={(d as { unattributed?: Unattributed }).unattributed} />
      <div className="acc-grid-2">
        {(() => {
          const ads = d.channels.find((c) => c.channel === 'paid_social');
          return (
            <MetaAdsCard
              meta={command?.metaAds ?? null}
              visitors={ads?.visitors ?? 0}
              signups={ads?.signups ?? 0}
              paid={ads?.paid ?? 0}
              range={range}
              source={`${rangeText(range.from, range.to)} · visits tagged as Meta ads`}
            />
          );
        })()}
        <div className="card acc-tablecard">
          <div className="acc-tablecard-head">
            <div>
              <h3 className="acc-card-title">From first visit to paying</h3>
              <div className="acc-card-note">
                The people who signed up in this period, and what they did since (shares of those sign-ups). Visitors are shown for context.{' '}
                {d.filter.channel ? `Only people from ${channelLabel(d.filter.channel)}.` : 'All channels. Pick one under “Came from” to see its own funnel.'}
              </div>
            </div>
          </div>
          <Funnel steps={d.funnel} compare={compare} />
        </div>
      </div>
    </>
  );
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
        rows={data.rows.map((r) => ({ key: r.channel, label: r.label, value: r.count }))}
      />
    </div>
  );
}

// ---- leads ---------------------------------------------------------------------------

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
      <div className="acc-kpis">
        <KpiTile label="Leads in total" icon="leads" value={fmtNum(l.total)} note={`${fmtNum(l.newLast7Days)} new in 7 days`} to="/admin/sales/leads" />
        <KpiTile label="Open leads" icon="tasks" value={fmtNum(openCount)} note={openValue ? `${fmtInr(openValue)} a month if all pay` : 'not paid or lost yet'} to="/admin/sales" />
        <KpiTile label="Won (paid)" icon="check" value={fmtNum(won?.count ?? 0)} note={`all time${won?.value ? ` · ${fmtInr(won.value)} a month` : ''} (the pipeline board shows the last 30 days)`} to="/admin/sales" />
      </div>
      <div className="acc-grid-2">
        <div className="card acc-tablecard">
          <div className="acc-tablecard-head"><h3 className="acc-card-title">Where leads came from</h3></div>
          <BarList label="Leads by source" empty="No leads yet." format={fmtNum} rows={l.bySource.map((s) => ({ key: s.key, label: s.label, value: s.count }))} />
        </div>
        <div className="card acc-tablecard">
          <div className="acc-tablecard-head"><h3 className="acc-card-title">Pipeline by stage</h3></div>
          <BarList
            label="Leads by stage"
            format={fmtNum}
            rows={l.byStage.map((s) => ({ key: s.key, label: s.label, value: s.count, note: s.value ? `${fmtInr(s.value)} a month` : undefined, to: '/admin/sales' }))}
          />
        </div>
      </div>
    </>
  );
}

// ---- revenue ---------------------------------------------------------------------------

function RevenueBlock({ command, periodRevenue, compare }: {
  command: AdminCommandCenter | undefined;
  periodRevenue: { value: number; previous: number | null } | undefined;
  compare: boolean;
}) {
  const biz = useQuery({ queryKey: ['admin', 'business'], queryFn: () => api.get<AdminBusinessOverview>('/admin/business') });
  const free = command?.buckets.find((b) => b.key === 'free_accounts');
  const paying = biz.data?.planMix.reduce((s, p) => s + p.paidFirms, 0);
  return (
    <>
      <div className="acc-kpis">
        <KpiTile label="Monthly revenue" icon="invoices" value={biz.data ? fmtInr(biz.data.mrrInr) : '…'} note="MRR, paid plans running now" to="/admin/billing" />
        <KpiTile label="Yearly run rate" icon="trend" value={biz.data ? fmtInrCompact(biz.data.arrInr) : '…'} note="ARR = MRR × 12" />
        <KpiTile label="Paying firms" icon="building" value={paying == null ? '…' : fmtNum(paying)} to="/admin/firms" />
        <KpiTile label="Free accounts" icon="handshake" value={free && !free.unavailable ? fmtNum(free.count) : '—'} note="complimentary, ₹0" to="/admin/complimentary" />
        {periodRevenue && (
          <KpiTile label="New revenue" icon="sparkle" value={fmtInrCompact(periodRevenue.value)} metric={compare ? periodRevenue : undefined} note="first payments in period" />
        )}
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
  return (
    <>
      <div className="acc-kpis">
        {k ? (
          <>
            <KpiTile label="Active today" icon="pulse" value={fmtNum(k.dau.value)} metric={compare ? k.dau : undefined} note="on the last day" />
            <KpiTile label="Active this week" icon="user" value={fmtNum(k.wau.value)} metric={compare ? k.wau : undefined} note="last 7 days" />
            <KpiTile label="Active this month" icon="clients" value={fmtNum(k.mau.value)} metric={compare ? k.mau : undefined} note="last 30 days" />
          </>
        ) : (
          <KpiTile label="Active accounts" icon="user" value={s ? fmtNum(s.users.active) : '…'} note={s ? `of ${fmtNum(s.users.total)} accounts` : undefined} to="/admin/users" />
        )}
        <KpiTile label="Firms" icon="building" value={s ? fmtNum(s.firms.total) : '…'} note={s ? `${fmtNum(s.firms.active)} active · ${fmtNum(s.firms.suspended)} suspended` : undefined} to="/admin/firms" />
        <KpiTile label="Matters" icon="cases" value={s ? fmtNum(s.caseCount) : '…'} note="not deleted, real customers' firms" />
      </div>
      {analytics.data && analytics.data.platforms.length > 0 && (
        <div className="card acc-tablecard">
          <div className="acc-tablecard-head">
            <div>
              <h3 className="acc-card-title">Website, Android or iPhone</h3>
              <div className="acc-card-note">Signed-in users in this period, by where they used DifAi.</div>
            </div>
          </div>
          <BarList
            label="Users by platform"
            format={fmtNum}
            rows={analytics.data.platforms.map((p) => ({ key: p.key, label: platformLabel(p.key), value: p.activeUsers, note: `${fmtNum(p.visitors)} visitors` }))}
          />
        </div>
      )}
      <div className="acc-grid-2">
        <AiSpendCard compact />
        <AiTokensCard />
      </div>
      <DraftingQuality />
      <ActivationFunnel />
    </>
  );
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
      <div className="acc-card-note">About {fmtInr(ai.estCostInr)} in AI cost</div>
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

function RecentAudit() {
  const { data, isLoading } = usePlatformStats();
  if (isLoading || !data) return <KpiSkeleton count={1} />;
  return (
    <div className="card acc-tablecard">
      {data.recentAudit.length === 0 ? (
        <div className="acc-empty">No activity yet.</div>
      ) : (
        <div className="acc-tablecard-body">
          <table className="tbl acc-tbl">
            <thead>
              <tr>
                <th scope="col">What</th>
                <th scope="col">When</th>
                <th scope="col">On</th>
                <th scope="col">By</th>
              </tr>
            </thead>
            <tbody>
              {data.recentAudit.map((e) => (
                <tr key={e.id}>
                  <td><span className="badge">{e.action.replace(/[._]/g, ' ')}</span></td>
                  <td className="mono" style={{ fontSize: 12 }}>{new Date(e.createdAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</td>
                  <td className="body-sm">{e.targetType}{e.targetId ? ` · ${e.targetId.slice(0, 8)}` : ''}</td>
                  <td className="body-sm">{e.actorEmail}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
