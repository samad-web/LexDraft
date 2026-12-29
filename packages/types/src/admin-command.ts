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
  | 'never_paid'          // picked a paid plan at sign-up, never paid
  | 'payment_problems'    // failed / on hold / amount mismatch, not fixed since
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
}

export interface CommandLeadCount {
  key: string;
  label: string;
  count: number;
}

export interface AdminCommandCenter {
  at: string;
  buckets: CommandBucket[];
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
