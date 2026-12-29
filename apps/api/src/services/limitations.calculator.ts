/**
 * Indian limitations calculator. Pure, no I/O - given a filing-type id and
 * the trigger date, returns the deadline plus any compound milestones (e.g.
 * the NI Act §138 ladder: notice → 15-day wait → 30-day window).
 *
 * Coverage is the most-used ~20 articles of Schedule I to the Limitation Act
 * 1963 plus the NI Act §138 ladder. This is NOT exhaustive - every article
 * needs research-grade citation work; the catalog here is meant to be
 * gradually extended. Each entry carries `reference` and `notes` so the UI
 * can warn users to verify against the bare Act for the specific facts.
 *
 * In addition to the FILING_TYPES picker (organised by cause-of-action), this
 * module exposes a parallel matter-type → deadline path via getRules() and
 * computeDeadline(). The matter-type rules live in
 * `apps/api/src/data/limitation-rules.json` and are keyed by a human-friendly
 * matter type (e.g. "Complaint under §138 NI Act"). Either path is supported;
 * the rules-based path is the entry point used by the "Add deadline" flow
 * once a firm has classified a matter.
 */

import rulesData from '../data/limitation-rules.json';

export type PeriodUnit = 'days' | 'months' | 'years';

export interface PeriodSpec {
  unit: PeriodUnit;
  count: number;
}

export interface FilingType {
  id: string;
  category: string;
  label: string;
  period: PeriodSpec;
  reference: string;
  triggerLabel: string;
  /** Caveats / exclusions / condonation hints shown alongside the result. */
  notes?: string[];
}

export interface CalculationStep {
  label: string;
  /** ISO YYYY-MM-DD. */
  date: string;
  /** Whole days from the user-supplied trigger. */
  daysFromTrigger: number;
  notes?: string;
}

export interface CalculationResult {
  filingType: FilingType;
  triggerDate: string;
  /** The terminal deadline. ISO YYYY-MM-DD. */
  deadline: string;
  /** Whole-day delta from local-midnight today. Negative when expired. */
  daysRemaining: number;
  /** Compound milestones for ladder-style deadlines; empty for simple ones. */
  steps: CalculationStep[];
  /** Surface-level warnings: weekend/holiday landings, near-expiry, etc. */
  warnings: string[];
}

// ---- Catalog ----------------------------------------------------------------

export const FILING_TYPES: ReadonlyArray<FilingType> = [
  // ---- Money / contract --------------------------------------------------
  // Article numbers and wording checked against the Schedule to the
  // Limitation Act 1963 (India Code / Indian Kanoon text, 2026-12-29).
  {
    id: 'art-19-money-lent',
    category: 'Money & contract',
    label: 'Money lent (Art. 19)',
    period: { unit: 'years', count: 3 },
    reference: 'Limitation Act 1963, Sch. I, Art. 19',
    triggerLabel: 'Date the loan was made',
    notes: [
      'A loan payable on demand (Art. 21) also runs from the date of the loan, not the date of demand. Where the lender gave a cheque, Art. 20 runs from when the cheque is paid.',
      'A written, signed acknowledgment (s.18) or a part-payment (s.19) made before the period ends starts a fresh period.',
    ],
  },
  {
    id: 'art-18-work-done',
    category: 'Money & contract',
    label: 'Price of work done (Art. 18)',
    period: { unit: 'years', count: 3 },
    reference: 'Limitation Act 1963, Sch. I, Art. 18',
    triggerLabel: 'Date the work was done',
    notes: ['Applies where no time was fixed for payment.'],
  },
  {
    id: 'art-23-money-paid',
    category: 'Money & contract',
    label: 'Money paid for the defendant (Art. 23)',
    period: { unit: 'years', count: 3 },
    reference: 'Limitation Act 1963, Sch. I, Art. 23',
    triggerLabel: 'Date the money was paid',
  },
  {
    id: 'art-14-goods-sold',
    category: 'Money & contract',
    label: 'Price of goods sold and delivered (Art. 14)',
    period: { unit: 'years', count: 3 },
    reference: 'Limitation Act 1963, Sch. I, Art. 14',
    triggerLabel: 'Date of delivery',
    notes: ['Where no fixed period of credit was agreed. With a fixed credit period, Art. 15 runs from when it ends.'],
  },
  {
    id: 'art-35-demand-instrument',
    category: 'Money & contract',
    label: 'Suit on a cheque / promissory note payable on demand (Art. 35)',
    period: { unit: 'years', count: 3 },
    reference: 'Limitation Act 1963, Sch. I, Art. 35',
    triggerLabel: 'Date written on the cheque or note',
    notes: [
      'Civil suit, separate from a s.138 complaint. Most High Courts run Art. 35 from the cheque date, not the date of dishonour; some decisions differ, so check your High Court.',
    ],
  },
  {
    id: 'art-55-breach',
    category: 'Money & contract',
    label: 'Compensation for breach of contract - general (Art. 55)',
    period: { unit: 'years', count: 3 },
    reference: 'Limitation Act 1963, Sch. I, Art. 55',
    triggerLabel: 'Date the contract was broken',
    notes: ['For successive breaches, from the breach sued on; for a continuing breach, from when it ends.'],
  },
  {
    id: 'art-54-specific-performance',
    category: 'Money & contract',
    label: 'Specific performance of a contract (Art. 54)',
    period: { unit: 'years', count: 3 },
    reference: 'Limitation Act 1963, Sch. I, Art. 54',
    triggerLabel: 'Date fixed for performance - or date of refusal',
    notes: ['If the contract fixes a date, run from that. Else from the date the plaintiff had notice that performance was refused.'],
  },

  // ---- Tort & misc personal claims --------------------------------------
  // Arts. 72-91 cover specific torts only; there is no general tort article,
  // so a tort (or personal injury) with no specific article falls under the
  // residuary Art. 113 (3 years).
  {
    id: 'art-113-tort-other',
    category: 'Tort',
    label: 'Tort or personal injury with no specific article (Art. 113)',
    period: { unit: 'years', count: 3 },
    reference: 'Limitation Act 1963, Sch. I, Art. 113 (residuary)',
    triggerLabel: 'Date the right to sue accrued',
    notes: [
      'Use a specific article where one applies: Art. 72 (act under a statute), 73 (false imprisonment), 74 (malicious prosecution), 75/76 (libel/slander) - all 1 year; Art. 82 (Fatal Accidents Act death claim) - 2 years.',
      'Motor accident claims are governed by s.166(3) Motor Vehicles Act, not this article.',
    ],
  },
  {
    id: 'art-72-statutory-act',
    category: 'Tort',
    label: 'Compensation for an act done under a statute (Art. 72)',
    period: { unit: 'years', count: 1 },
    reference: 'Limitation Act 1963, Sch. I, Art. 72',
    triggerLabel: 'Date of the act or omission',
    notes: ['The statute itself may set a shorter period or require prior notice (e.g. s.80 CPC).'],
  },
  {
    id: 'art-74-malicious-prosecution',
    category: 'Tort',
    label: 'Compensation for malicious prosecution (Art. 74)',
    period: { unit: 'years', count: 1 },
    reference: 'Limitation Act 1963, Sch. I, Art. 74',
    triggerLabel: 'Date of acquittal / end of the prosecution',
  },
  {
    id: 'art-75-libel',
    category: 'Tort',
    label: 'Compensation for libel (Art. 75)',
    period: { unit: 'years', count: 1 },
    reference: 'Limitation Act 1963, Sch. I, Art. 75',
    triggerLabel: 'Date the libel was published',
    notes: ['Slander is Art. 76: 1 year from when the words were spoken (or the special damage results).'],
  },
  {
    id: 'art-91-injury-property',
    category: 'Tort',
    label: 'Wrongfully taking, injuring or detaining movable property (Art. 91(b))',
    period: { unit: 'years', count: 3 },
    reference: 'Limitation Act 1963, Sch. I, Art. 91(b)',
    triggerLabel: 'Date the property was taken or injured, or detention became unlawful',
  },
  {
    id: 'mv-166-mact',
    category: 'Tort',
    label: 'Motor accident claim (MV Act s.166(3))',
    period: { unit: 'months', count: 6 },
    reference: 'Motor Vehicles Act 1988, s.166(3) (as amended by Act 32 of 2019, in force 1 April 2022)',
    triggerLabel: 'Date of the accident',
    notes: [
      'On 4 November 2025 the Supreme Court (Bhagirathi Dash v. Union of India, W.P.(C) 166/2024) directed by interim order that claim petitions shall not be dismissed as time-barred under s.166(3) while challenges to it are pending. File within 6 months where possible and check the current status.',
    ],
  },

  // ---- Immoveable property ----------------------------------------------
  {
    id: 'art-65-possession',
    category: 'Immoveable property',
    label: 'Possession based on title (Art. 65)',
    period: { unit: 'years', count: 12 },
    reference: 'Limitation Act 1963, Sch. I, Art. 65',
    triggerLabel: 'Date possession of the defendant became adverse',
    notes: ['12-year clock starts only when possession turns adverse - not from initial entry.'],
  },
  {
    id: 'art-58-declaration',
    category: 'Immoveable property',
    label: 'Declaration (general) (Art. 58)',
    period: { unit: 'years', count: 3 },
    reference: 'Limitation Act 1963, Sch. I, Art. 58',
    triggerLabel: 'Date the right to sue first accrued',
  },
  {
    id: 'art-61-redemption',
    category: 'Immoveable property',
    label: 'Suit for redemption of mortgage (Art. 61)',
    period: { unit: 'years', count: 30 },
    reference: 'Limitation Act 1963, Sch. I, Art. 61',
    triggerLabel: 'Date the right to redeem accrued',
  },

  // ---- Appeals / applications -------------------------------------------
  {
    id: 'art-116-civil-appeal-hc',
    category: 'Appeals & applications',
    label: 'First appeal to High Court - civil (Art. 116(a))',
    period: { unit: 'days', count: 90 },
    reference: 'Limitation Act 1963, Sch. I, Art. 116(a)',
    triggerLabel: 'Date of decree appealed from',
    notes: ['Time taken to obtain a certified copy of the decree is excluded under s. 12.'],
  },
  {
    id: 'art-116-civil-appeal-other',
    category: 'Appeals & applications',
    label: 'First appeal to other civil court (Art. 116(b))',
    period: { unit: 'days', count: 30 },
    reference: 'Limitation Act 1963, Sch. I, Art. 116(b)',
    triggerLabel: 'Date of decree appealed from',
  },
  {
    id: 'art-117-letters-patent',
    category: 'Appeals & applications',
    label: 'Letters Patent appeal (Art. 117)',
    period: { unit: 'days', count: 30 },
    reference: 'Limitation Act 1963, Sch. I, Art. 117',
    triggerLabel: 'Date of judgment appealed from',
  },
  {
    id: 'art-124-review',
    category: 'Appeals & applications',
    label: 'Application for review of a judgment (Art. 124)',
    period: { unit: 'days', count: 30 },
    reference: 'Limitation Act 1963, Sch. I, Art. 124',
    triggerLabel: 'Date of decree or order',
  },
  {
    id: 'art-131-revision',
    category: 'Appeals & applications',
    label: 'Application for revision (Art. 131)',
    period: { unit: 'days', count: 90 },
    reference: 'Limitation Act 1963, Sch. I, Art. 131',
    triggerLabel: 'Date of decree or order sought to be revised',
  },
  {
    id: 'art-122-restoration',
    category: 'Appeals & applications',
    label: 'Restore a suit / appeal dismissed for default (Art. 122)',
    period: { unit: 'days', count: 30 },
    reference: 'Limitation Act 1963, Sch. I, Art. 122',
    triggerLabel: 'Date of dismissal',
  },
  {
    id: 'art-123-ex-parte',
    category: 'Appeals & applications',
    label: 'Set aside an ex parte decree (Art. 123)',
    period: { unit: 'days', count: 30 },
    reference: 'Limitation Act 1963, Sch. I, Art. 123',
    triggerLabel: 'Date of the decree (or date of knowledge if summons not duly served)',
    notes: ['Where the summons was not duly served, the 30 days run from when the applicant had knowledge of the decree. Substituted service under Order V Rule 20 CPC is not due service for this purpose.'],
  },
  {
    id: 'art-133-slp',
    category: 'Appeals & applications',
    label: 'Special leave petition to the Supreme Court (Art. 133(c))',
    period: { unit: 'days', count: 90 },
    reference: 'Limitation Act 1963, Sch. I, Art. 133(c); Supreme Court Rules 2013',
    triggerLabel: 'Date of the High Court judgment or order',
    notes: ['60 days instead where the High Court refused a certificate of fitness (Art. 133(b), from the refusal order) or in a death-sentence case (Art. 133(a)). Time to obtain a certified copy is excluded (s.12).'],
  },
  {
    id: 'art-137-residual',
    category: 'Appeals & applications',
    label: 'Residual application (Art. 137)',
    period: { unit: 'years', count: 3 },
    reference: 'Limitation Act 1963, Sch. I, Art. 137',
    triggerLabel: 'Date the right to apply accrued',
    notes: ['Catch-all article for applications not otherwise provided for.'],
  },

  // ---- Special statutes -------------------------------------------------
  {
    id: 'arb-s34',
    category: 'Arbitration',
    label: 'Application to set aside an award (A&C Act §34)',
    period: { unit: 'months', count: 3 },
    reference: 'Arbitration & Conciliation Act 1996, §34(3)',
    triggerLabel: 'Date the party received the signed award',
    notes: ['Court may extend by another 30 days on sufficient cause; absolute bar after 3 months + 30 days.'],
  },

  // NI §138 is a compound ladder - kept here so the picker offers it; the
  // calculator switches to a ladder for this id.
  {
    id: 'ni138-dishonor',
    category: 'NI Act',
    label: 'Section 138 NI Act - full ladder',
    period: { unit: 'days', count: 75 },
    reference: 'Negotiable Instruments Act 1881, §138 provisos (b), (c) & §142(1)(b)',
    triggerLabel: 'Date you received the bank\'s return memo',
    notes: [
      'Send the demand notice within 30 days of receiving the bank\'s information (proviso (b)). This period cannot be extended.',
      'The drawer has 15 days from receiving the notice to pay (proviso (c)). If the notice came back refused or unclaimed, courts generally treat the return date as the date of service.',
      'The cause of action arises the day after those 15 days end. File the complaint within one calendar month of it, not counting that day (§142(1)(b); Saketh India v. India Securities, (1999) 3 SCC 1, affirmed in Econ Antri v. Rom Industries, 2013).',
      'Only weekends and national holidays (26 Jan, 15 Aug, 2 Oct, 25 Dec) are checked. Check the court calendar for other holidays.',
    ],
  },
];

// ---- Date math --------------------------------------------------------------

function parseIsoDate(iso: string): Date {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) {
    throw Object.assign(new Error('Trigger date must be ISO YYYY-MM-DD'), { status: 422 });
  }
  // Construct in local time so day arithmetic doesn't slide across DST.
  const [y, m, d] = iso.split('-').map((n) => Number(n));
  return new Date(y!, m! - 1, d!);
}

function toIso(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function addDays(iso: string, days: number): string {
  const d = parseIsoDate(iso);
  d.setDate(d.getDate() + days);
  return toIso(d);
}

export function addMonths(iso: string, months: number): string {
  const d = parseIsoDate(iso);
  const day = d.getDate();
  d.setMonth(d.getMonth() + months);
  // Anchor-day adjustment: e.g. +1 month from Jan 31 must land on Feb 28/29,
  // not march 3. JS rolls forward; we roll back to the last day of the
  // intended month when that happens.
  if (d.getDate() < day) {
    d.setDate(0);
  }
  return toIso(d);
}

export function addYears(iso: string, years: number): string {
  const d = parseIsoDate(iso);
  const day = d.getDate();
  const month = d.getMonth();
  d.setFullYear(d.getFullYear() + years);
  // Same anchor-day fix for Feb 29 → Feb 28 on non-leap years.
  if (d.getDate() < day || d.getMonth() !== month) {
    d.setMonth(month + 1, 0);
  }
  return toIso(d);
}

export function applyPeriod(iso: string, p: PeriodSpec): string {
  if (p.unit === 'days')   return addDays(iso, p.count);
  if (p.unit === 'months') return addMonths(iso, p.count);
  return addYears(iso, p.count);
}

export function daysBetween(iso: string, now: Date = new Date()): number {
  const d = parseIsoDate(iso);
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((d.getTime() - today.getTime()) / 86_400_000);
}

/** National holidays on fixed dates, when every court is closed. Other court
 *  holidays vary by court and year and are not checked. */
const FIXED_HOLIDAYS: Record<string, string> = {
  '01-26': 'Republic Day', '08-15': 'Independence Day', '10-02': 'Gandhi Jayanti', '12-25': 'Christmas',
};

/** Why courts are likely closed on this date, or null. */
export function closedDayReason(iso: string): string | null {
  const day = parseIsoDate(iso).getDay();
  if (day === 0) return 'a Sunday';
  if (day === 6) return 'a Saturday';
  return FIXED_HOLIDAYS[iso.slice(5)] ?? null;
}

function dayDiff(fromIso: string, toIso: string): number {
  return Math.round((parseIsoDate(toIso).getTime() - parseIsoDate(fromIso).getTime()) / 86_400_000);
}

// ---- Calculator -------------------------------------------------------------

export function getFilingType(id: string): FilingType | undefined {
  return FILING_TYPES.find((t) => t.id === id);
}

export interface CalculateInput {
  filingTypeId: string;
  triggerDate: string;
  /** NI §138 only: the date the drawer received the notice (or it came back
   *  refused/unclaimed). Without it the later steps are an estimate. */
  noticeReceivedDate?: string;
  /** Override "now" - for tests. */
  now?: Date;
}

export function calculate(input: CalculateInput): CalculationResult {
  const filingType = getFilingType(input.filingTypeId);
  if (!filingType) {
    throw Object.assign(new Error(`Unknown filing type: ${input.filingTypeId}`), { status: 422 });
  }
  // Validate the date format up front so the error is human.
  parseIsoDate(input.triggerDate);

  const warnings: string[] = [];

  // NI Act §138 is a compound ladder. The terminal "deadline" is the latest
  // day a complaint may be filed.
  if (filingType.id === 'ni138-dishonor') return ni138Ladder(filingType, input);

  // Simple article: deadline = trigger + period.
  const deadline = applyPeriod(input.triggerDate, filingType.period);
  const days = daysBetween(deadline, input.now ?? new Date());

  const closed = closedDayReason(deadline);
  if (closed) {
    warnings.push(`Deadline (${deadline}) falls on ${closed}. If the court is closed that day, you may file on the next day it opens (Limitation Act s.4). Check the court calendar for other holidays.`);
  }
  if (days < 0)        warnings.push('This deadline has already passed. Consider whether s. 5 condonation is available.');
  else if (days <= 7)  warnings.push('Deadline is within 7 days - file urgently.');
  else if (days <= 30) warnings.push('Deadline is within 30 days.');

  return {
    filingType,
    triggerDate: input.triggerDate,
    deadline,
    daysRemaining: days,
    steps: [],
    warnings,
  };
}

/**
 * NI Act §138 ladder (Saketh India v. India Securities, (1999) 3 SCC 1): the
 * drawer's 15 days run from the day after receipt of the notice; the cause of
 * action arises the next day; the complaint is due one calendar month later,
 * excluding that day. E.g. notice served 29 Sep -> 15 days end 14 Oct -> cause
 * of action 15 Oct -> complaint by 15 Nov.
 */
function ni138Ladder(filingType: FilingType, input: CalculateInput): CalculationResult {
  const memo = input.triggerDate;
  const noticeBy = addDays(memo, 30);
  const actual = input.noticeReceivedDate;
  if (actual) {
    parseIsoDate(actual);
    if (actual < memo) {
      throw Object.assign(new Error('The notice cannot be received before the bank\'s return memo'), { status: 422 });
    }
  }
  const received = actual ?? noticeBy;
  const payBy = addDays(received, 15);
  const causeOfAction = addDays(payBy, 1);
  const complaintBy = addMonths(causeOfAction, 1);
  const est = actual ? '' : ' (estimate)';

  const steps: CalculationStep[] = [
    { label: 'Send the demand notice', date: noticeBy, daysFromTrigger: 30,
      notes: 'Latest day to send the notice: 30 days from receiving the bank\'s information (proviso (b)). Cannot be extended.' },
    { label: `Drawer's 15 days to pay end${est}`, date: payBy, daysFromTrigger: dayDiff(memo, payBy),
      notes: actual ? `15 days from the notice received on ${actual} (proviso (c)).` : `Assumes the notice is received on ${noticeBy}. Enter the actual date for exact dates.` },
    { label: `Earliest day to file the complaint${est}`, date: causeOfAction, daysFromTrigger: dayDiff(memo, causeOfAction),
      notes: 'The cause of action arises the day after the 15 days end. A complaint filed earlier is premature.' },
    { label: `Last day to file the complaint${est}`, date: complaintBy, daysFromTrigger: dayDiff(memo, complaintBy),
      notes: 'One calendar month from the cause of action, not counting that day (§142(1)(b)).' },
  ];

  const now = input.now ?? new Date();
  const warnings: string[] = [];
  if (!actual) {
    warnings.push(`These dates assume the drawer received the notice on ${noticeBy}. Enter the date it was received (or came back refused or unclaimed) to get exact dates.`);
    if (daysBetween(noticeBy, now) < 0) {
      warnings.push(`If the notice has not been sent yet, the 30 days to send it ended on ${noticeBy}. This period cannot be extended.`);
    }
  }
  const closed = closedDayReason(complaintBy);
  if (closed) {
    warnings.push(`The last day to file (${complaintBy}) falls on ${closed}. If the court is closed that day, you may file on the next day it opens (General Clauses Act s.10). Check the court calendar for other holidays.`);
  }
  const days = daysBetween(complaintBy, now);
  if (daysBetween(causeOfAction, now) > 0) {
    warnings.push(`Do not file before ${causeOfAction}: a complaint filed before the drawer's 15 days end is premature.`);
  } else if (days < 0) {
    warnings.push('The last day to file has passed. The court may still take cognizance if you show sufficient cause for the delay (proviso to §142(1)(b) NI Act).');
  } else if (days <= 7) {
    warnings.push('The last day to file is within 7 days. File urgently.');
  }

  return { filingType, triggerDate: memo, deadline: complaintBy, daysRemaining: days, steps, warnings };
}

// ---- Matter-type rules table ------------------------------------------------
//
// The rules-based path is intended for the "Add deadline" flow: a user picks
// a matter type (e.g. "Recovery of money lent (loan)"), enters the
// cause-of-action date, and the engine returns the statutory deadline plus
// the basis citation. Article numbers were checked against the Schedule to
// the Limitation Act 1963 on 2026-12-29; counsel should still verify the
// period for the specific facts before relying on it for filings.
//
// Period semantics: a rule may specify `periodMonths`, `periodDays`, or both.
// A period the statute states in DAYS must be stored as periodDays (90 days
// is not 3 months: 01-06-2026 + 90 days = 30-08-2026, + 3 months =
// 01-09-2026). When both are set the engine adds days first, then months.
// A rule with `ladder: 'ni138'` has no single period: it runs the same NI Act
// s.138 ladder as the filing-type calculator.

export interface LimitationRule {
  matterType: string;
  statute: string;
  section: string;
  periodMonths: number;
  /** Day-precision period for limits the statute states in days (30, 60, 90). */
  periodDays?: number;
  /** Compound rule computed by a dedicated ladder instead of a fixed period. */
  ladder?: 'ni138';
  computedFrom: string;
  notes?: string;
}

const RULES: LimitationRule[] = rulesData as LimitationRule[];

/** Return the full curated rules table. Used by GET /api/limitations/rules. */
export function getRules(): LimitationRule[] {
  return RULES.slice();
}

export function getRule(matterType: string): LimitationRule | undefined {
  const want = matterType.trim().toLowerCase();
  return RULES.find((r) => r.matterType.toLowerCase() === want);
}

export interface ComputeDeadlineInput {
  matterType: string;
  /** ISO YYYY-MM-DD. */
  computedFrom: string;
  /** NI §138 rule only: the date the drawer received the notice (or it came
   *  back refused/unclaimed). Without it the deadline is an estimate. */
  noticeReceivedDate?: string;
  /** Override "now" - for tests. */
  now?: Date;
}

export interface ComputeDeadlineResult {
  matterType: string;
  basisStatute: string;
  basisSection: string;
  /** ISO YYYY-MM-DD deadline date. */
  deadline: string;
  daysRemaining: number;
  computedFrom: string;
  notes?: string;
  /** True when the deadline rests on an assumed date (NI §138 without the
   *  notice-received date). The UI must label it as an estimate. */
  isEstimate?: boolean;
  /** Ladder milestones (NI §138); empty for simple rules. */
  steps: CalculationStep[];
  /** Weekend/holiday landing, ladder caveats. */
  warnings: string[];
}

/**
 * Apply a curated matter-type rule to a trigger date and return the
 * statutory deadline plus the citation. Throws a 422-flagged error when the
 * matter type isn't in the rules table - callers should pre-validate against
 * getRules() so we surface a useful UI error.
 */
export function computeDeadline(input: ComputeDeadlineInput): ComputeDeadlineResult {
  const rule = getRule(input.matterType);
  if (!rule) {
    throw Object.assign(new Error(`Unknown matter type: ${input.matterType}`), { status: 422 });
  }
  parseIsoDate(input.computedFrom);
  const now = input.now ?? new Date();
  const base = {
    matterType: rule.matterType,
    basisStatute: rule.statute,
    basisSection: rule.section,
    computedFrom: input.computedFrom,
    notes: rule.notes,
  };

  // NI §138: same ladder as the filing-type calculator, so both modes agree.
  if (rule.ladder === 'ni138') {
    const r = ni138Ladder(getFilingType('ni138-dishonor')!, {
      filingTypeId: 'ni138-dishonor',
      triggerDate: input.computedFrom,
      noticeReceivedDate: input.noticeReceivedDate,
      now,
    });
    return {
      ...base,
      deadline: r.deadline,
      daysRemaining: r.daysRemaining,
      isEstimate: !input.noticeReceivedDate,
      steps: r.steps,
      warnings: r.warnings,
    };
  }

  // Apply days first (if any), then months.
  let deadline = input.computedFrom;
  if (rule.periodDays && rule.periodDays > 0) {
    deadline = addDays(deadline, rule.periodDays);
  }
  if (rule.periodMonths > 0) {
    deadline = addMonths(deadline, rule.periodMonths);
  }

  const warnings: string[] = [];
  const closed = closedDayReason(deadline);
  if (closed) {
    warnings.push(`Deadline (${deadline}) falls on ${closed}. If the court is closed that day, you may file on the next day it opens (Limitation Act s.4). Check the court calendar for other holidays.`);
  }

  return {
    ...base,
    deadline,
    daysRemaining: daysBetween(deadline, now),
    steps: [],
    warnings,
  };
}
