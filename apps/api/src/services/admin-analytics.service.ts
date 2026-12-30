/**
 * /admin/analytics/overview (build-docs/features/admin-analytics.md): visits,
 * channels, sources, landing pages, devices, sign-ups, leads, demos, first
 * payments and active users for an IST date range, with the previous period.
 *
 * One round of SQL statements run together (visits are aggregated in the
 * database with GROUPING SETS; sign-ups, leads, demos and payments are few and
 * come back as rows), one small lookup of the visits linked to those people,
 * then buildOverview() (pure) puts it together.
 *
 * Left out everywhere: internal / test accounts (one rule for every admin
 * count, lib/internal-accounts.ts: superadmins and their firms, the test email /
 * phone lists, demo firms, firms marked internal). Sign-ups and payments also
 * leave out free-launch firms; sign-ups leave out free accounts given by DifAi
 * (complimentary: they did not come through marketing). "Visitors" are
 * prospects: visits from a browser / app already linked to an existing
 * account are that user's activity (DAU / WAU / MAU), not visitors; and
 * (review round 5) a session that reached a signed-in screen (/app/…) or a
 * staff screen (/sales/…, /admin/…) is an existing user or staff, not a
 * prospect: it is left out of visitors, page views, channel visitors and the
 * sign-up rate, and counted apart as "App use (signed-in screens)".
 */
import type {
  AdminAnalyticsOverview, AnalyticsBreakdownRow, AnalyticsChannelRow, AnalyticsDailyPoint, AnalyticsFunnelStep,
  AnalyticsMetric, AnalyticsPageRow, AnalyticsSourceRow, CameFrom, TrafficChannel, TrafficDevice, TrafficPlatform,
} from '@lexdraft/types';
import { db } from '../db/client';
import { CHANNELS, CHANNEL_LABELS, channelOfCameFrom, sourceName } from '../lib/traffic-channel';
import { cleanPath } from '../lib/track-beacon';
import { storedCameFrom } from '../lib/came-from';
import { addDays, periodOfInstant, type Period } from '../lib/analytics-period';
import { internalDemo, internalFirm, internalLead, internalLists, internalUser, realPlanPayment } from '../lib/internal-accounts';
import { signupsIn } from '../lib/signups';
import { ACTIVITY_TRACKING_SINCE } from '../lib/last-active';

// ---- prospects vs signed-in screens ---------------------------------------------

/** Paths of signed-in screens (the app) and staff screens (sales team, admin). */
export const APP_PATH_RE = '^/app(/|$)';
export const STAFF_PATH_RE = '^/(sales|admin)(/|$)';
export const SIGNED_IN_PATH_RE = '^/(app|sales|admin)(/|$)';

/** A path is a signed-in or staff screen (the same rule as the SQL below, for tests and rows in code). */
export const isSignedInPath = (path: string | null | undefined): boolean => !!path && new RegExp(SIGNED_IN_PATH_RE).test(path);

/** SQL boolean on web_sessions (alias, e.g. 's'): the session landed on or viewed a page matching `re`. */
function sessionReached(sql: Sql, alias: string, re: string) {
  const a = sql(alias);
  return sql`(coalesce(${a}.landing_path, '') ~ ${re} or exists (select 1 from web_events sre
    where sre.sid = ${a}.sid and sre.type = 'page_view' and coalesce(sre.path, '') ~ ${re}))`;
}

/** Pure: WAU / MAU windows (7 / 30 India days ending `to`) that start before activity tracking began
 *  (lib/last-active ACTIVITY_TRACKING_SINCE): their value is partial (review round 5). */
export function activityPartial(to: string, since: string | null | undefined): { wau: boolean; mau: boolean } {
  if (!since) return { wau: false, mau: false };
  return { wau: addDays(to, -6) < since, mau: addDays(to, -29) < since };
}

// ---- raw rows ------------------------------------------------------------------

type Half = 'cur' | 'prev';

/** One GROUPING SETS row of prospect sessions; g* = 1 when that column is NOT grouped. */
export interface SessAggRow {
  period: Half;
  day: string | null; channel: TrafficChannel | null; source: string | null; medium: string | null; campaign: string | null;
  landing_path: string | null; device: TrafficDevice | null; platform: TrafficPlatform | null;
  gd: number; gc: number; gs: number; gl: number; gdev: number; gp: number;
  visitors: number; sessions: number; page_views: number;
}

export interface VisitRow {
  vid: string; channel: TrafficChannel; source: string; medium: string | null; campaign: string | null;
  landing_path: string | null; platform: TrafficPlatform; device: TrafficDevice | null;
}

export type PersonKind = 'signup' | 'lead' | 'demo' | 'paid';
export interface PersonRow {
  kind: PersonKind;
  at: Date;
  cf: CameFrom | null;
  /** crm_leads.source, leads only. */
  leadSource?: string | null;
  /** The lead came through a sign-up or the demo form (so it happened on the website). */
  viaForm?: boolean;
  /** Ex-GST, paid only. */
  revenuePaise?: number;
  /** The sign-up's firm has made a draft. */
  hasDraft?: boolean;
  /** The sign-up booked a demo (same email, or their lead came from the demo form). Sign-ups only. */
  bookedDemo?: boolean;
  /** The sign-up's firm has paid (real money, not a test payment). Sign-ups only. */
  hasPaid?: boolean;
}

export interface OverviewRaw {
  sessions: SessAggRow[];
  pathViews: { path: string; n: number }[];
  signupStarted: { period: Half; n: number }[];
  people: PersonRow[];
  visits: VisitRow[];
  activity: { dau: number; wau: number; mau: number; pdau: number; pwau: number; pmau: number };
  activeByDay: { key: string; n: number }[];
  activeByPlatform: { key: string; n: number }[];
  activeByDevice: { key: string; n: number }[];
  trackingSince: Date | null;
  /** First signed-in day recorded in user_activity_days (activity tracking start). */
  activitySince?: string | null;
  /** Sessions in the current period that reached signed-in app screens / staff screens (review round 5). */
  appUse?: { sessions: number; staffSessions: number };
}

// ---- attribution ---------------------------------------------------------------

export interface Attribution {
  channel: TrafficChannel | null;
  source: string | null;
  medium: string | null;
  campaign: string | null;
  landing: string | null;
  platform: TrafficPlatform | null;
  device: TrafficDevice | null;
}

const LEAD_SOURCE_CHANNEL: Record<string, TrafficChannel> = { WHATSAPP: 'whatsapp', REFERRAL: 'referral' };

/**
 * Where one person came from. The browser's first visit (came_from) decides the
 * channel; the visit linked by came_from.vid fills in what came_from lacks
 * (device, app platform) and decides the channel only when there is no came_from.
 * Leads with neither fall back to the lead's own source (WhatsApp, referral).
 */
export function attribute(p: PersonRow, visit: VisitRow | undefined): Attribution {
  const cf = p.cf ?? null;
  const hasCf = !!cf && Object.keys(cf).some((k) => k !== 'vid');
  if (hasCf) {
    return {
      channel: channelOfCameFrom(cf),
      source: sourceName(cf!),
      medium: cf!.utm_medium ?? null,
      campaign: cf!.utm_campaign ?? null,
      landing: cleanPath(cf!.landing) ?? visit?.landing_path ?? null,
      platform: visit?.platform ?? 'web',
      device: visit?.device ?? null,
    };
  }
  if (visit) {
    return { channel: visit.channel, source: visit.source, medium: visit.medium, campaign: visit.campaign,
      landing: visit.landing_path, platform: visit.platform, device: visit.device };
  }
  const leadChannel = p.kind === 'lead' && p.leadSource ? LEAD_SOURCE_CHANNEL[p.leadSource] ?? null : null;
  const web = p.kind === 'signup' || p.kind === 'demo' || p.kind === 'paid' || !!p.viaForm;
  return {
    channel: leadChannel,
    source: leadChannel ? (leadChannel === 'whatsapp' ? 'whatsapp' : 'referral') : null,
    medium: null, campaign: null, landing: null,
    platform: web ? 'web' : null,
    device: null,
  };
}

// ---- build ---------------------------------------------------------------------

const metric = (value: number, previous: number | null): AnalyticsMetric => ({ value, previous });
const rate = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 10_000) / 10_000 : 0);
const rupees = (paise: number) => Math.round(paise / 100);

export function buildOverview(p: Period, raw: OverviewRaw): AdminAnalyticsOverview {
  const f = p.filter;
  const compare = f.compare === 'previous';
  // Visits of the comparison period are unknown when it ended before tracking began.
  const prevTracked = compare && !!raw.trackingSince && !!p.prevTo && raw.trackingSince.getTime() < p.curStart.getTime();

  // Sessions: pick rows by which columns are grouped.
  const rows = (half: Half, pick: (r: SessAggRow) => boolean) => raw.sessions.filter((r) => r.period === half && pick(r));
  const totalRow = (half: Half) => rows(half, (r) => r.gd + r.gc + r.gl + r.gdev + r.gp === 5)[0];
  const byDay = rows('cur', (r) => r.gd === 0);
  const byChannel = (half: Half) => rows(half, (r) => r.gc === 0 && r.gs === 1);
  const bySource = rows('cur', (r) => r.gs === 0);
  const byLanding = rows('cur', (r) => r.gl === 0);
  const byDevice = rows('cur', (r) => r.gdev === 0);
  const byPlatform = rows('cur', (r) => r.gp === 0);
  const cur = totalRow('cur');
  const prev = totalRow('prev');

  // People: attribute, then keep those matching the filter.
  const visitByVid = new Map(raw.visits.map((v) => [v.vid, v]));
  const people = raw.people.map((row) => {
    const vid = row.cf?.vid;
    return { row, half: periodOfInstant(p, row.at), a: attribute(row, vid ? visitByVid.get(vid) : undefined) };
  }).filter((x) => x.half && (!f.channel || x.a.channel === f.channel)
    && (!f.platform || x.a.platform === f.platform) && (!f.device || x.a.device === f.device));
  const count = (half: Half, kind: PersonKind, pred: (x: (typeof people)[number]) => boolean = () => true) =>
    people.filter((x) => x.half === half && x.row.kind === kind && pred(x)).length;
  const revenue = (half: Half, pred: (x: (typeof people)[number]) => boolean = () => true) =>
    rupees(people.filter((x) => x.half === half && x.row.kind === 'paid' && pred(x)).reduce((n, x) => n + (x.row.revenuePaise ?? 0), 0));
  const pc = (kind: PersonKind) => metric(count('cur', kind), compare ? count('prev', kind) : null);

  const visitors = cur?.visitors ?? 0;
  const prevVisitors = prevTracked ? prev?.visitors ?? 0 : null;
  // Sign-up rate: only sign-ups whose browser was tracked as a visitor (came_from.vid
  // matches a tracked visit) over visitors; unknown when the period starts before tracking.
  const tracked = (x: (typeof people)[number]) => !!x.row.cf?.vid && visitByVid.has(x.row.cf.vid);
  const signupRateKnown = !!raw.trackingSince && raw.trackingSince.getTime() <= p.curStart.getTime();
  const trackedSignups = count('cur', 'signup', tracked);
  const prevTrackedSignups = prevTracked ? count('prev', 'signup', tracked) : null;

  const kpis: AdminAnalyticsOverview['kpis'] = {
    visitors: metric(visitors, prevVisitors),
    sessions: metric(cur?.sessions ?? 0, prevTracked ? prev?.sessions ?? 0 : null),
    pageViews: metric(cur?.page_views ?? 0, prevTracked ? prev?.page_views ?? 0 : null),
    signups: pc('signup'),
    leads: pc('lead'),
    demos: pc('demo'),
    paid: pc('paid'),
    revenueInr: metric(revenue('cur'), compare ? revenue('prev') : null),
    conversionRate: metric(rate(trackedSignups, visitors), prevVisitors != null && prevTrackedSignups != null ? rate(prevTrackedSignups, prevVisitors) : null),
    trackedSignups: metric(trackedSignups, prevTrackedSignups),
    dau: metric(raw.activity.dau, compare ? raw.activity.pdau : null),
    wau: metric(raw.activity.wau, compare ? raw.activity.pwau : null),
    mau: metric(raw.activity.mau, compare ? raw.activity.pmau : null),
  };

  // Daily series (current period, every day present).
  const dayOf = (x: { row: PersonRow }) => new Date(x.row.at.getTime() + 330 * 60_000).toISOString().slice(0, 10);
  const series: AnalyticsDailyPoint[] = p.dates.map((date) => {
    const s = byDay.find((r) => r.day === date);
    const on = (kind: PersonKind) => people.filter((x) => x.half === 'cur' && x.row.kind === kind && dayOf(x) === date).length;
    return {
      date,
      visitors: s?.visitors ?? 0, sessions: s?.sessions ?? 0, pageViews: s?.page_views ?? 0,
      signups: on('signup'), leads: on('lead'), demos: on('demo'), paid: on('paid'),
      activeUsers: raw.activeByDay.find((r) => r.key === date)?.n ?? 0,
    };
  });

  // Channels.
  const channels: AnalyticsChannelRow[] = CHANNELS.map((channel) => {
    const v = byChannel('cur').find((r) => r.channel === channel);
    const pv = byChannel('prev').find((r) => r.channel === channel);
    const is = (x: (typeof people)[number]) => x.a.channel === channel;
    const su = count('cur', 'signup', is);
    const tsu = count('cur', 'signup', (x) => is(x) && tracked(x));
    return {
      channel, label: CHANNEL_LABELS[channel],
      visitors: v?.visitors ?? 0, sessions: v?.sessions ?? 0,
      signups: su, leads: count('cur', 'lead', is), demos: count('cur', 'demo', is), paid: count('cur', 'paid', is),
      revenueInr: revenue('cur', is),
      conversionRate: rate(tsu, v?.visitors ?? 0),
      trackedSignups: tsu,
      previousVisitors: prevTracked ? pv?.visitors ?? 0 : null,
      previousSignups: compare ? count('prev', 'signup', is) : null,
    };
  }).filter((r) => r.visitors || r.sessions || r.signups || r.leads || r.demos || r.paid || r.previousVisitors || r.previousSignups)
    .sort((a, b) => b.visitors - a.visitors || b.signups - a.signups || b.leads - a.leads);

  // Sources: visits by utm / referrer source, people matched on the same key.
  const key = (c: string | null, s: string | null, m: string | null, k: string | null) => `${c}|${s}|${m ?? ''}|${k ?? ''}`;
  const sources = new Map<string, AnalyticsSourceRow>();
  const sourceRow = (c: TrafficChannel, s: string, m: string | null, k: string | null) => {
    const id = key(c, s, m, k);
    let r = sources.get(id);
    if (!r) { r = { channel: c, source: s, medium: m, campaign: k, visitors: 0, signups: 0, leads: 0, paid: 0 }; sources.set(id, r); }
    return r;
  };
  for (const r of bySource) if (r.channel && r.source) sourceRow(r.channel, r.source, r.medium, r.campaign).visitors += r.visitors;
  for (const x of people) {
    if (x.half !== 'cur' || !x.a.channel || x.row.kind === 'demo') continue;
    const r = sourceRow(x.a.channel, x.a.source ?? '(unknown)', x.a.medium, x.a.campaign);
    if (x.row.kind === 'signup') r.signups++; else if (x.row.kind === 'lead') r.leads++; else r.paid++;
  }
  const sourceList = [...sources.values()]
    .sort((a, b) => b.visitors - a.visitors || b.signups - a.signups || b.leads - a.leads || b.paid - a.paid).slice(0, 50);

  // Landing pages.
  const pages = new Map<string, AnalyticsPageRow>();
  const pageRow = (path: string) => {
    let r = pages.get(path);
    if (!r) { r = { path, entrances: 0, pageViews: 0, signups: 0 }; pages.set(path, r); }
    return r;
  };
  for (const r of byLanding) if (r.landing_path) pageRow(r.landing_path).entrances += r.visitors;
  for (const x of people) if (x.half === 'cur' && x.row.kind === 'signup' && x.a.landing) pageRow(x.a.landing).signups++;
  for (const r of raw.pathViews) if (pages.has(r.path)) pageRow(r.path).pageViews += r.n;
  const landingPages = [...pages.values()].sort((a, b) => b.entrances - a.entrances || b.signups - a.signups).slice(0, 50);

  const devices: AnalyticsBreakdownRow[] = (['mobile', 'tablet', 'desktop'] as const).map((d) => ({
    key: d, visitors: byDevice.find((r) => r.device === d)?.visitors ?? 0, activeUsers: raw.activeByDevice.find((r) => r.key === d)?.n ?? 0,
  })).filter((r) => r.visitors || r.activeUsers);
  const platforms: AnalyticsBreakdownRow[] = (['web', 'android', 'ios'] as const).map((k) => ({
    key: k, visitors: byPlatform.find((r) => r.platform === k)?.visitors ?? 0, activeUsers: raw.activeByPlatform.find((r) => r.key === k)?.n ?? 0,
  })).filter((r) => r.visitors || r.activeUsers);

  const started = (half: Half) => raw.signupStarted.find((r) => r.period === half)?.n ?? 0;
  const funnel = buildFunnel({
    visitors, prevVisitors, started: started('cur'), prevStarted: prevTracked ? started('prev') : null,
    cohort: (half) => people.filter((x) => x.half === half && x.row.kind === 'signup').map((x) => x.row),
    compare,
  });

  const unknown = (kind: PersonKind) => count('cur', kind, (x) => !x.a.channel);
  return {
    filter: f,
    trackingSince: raw.trackingSince ? raw.trackingSince.toISOString() : null,
    signupRateKnown,
    activityTrackingSince: raw.activitySince ?? null,
    activityPartial: activityPartial(f.to, raw.activitySince),
    appUse: raw.appUse ?? { sessions: 0, staffSessions: 0 },
    kpis, series, channels, sources: sourceList, landingPages, devices, platforms, funnel,
    unattributed: { signups: unknown('signup'), leads: unknown('lead'), demos: unknown('demo'), paid: unknown('paid'),
      revenueInr: revenue('cur', (x) => !x.a.channel) },
  };
}

/**
 * Visit → paying, as ONE group of people: those who signed up in the period,
 * and how many of them booked a demo, paid and made a first AI draft (each a
 * share of the sign-ups, so never above 100%). Visitors and "opened sign-up"
 * are different people (prospect browsers), so they come first as context
 * numbers (`context: true`), not as steps of the same funnel.
 */
export function buildFunnel(i: {
  visitors: number; prevVisitors: number | null; started: number; prevStarted: number | null;
  cohort: (half: Half) => PersonRow[]; compare: boolean;
}): AnalyticsFunnelStep[] {
  const cur = i.cohort('cur');
  const prev = i.compare ? i.cohort('prev') : null;
  const n = (rows: PersonRow[] | null, pred: (r: PersonRow) => boolean) => (rows ? rows.filter(pred).length : null);
  return [
    { key: 'visited', label: 'Visitors', count: i.visitors, previous: i.prevVisitors, context: true },
    { key: 'signup_started', label: 'Opened the sign-up page', count: i.started, previous: i.prevStarted, context: true },
    { key: 'signed_up', label: 'Signed up in this period', count: cur.length, previous: prev ? prev.length : null },
    { key: 'demo_booked', label: 'Of them, booked a demo', count: n(cur, (r) => !!r.bookedDemo)!, previous: n(prev, (r) => !!r.bookedDemo),
      note: 'Same email on a demo booking, or their lead came from the demo form, at any time. "Demo bookings" (Traffic) counts every booking in the period, sign-up or not.' },
    { key: 'paid', label: 'Of them, paid', count: n(cur, (r) => !!r.hasPaid)!, previous: n(prev, (r) => !!r.hasPaid) },
    { key: 'first_draft', label: 'Of them, made a first AI draft', count: n(cur, (r) => !!r.hasDraft)!, previous: n(prev, (r) => !!r.hasDraft) },
  ];
}

// ---- database ------------------------------------------------------------------

type Sql = NonNullable<ReturnType<typeof db>>;


async function loadRaw(sql: Sql, p: Period): Promise<OverviewRaw> {
  const f = p.filter;
  const lists = internalLists();
  const internal = (alias: string) => internalUser(sql, alias, lists);
  const sFilter = (alias: string) => {
    const a = sql(alias);
    return sql`${f.channel ? sql`and ${a}.channel = ${f.channel}` : sql``}
      ${f.platform ? sql`and ${a}.platform = ${f.platform}` : sql``}
      ${f.device ? sql`and ${a}.device = ${f.device}` : sql``}`;
  };
  // Prospect sessions: not from a browser / app already linked to an internal
  // user or to an account made before the visit, and (review round 5) not a
  // session that reached a signed-in or staff screen (/app, /sales, /admin).
  const prospects = sql`
    select s.sid, s.vid, s.channel, s.source, s.medium, s.campaign, s.landing_path, s.platform, s.device, s.page_views,
           case when s.started_at >= ${p.curStart} then 'cur' else 'prev' end as period,
           to_char(s.started_at at time zone 'Asia/Kolkata', 'YYYY-MM-DD') as day
    from web_sessions s
    where s.started_at >= ${p.start} and s.started_at < ${p.end} ${sFilter('s')}
      and not exists (select 1 from web_sessions s2 join users u2 on u2.id = s2.user_id
                      where s2.vid = s.vid and (${internal('u2')} or u2.created_at < s.started_at - interval '1 minute'))
      -- The browser / app device (vid), not just this session: once a device has reached a signed-in or
      -- staff screen it is an existing user or staff member, not a prospect (round 5b). Only from that
      -- session onward (round 5d): the visits before someone signed up (the ad visit) still count.
      -- Website sessions only (round 5d): opening the iOS / Android app is app use, not a website visit
      -- (app copies do not link their sessions to the account yet, so they cannot be told apart).
      and s.platform = 'web'
      and not exists (select 1 from web_sessions s3 where s3.vid = s.vid and s3.started_at <= s.started_at
                      and ${sessionReached(sql, 's3', SIGNED_IN_PATH_RE)})`;
  const platformA = f.platform ? sql`and a.platform = ${f.platform}` : sql``;
  // Active users: signed-in days (user_activity_days only started on 29 Dec 2026)
  // plus every India day someone used AI (ai_token_usage), so earlier days are not 0.
  // AI rows have no platform: with a platform filter only the signed-in days count.
  const activeDays = (fromDay: string, toDay: string) => sql`
    select a.user_id, a.day, a.platform from user_activity_days a
      where a.day >= ${fromDay}::date - 1 and a.day <= ${toDay}::date
    union
    select t.user_id, (t.created_at at time zone 'Asia/Kolkata')::date as day, null as platform from ai_token_usage t
      where t.user_id is not null and t.created_at >= (${fromDay}::date - 1)::timestamp at time zone 'Asia/Kolkata'
        and t.created_at < (${toDay}::date + 1)::timestamp at time zone 'Asia/Kolkata'`;
  const lastDay = f.to;
  const prevLast = p.prevTo ?? f.to;
  const firstActDay = addDays(prevLast < lastDay ? prevLast : lastDay, -30);

  const [sessions, eventRows, signups, leads, demos, paid, windows, active, since, appUse] = await Promise.all([
    sql<SessAggRow[]>`
      with s as (${prospects})
      select period, day, channel, source, medium, campaign, landing_path, device, platform,
             grouping(day)::int as gd, grouping(channel)::int as gc, grouping(source)::int as gs,
             grouping(landing_path)::int as gl, grouping(device)::int as gdev, grouping(platform)::int as gp,
             count(distinct vid)::int as visitors, count(*)::int as sessions, coalesce(sum(page_views), 0)::int as page_views
      from s
      group by grouping sets ((period), (period, day), (period, channel), (period, channel, source, medium, campaign),
                              (period, landing_path), (period, device), (period, platform))`,
    sql<{ kind: 'path' | 'started'; key: string; n: number }[]>`
      with s as (${prospects})
      (select 'path' as kind, e.path as key, count(*)::int as n
         from web_events e join s on s.sid = e.sid
         where s.period = 'cur' and e.type = 'page_view' and e.path is not null
         group by e.path order by n desc limit 500)
      union all
      (select 'started' as kind, s.period as key, count(distinct e.vid)::int as n
         from web_events e join s on s.sid = e.sid
         where e.type = 'signup_started' group by s.period)`,
    sql<{ at: Date; cf: CameFrom | null; has_draft: boolean; booked_demo: boolean; has_paid: boolean }[]>`
      select u.created_at as at, u.came_from as cf,
             -- First AI drafting call (drafts rows are not a reliable signal: 0 in production).
             (exists (select 1 from ai_token_usage t where t.firm_id = u.firm_id and t.feature = 'drafting')
              or exists (select 1 from drafts d where d.firm_id = u.firm_id)) as has_draft,
             (exists (select 1 from demo_requests d where lower(d.email) = lower(u.email))
              or exists (select 1 from crm_leads dl where dl.user_id = u.id and dl.demo_request_id is not null)) as booked_demo,
             exists (select 1 from billing_events e where e.firm_id = u.firm_id and ${realPlanPayment(sql, 'e', 'f', lists)}) as has_paid
      -- The one sign-up set (lib/signups): the founder of a real firm, not made by DifAi.
      from (${signupsIn(sql, p.start, p.end, lists)}) s
      join users u on u.id = s.user_id join firms f on f.id = s.firm_id`,
    sql<{ at: Date; source: string; cf: CameFrom | null; via_form: boolean }[]>`
      select l.created_at as at, l.source, coalesce(lu.came_from, d.came_from) as cf,
             (lu.id is not null or d.id is not null) as via_form
      from crm_leads l
      left join users lu on lu.id = l.user_id
      left join demo_requests d on d.id = l.demo_request_id
      where l.created_at >= ${p.start} and l.created_at < ${p.end}
        and not ${internalLead(sql, 'l', lists)}`,
    sql<{ at: Date; cf: CameFrom | null }[]>`
      select d.submitted_at as at, d.came_from as cf from demo_requests d
      where d.submitted_at >= ${p.start} and d.submitted_at < ${p.end}
        and not ${internalDemo(sql, 'd', lists)}`,
    sql<{ at: Date; cf: CameFrom | null; taxable_paise: string | number | null }[]>`
      with fp as (
        select distinct on (e.firm_id) e.firm_id, e.created_at, e.amount_paise, e.amount_inr, e.provider_ref
        from billing_events e join firms f on f.id = e.firm_id
        where ${realPlanPayment(sql, 'e', 'f', lists)}
        order by e.firm_id, e.created_at
      )
      select fp.created_at as at, ou.came_from as cf,
             coalesce(si.taxable_paise, round(coalesce(fp.amount_paise, fp.amount_inr * 100) / 1.18)) as taxable_paise
      from fp
      join firms f on f.id = fp.firm_id
      left join subscription_invoices si on si.razorpay_payment_id = fp.provider_ref
      left join lateral (select u.came_from from users u where u.firm_id = f.id order by u.created_at limit 1) ou on true
      where fp.created_at >= ${p.start} and fp.created_at < ${p.end}
        and not coalesce(f.free_plan, false) and not ${internalFirm(sql, 'f', lists)}`,
    sql<OverviewRaw['activity'][]>`
      with a as (${activeDays(firstActDay, lastDay)})
      select count(distinct a.user_id) filter (where a.day = ${lastDay}::date)::int as dau,
             count(distinct a.user_id) filter (where a.day > ${lastDay}::date - 7 and a.day <= ${lastDay}::date)::int as wau,
             count(distinct a.user_id) filter (where a.day > ${lastDay}::date - 30 and a.day <= ${lastDay}::date)::int as mau,
             count(distinct a.user_id) filter (where a.day = ${prevLast}::date)::int as pdau,
             count(distinct a.user_id) filter (where a.day > ${prevLast}::date - 7 and a.day <= ${prevLast}::date)::int as pwau,
             count(distinct a.user_id) filter (where a.day > ${prevLast}::date - 30 and a.day <= ${prevLast}::date)::int as pmau
      from a join users u on u.id = a.user_id
      where a.day > ${firstActDay}::date and a.day <= ${lastDay}::date and not ${internal('u')} ${platformA}`,
    sql<{ kind: 'day' | 'platform' | 'device'; key: string; n: number }[]>`
      select 'day' as kind, to_char(a.day, 'YYYY-MM-DD') as key, count(distinct a.user_id)::int as n
        from (${activeDays(f.from, lastDay)}) a join users u on u.id = a.user_id
        where a.day >= ${f.from}::date and a.day <= ${lastDay}::date and not ${internal('u')} ${platformA}
        group by a.day
      union all
      select 'platform', a.platform, count(distinct a.user_id)::int
        from user_activity_days a join users u on u.id = a.user_id
        where a.day >= ${f.from}::date and a.day <= ${lastDay}::date and not ${internal('u')} ${platformA}
        group by a.platform
      union all
      select 'device', s.device, count(distinct s.user_id)::int
        from web_sessions s join users u on u.id = s.user_id
        where s.started_at >= ${p.curStart} and s.started_at < ${p.end} and s.device is not null
          and not ${internal('u')} ${f.platform ? sql`and s.platform = ${f.platform}` : sql``} ${f.device ? sql`and s.device = ${f.device}` : sql``}
        group by s.device`,
    sql<{ t: Date | null }[]>`select (select min(started_at) from web_sessions) as t`,
    // "App use (signed-in screens)": sessions of the current period that reached the app (internal
    // users' sessions left out) and, apart, staff screens (sales team / admin).
    sql<{ sessions: number; staff_sessions: number }[]>`
      select (count(*) filter (where ${sessionReached(sql, 's', APP_PATH_RE)}
                and not exists (select 1 from users au where au.id = s.user_id and ${internal('au')})))::int as sessions,
             (count(*) filter (where ${sessionReached(sql, 's', STAFF_PATH_RE)}))::int as staff_sessions
      from web_sessions s
      where s.started_at >= ${p.curStart} and s.started_at < ${p.end} ${sFilter('s')}`,
  ]);

  const people: PersonRow[] = [
    // storedCameFrom: rows from before 0142 may still hold a JSON string.
    ...signups.map((r): PersonRow => ({ kind: 'signup', at: r.at, cf: storedCameFrom(r.cf), hasDraft: r.has_draft, bookedDemo: r.booked_demo, hasPaid: r.has_paid })),
    ...leads.map((r): PersonRow => ({ kind: 'lead', at: r.at, cf: storedCameFrom(r.cf), leadSource: r.source, viaForm: r.via_form })),
    ...demos.map((r): PersonRow => ({ kind: 'demo', at: r.at, cf: storedCameFrom(r.cf) })),
    ...paid.map((r): PersonRow => ({ kind: 'paid', at: r.at, cf: storedCameFrom(r.cf), revenuePaise: Number(r.taxable_paise ?? 0) })),
  ];
  const vids = [...new Set(people.map((x) => x.cf?.vid).filter((v): v is string => !!v))];
  // Each person's first recorded visit (first touch, like came_from).
  const visits = vids.length ? await sql<VisitRow[]>`
    select distinct on (vid) vid, channel, source, medium, campaign, landing_path, platform, device
    from web_sessions where vid = any(${vids}::text[]) order by vid, started_at` : [];

  return {
    sessions,
    pathViews: eventRows.filter((r) => r.kind === 'path').map((r) => ({ path: r.key, n: r.n })),
    signupStarted: eventRows.filter((r) => r.kind === 'started').map((r) => ({ period: r.key as Half, n: r.n })),
    people,
    visits,
    activity: windows[0] ?? { dau: 0, wau: 0, mau: 0, pdau: 0, pwau: 0, pmau: 0 },
    activeByDay: active.filter((r) => r.kind === 'day'),
    activeByPlatform: active.filter((r) => r.kind === 'platform'),
    activeByDevice: active.filter((r) => r.kind === 'device'),
    trackingSince: since[0]?.t ?? null,
    // One date everywhere (lib/last-active): an earlier user_activity_days row is test / seed data.
    activitySince: ACTIVITY_TRACKING_SINCE,
    appUse: { sessions: Number(appUse[0]?.sessions ?? 0), staffSessions: Number(appUse[0]?.staff_sessions ?? 0) },
  };
}

const EMPTY_RAW: OverviewRaw = {
  sessions: [], pathViews: [], signupStarted: [], people: [], visits: [],
  activity: { dau: 0, wau: 0, mau: 0, pdau: 0, pwau: 0, pmau: 0 },
  activeByDay: [], activeByPlatform: [], activeByDevice: [], trackingSince: null,
};

export const adminAnalyticsService = {
  async overview(p: Period): Promise<AdminAnalyticsOverview> {
    const sql = db();
    return buildOverview(p, sql ? await loadRaw(sql, p) : EMPTY_RAW);
  },
};
