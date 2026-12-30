import { FilterBar } from '../analytics/FilterBar';
import { useFilterState } from '../analytics/useFilterState';
import { isNotReady, useAnalyticsOverview, useCommandCenter } from '../analytics/queries';
import { ChannelInsight } from '../analytics/Insight';
import { MetaAdsCard } from '../analytics/MetaAdsCard';
import { KpiSkeleton, KpiTile, LoadFailed, NotReady, Section } from '../analytics/parts';
import { TrendCard } from '../analytics/TrendCard';
import { BreakdownTable, ChannelTable, LandingPagesTable, SourcesTable, type Unattributed } from '../analytics/tables';
import { Funnel } from '../analytics/Funnel';
import { deviceLabel, platformLabel } from '../analytics/channels';
import { appUseText, fmtNum, fmtPct, signupRateText, trackingStartedNote } from '../analytics/format';
import { rangeText } from '../analytics/filters';

/**
 * Traffic & sources (/admin/traffic): every visit to difai.in and the apps,
 * where it came from, what people looked at first and how far they got.
 * Same filters as the Overview (kept in the URL), CSV on every table.
 */
export function TrafficView() {
  const { state, query, setState } = useFilterState();
  const q = useAnalyticsOverview(query);
  const command = useCommandCenter();
  const d = q.data;
  const ads = d?.channels.find((c) => c.channel === 'paid_social');
  const range = { from: state.from, to: state.to };

  return (
    <div className="acc-page">
      <header className="acc-page-head">
        <div className="eyebrow">Acquisition</div>
        <h1 className="heading-xl">Traffic &amp; sources</h1>
        <p className="acc-page-desc">
          Where every visitor came from (Google, Instagram and Facebook ads, WhatsApp, referrals, ChatGPT…), the first page they saw and whether they signed up and paid. Counted by DifAi itself, so there is no need to open Google Analytics or Clarity.
        </p>
      </header>

      <div className="acc-sticky-filters">
        <FilterBar state={state} onChange={setState} />
      </div>

      {isNotReady(q.error) ? <NotReady /> : q.isError ? <LoadFailed what="traffic" onRetry={() => void q.refetch()} /> : !d ? <KpiSkeleton count={5} /> : (
        <>
          <Section id="tr-sum" title="Summary" description={<>For <strong>{rangeText(state.from, state.to)}</strong>{state.compare ? ', compared with the same number of days before' : ''}.</>}>
            <div className="acc-kpis">
              <KpiTile label="Visitors" icon="globe" value={fmtNum(d.kpis.visitors.value)} metric={state.compare ? d.kpis.visitors : undefined} note="different people, prospects only" />
              <KpiTile label="Visits" icon="pulse" value={fmtNum(d.kpis.sessions.value)} metric={state.compare ? d.kpis.sessions : undefined} note="a visit ends after 30 min idle" />
              <KpiTile label="Page views" icon="eye" value={fmtNum(d.kpis.pageViews.value)} metric={state.compare ? d.kpis.pageViews : undefined} />
              <KpiTile label="Sign-ups" icon="user" value={fmtNum(d.kpis.signups.value)} metric={state.compare ? d.kpis.signups : undefined} />
              <KpiTile
                label="Sign-up rate"
                icon="trend"
                value={signupRateText(d.kpis.trackedSignups?.value ?? d.kpis.signups.value, d.kpis.visitors.value, d.signupRateKnown)}
                metric={state.compare && d.signupRateKnown !== false ? d.kpis.conversionRate : undefined}
                note={d.signupRateKnown === false ? `not known for this period: ${trackingStartedNote(d.trackingSince) ?? 'visit tracking started later'}` : 'sign-ups from a tracked visit, per 100 visitors'}
              />
            </div>
            {/* Review round 5: sessions on signed-in or staff screens are existing users / staff, not prospects. */}
            <p className="acc-card-note" role="note" style={{ margin: 0 }}>
              Visitors, visits and page views count website prospects only: opening the iOS / Android app, visits from an existing account’s
              browser, and visits on or after a device reached signed-in screens (the app) or staff screens (sales, admin) are left out.
              A visit before someone signed up still counts.
              {d.appUse ? <> {appUseText(d.appUse)}.</> : null}
            </p>
            <TrendCard series={d.series} metrics={['visitors', 'pageViews', 'signups', 'leads', 'paid']} />
          </Section>

          <Section id="tr-ch" title="Channels" description="Each visit counted once, in the channel that brought it.">
            <ChannelInsight rows={d.channels} rateKnown={d.signupRateKnown !== false} />
            <ChannelTable rows={d.channels} compare={state.compare} range={range} full unattributed={(d as { unattributed?: Unattributed }).unattributed}
              rateKnown={d.signupRateKnown !== false} rateNote={trackingStartedNote(d.trackingSince)} />
            <MetaAdsCard
              meta={command.data?.metaAds ?? null}
              visitors={ads?.visitors ?? 0}
              signups={ads?.signups ?? 0}
              paid={ads?.paid ?? 0}
              range={range}
              source={`${rangeText(range.from, range.to)} · visits tagged as Meta ads`}
            />
          </Section>

          <Section id="tr-src" title="Sources, campaigns and pages">
            <SourcesTable rows={d.sources} range={range} />
            <LandingPagesTable rows={d.landingPages} range={range} />
          </Section>

          <Section id="tr-dev" title="Devices and platforms" description="Phone, tablet or computer, and website or app.">
            <div className="acc-grid-2">
              <BreakdownTable title="Platform" rows={d.platforms} label={platformLabel} range={range} file="platforms" />
              <BreakdownTable title="Device" rows={d.devices} label={deviceLabel} range={range} file="devices" />
            </div>
          </Section>

          <Section id="tr-fun" title="From first visit to first draft" description="The people who signed up in this period and what they did since, as shares of those sign-ups. Visitors are context: different people.">
            <div className="card acc-tablecard"><Funnel steps={d.funnel} compare={state.compare} rateKnown={d.signupRateKnown !== false} trackedSignups={d.kpis.trackedSignups?.value} trackingSince={d.trackingSince} /></div>
          </Section>
        </>
      )}
    </div>
  );
}
