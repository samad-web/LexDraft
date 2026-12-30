/**
 * GET /admin/command-center (build-docs/features/admin-command-center.md):
 * the superadmin's "what needs me today" list plus the lead counts the
 * Overview shows. Every bucket is read-only and tolerant: a bucket whose
 * table is missing comes back with `unavailable: true` instead of failing
 * the whole call.
 */
import type { TrafficChannel } from './admin-analytics';

export type CommandBucketKey =
  | 'leads_uncontacted'   // new leads nobody contacted within 24 hours
  | 'followups_due'       // lead follow-ups overdue or due today
  | 'sales_tasks'         // open sales tasks overdue or due today
  | 'demos'               // demo calls today and in the next 7 days
  | 'plans_ending'        // paid plans ending in the next 7 days
  | 'payment_problems'    // failed / on hold / amount mismatch, not fixed since
  | 'payment_not_reflected' // review round 5: a real plan payment in 35 days, firm not counted as paying (should be 0)
  | 'demos_action'        // review round 5: demo time passed with no outcome, or not scheduled after 24 h
  | 'free_accounts'       // complimentary (₹0) accounts to review
  | 'templates_unapproved'// WhatsApp messages with no Meta-approved template linked
  | 'errors_24h';         // new, unresolved server errors in the last 24 hours

/** urgent = act now; today = due today; info = worth a look. */
export type CommandSeverity = 'urgent' | 'today' | 'info';

export interface CommandItem {
  id: string;
  title: string;
  /** One short line: source, plan, amount, "3 times"… */
  detail: string | null;
  /** The time that matters for this item (due, booked for, ends, happened). */
  at: string | null;
  /** In-admin deep link. */
  to: string;
}

export interface CommandBucket {
  key: CommandBucketKey;
  label: string;
  /** Plain-English hint under the label. */
  hint: string;
  severity: CommandSeverity;
  count: number;
  /** Up to 5, most pressing first. */
  items: CommandItem[];
  /** "See all" link. */
  to: string;
  /** True when the data behind this bucket could not be read (e.g. table not there yet). */
  unavailable?: boolean;
  /** A second, labelled line in the same card, NOT part of `count` (e.g. free
   *  accounts ending in 14 days under "Plans ending in 7 days"). */
  extra?: { label: string; count: number; items: CommandItem[]; to: string;
    /** Show as "+ N label" (an addition to the main count, e.g. 403s under "New errors"). */
    plus?: boolean };
}

export interface CommandLeadCount {
  key: string;
  label: string;
  count: number;
}

/** One account owner who signed up and has not paid (the Overview's call list;
 *  replaces the old "signed up, never paid" bucket): the people to call first. */
export interface UnpaidSignup {
  userId: string;
  firmId: string;
  name: string;
  email: string;
  /** E.164 or as typed; from the account, else from the lead. */
  phone: string | null;
  /** Plan name when they picked a paid plan, null when they did not pick one. */
  planPicked: string | null;
  /** They reached the payment page at least once. */
  checkoutStarted: boolean;
  signedUpAt: string;
  /** Whole days since sign-up (India time). */
  daysSince: number;
  /** Sales lead for this person, when there is one. */
  leadId: string | null;
  /** Last time a person at DifAi called or messaged them (a message from them
   *  does not count); null = never contacted. */
  lastContactAt: string | null;
  /** The firm's one status (lib/firm-status): never paid, trial running, trial ended or payment failed. */
  status?: 'unpaid' | 'trial' | 'trial_ended' | 'past_due';
}

/** How fast leads get a first human call or message (automated sends do not count). */
export interface LeadResponseTime {
  days: number;
  /** Leads created in the window. */
  leads: number;
  contacted: number;
  uncontacted: number;
  /** Median hours from the lead coming in to the first call / message by a person; null = none contacted. */
  medianHours: number | null;
  /** Share of the leads at least 24 hours old that got a first call or message
   *  by a person within 24 hours, 0..1. */
  within24hRate: number;
  /** Leads in the window at least 24 hours old (the base of within24hRate). Optional for older API builds. */
  leadsOver24h?: number;
  /** Open leads more than 24 hours old that nobody at DifAi has contacted (the
   *  "Leads nobody has contacted" bucket rule, all open leads, not only the window). */
  waiting?: number;
}

/** Meta (Instagram / Facebook) ad spend, typed in by hand on the Overview (platform_settings 'meta_ads_spend'). */
export interface MetaAdsSpend {
  /** ₹ a day, as set in Meta Ads Manager. 0 = no ads running. */
  dailyInr: number;
  /** First day of the spend, YYYY-MM-DD (India). */
  startedOn: string;
  /** Last day, YYYY-MM-DD; null = still running. */
  endedOn: string | null;
  updatedAt: string | null;
}

export interface MetaAdsSpendInput {
  dailyInr: number;
  startedOn: string;
  endedOn: string | null;
}

export interface AdminCommandCenter {
  at: string;
  buckets: CommandBucket[];
  /** "Not paid yet": real firms that signed up in the last `days` days whose status is
   *  never paid, trial running, trial ended or payment failed (newest 25 as items).
   *  `uncontacted` uses the "Leads nobody has contacted" rule on each sign-up's lead. */
  unpaidSignups: {
    total: number; uncontacted: number; items: UnpaidSignup[];
    days?: number;
    /** The "Leads nobody has contacted" count (the Overview bucket); `uncontacted` is the part of it on this list. */
    uncontactedLeads?: number;
    /** Why the rest of those leads are not on this list (sign-ups only): booked a demo without signing up,
     *  came in another way without signing up (WhatsApp, by hand…), or signed up but not "not paid yet"
     *  (paying, older than 90 days…). Adds up to uncontactedLeads − uncontacted. */
    uncontactedOffList?: { demoNoSignup: number; noSignup: number; signedUpNotListed: number };
    byStatus?: { unpaid: number; trial: number; trial_ended: number; past_due: number };
    /** "Never paid" (byStatus.unpaid) by how far they got: left at the payment page, picked a paid plan
     *  but never opened the payment page, never picked a plan. Adds up to byStatus.unpaid. */
    unpaidSplit?: { checkout: number; planNoCheckout: number; noPlan: number };
  } | null;
  responseTime: LeadResponseTime | null;
  metaAds: MetaAdsSpend | null;
  leads: {
    /** Open + closed, not disqualified. */
    total: number;
    newLast7Days: number;
    bySource: CommandLeadCount[];
    /** Board order; `value` = expected monthly ₹ of the leads in that stage. */
    byStage: Array<CommandLeadCount & { value: number }>;
  } | null;
  /** Self-serve sign-ups of the last 30 days by where they first came from (users.came_from). */
  signupChannels: {
    days: number;
    total: number;
    /** Sign-ups with no came_from recorded (invited members, older accounts). */
    unknown: number;
    rows: Array<{ channel: TrafficChannel; label: string; count: number }>;
  } | null;
}
