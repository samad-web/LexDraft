/**
 * First-party traffic + activity analytics for the platform admin
 * (build-docs/features/admin-analytics.md). Replaces looking things up in
 * GA4 / Clarity: every visit, where it came from, and who is active now.
 *
 * Contract shared by the API (routes/admin-analytics.routes.ts) and the
 * admin web (admin/analytics/*). Change both sides together.
 */

/** How a visit reached DifAi. Decided once per session from utm tags, click ids and the referrer. */
export type TrafficChannel =
  | 'organic_search'   // Google / Bing / DuckDuckGo without ad tags
  | 'paid_search'      // gclid, or utm_medium cpc/ppc/paid with a search source
  | 'paid_social'      // Meta (Instagram / Facebook) ads: fbclid with utm, or utm_medium paid/cpc/ads on a social source
  | 'organic_social'   // Instagram, Facebook, LinkedIn, X, YouTube without ad tags
  | 'whatsapp'         // utm_source=whatsapp, wa.me / whatsapp.com referrer, our follow-up message links
  | 'email'            // utm_medium=email, mail clients
  | 'ai_assistant'     // ChatGPT, Perplexity, Gemini, Claude, Copilot
  | 'referral'         // another website, or ?ref= a colleague's link
  | 'direct'           // typed, bookmark, no referrer
  | 'app';             // opened inside the Android / iOS app

export type TrafficPlatform = 'web' | 'android' | 'ios';
export type TrafficDevice = 'mobile' | 'tablet' | 'desktop';

/** Query for every /admin/analytics/* call. Dates are YYYY-MM-DD in Asia/Kolkata, both inclusive. */
export interface AnalyticsFilter {
  from: string;
  to: string;
  /** 'previous' = the same number of days just before `from`. */
  compare?: 'previous' | 'none';
  channel?: TrafficChannel;
  platform?: TrafficPlatform;
  device?: TrafficDevice;
}

/** A number with the comparison period's value (null when compare = none or no data then). */
export interface AnalyticsMetric {
  value: number;
  previous: number | null;
}

export interface AnalyticsDailyPoint {
  date: string;          // YYYY-MM-DD (IST)
  visitors: number;      // distinct anonymous visitor ids
  sessions: number;
  pageViews: number;
  signups: number;
  leads: number;
  demos: number;
  paid: number;          // first successful payments that day
  activeUsers: number;   // signed-in users active that day
}

export interface AnalyticsChannelRow {
  channel: TrafficChannel;
  label: string;
  visitors: number;
  sessions: number;
  signups: number;
  leads: number;
  demos: number;
  paid: number;
  revenueInr: number;    // ex-GST, first payments of users from this channel in the period
  /** Tracked sign-ups / visitors, 0..1 (0 when no visitors). Only sign-ups whose browser
   *  was tracked as a visitor count, so it never mixes people visits could not see. */
  conversionRate: number;
  /** Sign-ups in this channel that came from a tracked visit (the rate's top). Optional for older API builds. */
  trackedSignups?: number;
  previousVisitors: number | null;
  previousSignups: number | null;
}

/** One utm/referrer source inside a channel, e.g. instagram / paid / dec-awareness. */
export interface AnalyticsSourceRow {
  channel: TrafficChannel;
  source: string;        // 'google', 'instagram', 'wa', 'chatgpt.com', '(direct)'
  medium: string | null;
  campaign: string | null;
  visitors: number;
  signups: number;
  leads: number;
  paid: number;
}

export interface AnalyticsPageRow {
  path: string;
  /** Visitors whose session started on this page. */
  entrances: number;
  pageViews: number;
  signups: number;       // sessions that started here and ended in a sign-up
}

export interface AnalyticsBreakdownRow {
  key: string;           // device / platform / city name
  visitors: number;
  activeUsers: number;
}

/** Visit → paying for the filtered period. `context` rows (visitors, opened
 *  sign-up) are prospect browsers, shown as context numbers; the other rows
 *  are ONE group of people: those who signed up in the period, then how many
 *  of them booked a demo / paid / made a first AI draft (shares of sign-ups). */
export interface AnalyticsFunnelStep {
  key: 'visited' | 'signup_started' | 'signed_up' | 'demo_booked' | 'paid' | 'first_draft';
  label: string;
  count: number;
  previous: number | null;
  /** A context number (different people from the sign-up cohort), not a funnel step. Optional for older API builds. */
  context?: boolean;
  /** One line under the step saying what it counts (review round 5: "booked a demo" vs "Demo bookings"). */
  note?: string;
}

export interface AdminAnalyticsOverview {
  filter: Required<Pick<AnalyticsFilter, 'from' | 'to' | 'compare'>> & Omit<AnalyticsFilter, 'from' | 'to' | 'compare'>;
  /** When page-view tracking started; visits before this are unknown (sign-ups still have came_from). */
  trackingSince: string | null;
  /** False when the period starts before trackingSince: then a sign-up rate means nothing
   *  (show "—", "visit tracking started …"). Optional for older API builds. */
  signupRateKnown?: boolean;
  /** "Active users" counts signed-in days (user_activity_days, from 29 Dec 2026) and,
   *  for every day, people who used AI that India day. Optional for older API builds. */
  activityTrackingSince?: string | null;
  /** Review round 5: the WAU / MAU window (7 / 30 India days ending `to`) starts before activity
   *  tracking began, so the value is partial ("partial: tracking since 29 Dec"). Optional for older API builds. */
  activityPartial?: { wau: boolean; mau: boolean };
  /** Review round 5: sessions in the period that reached signed-in app screens (/app/…; internal users
   *  left out) and staff screens (/sales/…, /admin/…). They are not prospects: left out of visitors,
   *  page views, channel visitors and the sign-up rate. Optional for older API builds. */
  appUse?: { sessions: number; staffSessions: number };
  kpis: {
    visitors: AnalyticsMetric;
    sessions: AnalyticsMetric;
    pageViews: AnalyticsMetric;
    signups: AnalyticsMetric;
    leads: AnalyticsMetric;
    demos: AnalyticsMetric;
    paid: AnalyticsMetric;
    revenueInr: AnalyticsMetric;
    /** Tracked sign-ups / visitors for the period, 0..1 (see signupRate). */
    conversionRate: AnalyticsMetric;
    /** Sign-ups whose browser was tracked as a visitor (came_from.vid matches a tracked visit). */
    trackedSignups?: AnalyticsMetric;
    /** Signed-in users active on the last day of the period / 7 days / 30 days ending `to`. */
    dau: AnalyticsMetric;
    wau: AnalyticsMetric;
    mau: AnalyticsMetric;
  };
  series: AnalyticsDailyPoint[];
  channels: AnalyticsChannelRow[];
  sources: AnalyticsSourceRow[];
  landingPages: AnalyticsPageRow[];
  devices: AnalyticsBreakdownRow[];
  platforms: AnalyticsBreakdownRow[];
  funnel: AnalyticsFunnelStep[];
  /** Sign-ups / leads / demos / paid in the period whose source is not known
   *  (made before came_from existed, manual leads). Counted in the KPIs but in
   *  no channel row, so channel rows can add up to less than the KPI.
   *  Optional for older API builds. */
  unattributed?: { signups: number; leads: number; demos: number; paid: number; revenueInr: number };
}

export interface AdminLiveUser {
  userId: string;
  name: string;
  email: string;
  firmName: string | null;
  platform: TrafficPlatform;
  /** Last app page seen, path only. */
  path: string | null;
  lastSeenAt: string;
}

/** Who is on DifAi right now (last 5 minutes). */
export interface AdminLiveNow {
  at: string;
  /** Signed-in users seen in the last 5 minutes. */
  usersOnline: number;
  /** Anonymous website visitors (not signed in) in the last 5 minutes. */
  visitorsOnline: number;
  users: AdminLiveUser[];
  pages: { path: string; count: number }[];
  channels: { channel: TrafficChannel; count: number }[];
}

/** Body of the public beacon POST /api/t (no auth; sendBeacon). */
export interface TrackBeacon {
  /** Random id kept in the browser / app (localStorage difai-vid). Not linked to a person until sign-in. */
  vid: string;
  /** Random id per session (30 min idle = new session), sessionStorage difai-sid. */
  sid: string;
  type: 'page_view' | 'signup_started' | 'demo_opened' | 'heartbeat';
  path: string;
  /** Only on the first event of a session. */
  ref?: string;          // referrer host only
  utm_source?: string;
  utm_medium?: string;
  utm_campaign?: string;
  utm_term?: string;
  utm_content?: string;
  /** True when the landing URL had fbclid / gclid (the ids themselves are never sent). */
  fbclid?: boolean;
  gclid?: boolean;
  /** ?ref= on a colleague's invite link. */
  refCode?: string;
  platform: TrafficPlatform;
  /** Screen width in CSS px, to tell mobile / tablet / desktop. */
  w?: number;
}
