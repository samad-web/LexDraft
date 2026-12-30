/**
 * Superadmin billing ledger + free (complimentary) accounts
 * (build-docs/features/razorpay-billing.md "Admin billing page",
 * build-docs/features/complimentary-accounts.md).
 *
 * Contract shared by the API (routes/admin-billing.routes.ts,
 * routes/admin-complimentary.routes.ts) and the admin web
 * (admin/views/BillingView.tsx, admin/views/ComplimentaryView.tsx).
 */

/** Where a billing event sits in the life of an account, in order. */
export type BillingStep =
  | 'signed_up'      // signup
  | 'plan_chosen'    // checkout_started
  | 'payment'        // subscription_active / payment_failed / payment_mismatch / pack_bought
  | 'renewal'        // renewed / plan_changed / on_hold
  | 'ended'          // expired / cancelled / complimentary_ended
  | 'free';          // complimentary

/** Status filter on the billing page. */
export type BillingActivityStatus =
  | 'all' | 'paid' | 'failed' | 'review' | 'checkout' | 'signup' | 'ended' | 'free';

export interface BillingActivityQuery {
  status?: BillingActivityStatus;
  /** advocate | chambers | law_firm | enterprise | credits | pack_* */
  plan?: string;
  /** YYYY-MM-DD, India time, inclusive. */
  from?: string;
  to?: string;
  /** Firm name, person, email or phone. */
  q?: string;
  /** Cursor: the `next` of the previous page. */
  before?: string;
  limit?: number;
  /** 'show': internal / test accounts' rows too (hidden by default, like the counts). */
  internal?: 'show';
}

/** One billing event, newest first. */
export interface AdminBillingActivityRow {
  id: string;
  kind: string;
  step: BillingStep;
  /** paid | failed | review | checkout | signup | ended | free | info, and test: a simulated
   *  (provider 'test' or ₹0) or ₹1 test payment, never "Paid". */
  status: 'paid' | 'failed' | 'review' | 'checkout' | 'signup' | 'ended' | 'free' | 'info' | 'test';
  label: string;
  plan: string | null;
  planLabel: string | null;
  cycle: string | null;
  /** Amount as stored (₹, 2 decimals): GST included for payments, but an old
   *  "opened the payment page" row holds the price before GST. Prefer amountInclGstInr. */
  amountInr: number | null;
  /** One amount for every row: GST included (₹, 2 decimals). Optional for older API builds. */
  amountInclGstInr?: number | null;
  /** The same amount before GST (₹, 2 decimals). */
  amountExGstInr?: number | null;
  /** Ex-GST from the GST invoice (or the stored plan price); false = worked out at 18%. */
  amountExGstExact?: boolean;
  /** The DifAi admin who gave the free account or recorded the row by hand ("given by …"). */
  byAdmin?: string | null;
  /** payment_mismatch: what should have been paid. */
  expectedInr: number | null;
  provider: string;
  note: string | null;
  createdAt: string;
  firmId: string;
  firmName: string | null;
  userName: string | null;
  email: string | null;
  phone: string | null;
  /** The GST invoice for this payment, when one was issued. */
  invoice: { id: string; invoiceNo: string } | null;
  /** A payment that should have an invoice but has none (investigate). */
  invoiceMissing: boolean;
  /** The firm right now: 'Advocate · active until 3 Feb 2027', 'Free account', 'Plan ended 2 Jan'. */
  nowOn: string;
  /** The firm is an internal / test account (left out of the counts and totals). Optional for older API builds. */
  internal?: boolean;
}

/** Money in the filtered date range, from the GST invoices issued (the books). */
export interface BillingTotals {
  invoices: number;
  /** Taxable value (ex-GST), ₹. */
  collectedExGstInr: number;
  gstInr: number;
  totalInr: number;
  /** Refunds are made in the Razorpay dashboard and are not recorded yet: always 0. */
  refundsInr: number;
  /** False while refunds are not recorded in DifAi (check Razorpay); the page must not show 0 as a fact. Optional for older API builds. */
  refundsTracked?: boolean;
  /** Invoices of internal / test accounts in the range, left out of the totals
   *  above (totals + this = the GST invoice register). Optional for older API builds. */
  leftOut?: { invoices: number; totalInr: number };
  /** Event counts in the range (same filters, any status), real customers only:
   *  internal / test accounts left out, and "paid" = real money (not a
   *  simulated test payment, not ₹1 or less). */
  counts: Record<'paid' | 'failed' | 'review' | 'checkout' | 'signup' | 'ended' | 'free', number>;
  /** Rows of internal / test accounts hidden from the list (0 when they are shown). Optional for older API builds. */
  hiddenInternal?: number;
  /** The "Sign-ups" chip's firms by the plan they picked (firms.selected_plan; 'none' = no plan
   *  picked yet), same filters: the values add up to counts.signup. Optional for older API builds. */
  signupsByPlan?: Record<string, number>;
  /** counts.paid by kind (review round 5): first plan payments, renewals / plan changes, credit packs. Adds up to counts.paid. */
  paidSplit?: { new: number; renewals: number; packs: number };
  /** Step 6 (review round 5, lib/plans-ended): firms whose PAID plan ran out (renewal day passed) on a day
   *  in the period and were not renewed, real firms only; the Billing tile's rule. Not billing events. */
  plansEnded?: number;
}

export interface AdminBillingActivityPage {
  items: AdminBillingActivityRow[];
  next: string | null;
  totals: BillingTotals;
}

export interface AdminBillingInvoiceRow {
  id: string;
  invoiceNo: string;
  issuedAt: string;
  firmId: string;
  practice: string | null;
  plan: string;
  planLabel: string;
  cycle: string;
  taxableInr: number;
  taxInr: number;
  totalInr: number;
  /** Razorpay payment id, or manual:… for an offline payment. */
  paymentRef: string;
}

export interface AdminBillingInvoicePage {
  items: AdminBillingInvoiceRow[];
  next: string | null;
  totals: Pick<BillingTotals, 'invoices' | 'collectedExGstInr' | 'gstInr' | 'totalInr' | 'refundsInr' | 'refundsTracked' | 'leftOut'>;
}

/** One firm's billing life, oldest first, with what comes next at the end. */
export interface AdminFirmBillingTimeline {
  items: Array<{
    at: string;
    step: BillingStep | 'invoice' | 'next';
    label: string;
    detail: string | null;
    amountInr: number | null;
    invoice: { id: string; invoiceNo: string } | null;
    /** A state worked out from the firm's dates, not a stored event. */
    derived: boolean;
  }>;
  /** Plain-words state of the firm now. */
  current: string;
}

// ---- free (complimentary) accounts -----------------------------------------

export type ComplimentaryPlan = 'advocate' | 'chambers' | 'law_firm';

interface GrantCommon {
  /** Form-generated uuid: a double submit gives one account. */
  key: string;
  plan: ComplimentaryPlan;
  /** AI credits a month (100000 = effectively unlimited). */
  creditsPerMonth: number;
  /** YYYY-MM-DD last day of free access, or null for no end date. */
  until: string | null;
  /** Why (kept on the firm and in the audit log). */
  note: string;
  /** Who asked for it. */
  requestedBy?: string | null;
}

export type ComplimentaryGrantRequest =
  | (GrantCommon & {
      mode: 'new';
      name: string;
      email: string;
      /** Indian WhatsApp number; links / creates the sales lead. */
      phone?: string | null;
      /** Defaults to the person's name. */
      practiceName?: string | null;
    })
  | (GrantCommon & { mode: 'existing'; firmId: string });

export interface ComplimentaryGrantResponse {
  firmId: string;
  userId: string;
  /** A new account was made (false = an existing firm was converted). */
  created: boolean;
  duplicate: boolean;
  leadId: string | null;
  taskIds: string[];
  /** New accounts: a welcome email with the sign-in steps was sent. */
  welcomeEmailSent: boolean;
  /** What to tell the person (copy into WhatsApp). Never contains a password. */
  signInSteps: string;
}

export interface ComplimentaryUpdateRequest {
  /** New last day (YYYY-MM-DD), or null for no end date. Omit to keep. */
  until?: string | null;
  creditsPerMonth?: number;
  reason: string;
}

export interface ComplimentaryTask {
  id: string;
  title: string;
  dueAt: string;
  done: boolean;
  overdue: boolean;
}

export interface AdminComplimentaryAccount {
  firmId: string;
  firmName: string;
  ownerId: string | null;
  ownerName: string | null;
  ownerEmail: string | null;
  ownerPhone: string | null;
  plan: string | null;
  planLabel: string;
  creditsPerMonth: number | null;
  creditsUsedThisMonth: number;
  /** Latest users.last_seen_at in the firm. */
  lastActiveAt: string | null;
  /** lastActiveAt is a day-only record (user_activity_days): show the day, not a time. */
  lastActiveDayOnly?: boolean;
  grantedAt: string | null;
  grantedBy: string | null;
  note: string | null;
  requestedBy: string | null;
  /** Last day of free access; null = no end date. */
  until: string | null;
  endedAt: string | null;
  state: 'active' | 'ending_soon' | 'ended';
  leadId: string | null;
  openTasks: ComplimentaryTask[];
}

export interface AdminComplimentaryList {
  items: AdminComplimentaryAccount[];
  summary: { active: number; endingSoon: number; ended: number; openTasks: number; overdueTasks: number };
}
