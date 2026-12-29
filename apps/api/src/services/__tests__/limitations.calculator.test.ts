import { describe, expect, it } from 'vitest';
import {
  addDays,
  addMonths,
  addYears,
  applyPeriod,
  calculate,
  closedDayReason,
  computeDeadline,
  daysBetween,
  FILING_TYPES,
  getFilingType,
  getRule,
  getRules,
} from '../limitations.calculator';

describe('date helpers', () => {
  it('adds days across month boundaries', () => {
    expect(addDays('2026-01-30', 5)).toBe('2026-02-04');
  });

  it('adds months with last-day-of-month anchor adjustment', () => {
    // Jan 31 + 1 month must land on Feb 28/29, not Mar 3.
    expect(addMonths('2026-01-31', 1)).toBe('2026-02-28');
    expect(addMonths('2024-01-31', 1)).toBe('2024-02-29'); // leap year
  });

  it('adds months that wrap year', () => {
    expect(addMonths('2026-11-15', 2)).toBe('2027-01-15');
  });

  it('adds years with Feb 29 anchor adjustment', () => {
    // 2024 is a leap year; +1 year from Feb 29 must land on Feb 28 (2025).
    expect(addYears('2024-02-29', 1)).toBe('2025-02-28');
    // +4 years lands on the next leap year.
    expect(addYears('2024-02-29', 4)).toBe('2028-02-29');
  });

  it('applies a period spec uniformly', () => {
    expect(applyPeriod('2026-01-01', { unit: 'days',   count: 30  })).toBe('2026-01-31');
    expect(applyPeriod('2026-01-01', { unit: 'months', count: 3   })).toBe('2026-04-01');
    expect(applyPeriod('2026-01-01', { unit: 'years',  count: 12  })).toBe('2038-01-01');
  });

  it('daysBetween returns positive for future, negative for past', () => {
    const now = new Date(2026, 4, 8);
    expect(daysBetween('2026-05-15', now)).toBe(7);
    expect(daysBetween('2026-04-08', now)).toBe(-30);
  });
});

describe('catalog integrity', () => {
  it('every filing type id is unique', () => {
    const ids = FILING_TYPES.map((t) => t.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('getFilingType returns the right entry', () => {
    expect(getFilingType('art-65-possession')?.period).toEqual({ unit: 'years', count: 12 });
    expect(getFilingType('does-not-exist')).toBeUndefined();
  });
});

describe('calculate - simple articles', () => {
  it('Art. 65 (12-year possession)', () => {
    const result = calculate({
      filingTypeId: 'art-65-possession',
      triggerDate: '2010-06-01',
      now: new Date(2026, 4, 8),
    });
    expect(result.deadline).toBe('2022-06-01');
    expect(result.daysRemaining).toBeLessThan(0);
    expect(result.warnings.some((w) => /already passed/i.test(w))).toBe(true);
    expect(result.steps).toEqual([]);
  });

  it('Art. 137 (3-year residual)', () => {
    const result = calculate({
      filingTypeId: 'art-137-residual',
      triggerDate: '2024-05-08',
      now: new Date(2026, 4, 8),
    });
    expect(result.deadline).toBe('2027-05-08');
    expect(result.daysRemaining).toBeGreaterThan(360);
  });

  it('A&C §34 (3 months)', () => {
    const result = calculate({
      filingTypeId: 'arb-s34',
      triggerDate: '2026-04-01',
      now: new Date(2026, 4, 8),
    });
    expect(result.deadline).toBe('2026-07-01');
  });

  it('flags weekend deadlines', () => {
    // Pick a trigger such that +90 days lands on a weekend.
    // 2026-02-01 + 90 days = 2026-05-02 (Saturday).
    const result = calculate({
      filingTypeId: 'art-116-civil-appeal-hc',
      triggerDate: '2026-02-01',
      now: new Date(2026, 0, 1),
    });
    expect(result.deadline).toBe('2026-05-02');
    expect(result.warnings.some((w) => /Saturday|Sunday/.test(w))).toBe(true);
  });

  it('rejects unknown filing types', () => {
    expect(() => calculate({ filingTypeId: 'nope', triggerDate: '2026-01-01' }))
      .toThrowError(/Unknown filing type/);
  });

  it('rejects malformed dates', () => {
    expect(() => calculate({ filingTypeId: 'art-137-residual', triggerDate: '01/01/2026' }))
      .toThrow();
  });
});

describe('calculate - NI Act §138 ladder (build-docs/features/limitation-ladder-fix.md)', () => {
  const ladder = (triggerDate: string, noticeReceivedDate?: string, now = new Date(2025, 0, 1)) =>
    calculate({ filingTypeId: 'ni138-dishonor', triggerDate, noticeReceivedDate, now });

  it('AC1: matches Saketh India (1999) 3 SCC 1 - notice served 29 Sep, 15 days end 14 Oct, file by 15 Nov', () => {
    const r = ladder('1995-09-10', '1995-09-29', new Date(1995, 8, 30));
    expect(r.steps.map((s) => s.date)).toEqual(['1995-10-10', '1995-10-14', '1995-10-15', '1995-11-15']);
    expect(r.deadline).toBe('1995-11-15');
    expect(r.steps.some((s) => /estimate/.test(s.label))).toBe(false);
  });

  it('AC2: without the receipt date the later steps are marked as an estimate from day 30', () => {
    const r = ladder('2026-01-01');
    expect(r.steps.map((s) => s.date)).toEqual(['2026-01-31', '2026-02-15', '2026-02-16', '2026-03-16']);
    expect(r.steps.slice(1).every((s) => /\(estimate\)/.test(s.label))).toBe(true);
    expect(r.warnings.some((w) => /assume the drawer received the notice on 2026-01-31/.test(w))).toBe(true);
  });

  it('AC3: one calendar month, not 30 days - 31 Jan cause of action gives 28 Feb', () => {
    const r = ladder('2026-01-02', '2026-01-15');
    expect(r.steps[2]!.date).toBe('2026-01-31');
    expect(r.deadline).toBe('2026-02-28');
  });

  it('AC4: a missed deadline points to the proviso to s.142(1)(b), never the CrPC', () => {
    const r = ladder('2024-01-01', '2024-01-20', new Date(2026, 4, 8));
    expect(r.daysRemaining).toBeLessThan(0);
    expect(r.warnings.some((w) => /proviso to §142\(1\)\(b\)/.test(w))).toBe(true);
    expect(r.warnings.join(' ')).not.toMatch(/CrPC|473/);
  });

  it('AC5: warns against filing before the cause of action (premature complaint)', () => {
    const r = ladder('2026-01-02', '2026-01-15', new Date(2026, 0, 20));
    expect(r.warnings.some((w) => /Do not file before 2026-01-31/.test(w))).toBe(true);
  });

  it('AC6: a receipt date before the bank memo is refused', () => {
    expect(() => ladder('2026-01-10', '2026-01-05')).toThrow(/before the bank/);
  });

  it('AC7: last day on a national holiday or weekend cites General Clauses Act s.10', () => {
    const holiday = ladder('2026-08-01', '2026-08-17', new Date(2026, 7, 1));
    expect(holiday.deadline).toBe('2026-10-02');
    expect(holiday.warnings.some((w) => /Gandhi Jayanti.*General Clauses Act s\.10/.test(w))).toBe(true);
    expect(closedDayReason('2026-01-26')).toBe('Republic Day');
    expect(closedDayReason('2026-11-22')).toBe('a Sunday');
    expect(closedDayReason('2026-11-23')).toBeNull();
  });

  it('AC8: notes name the cases and say which holidays are not checked', () => {
    const notes = getFilingType('ni138-dishonor')!.notes!.join(' ');
    expect(notes).toMatch(/Saketh India/);
    expect(notes).toMatch(/refused or unclaimed/);
    expect(notes).toMatch(/Check the court calendar/);
  });
});

// QA 2026-12-29: periods the Limitation Act states in days were stored as
// months, and several article numbers were wrong.
describe('matter-type rules (computeDeadline) - legal correctness', () => {
  const now = new Date(2026, 5, 1);
  const due = (matterType: string, computedFrom: string) =>
    computeDeadline({ matterType, computedFrom, now }).deadline;

  it('Art. 116(a): 90 days, not 3 months - decree 01-06-2026 gives 30-08-2026', () => {
    expect(due('First appeal to High Court (civil)', '2026-06-01')).toBe('2026-08-30');
  });

  it('day-based periods: 116(b), 117, 122, 123, 124 = 30 days; 131, SLP = 90 days; ITAT = 60 days', () => {
    expect(due('First appeal to subordinate civil court', '2026-01-31')).toBe('2026-03-02');
    expect(due('Letters Patent / intra-court appeal', '2026-01-31')).toBe('2026-03-02');
    expect(due('Restoration of suit dismissed for default', '2026-01-31')).toBe('2026-03-02');
    expect(due('Setting aside an ex parte decree', '2026-01-31')).toBe('2026-03-02');
    expect(due('Review application', '2026-01-31')).toBe('2026-03-02');
    expect(due('Civil revision application', '2026-06-01')).toBe('2026-08-30');
    expect(due('Special Leave Petition (civil)', '2026-06-01')).toBe('2026-08-30');
    expect(due('Income-Tax appeal to ITAT', '2026-01-01')).toBe('2026-03-02');
    expect(due('Income-Tax appeal to CIT(A)', '2026-01-31')).toBe('2026-03-02');
  });

  it('every rule whose notes state "N days" stores exactly that as periodDays (no months)', () => {
    for (const r of getRules()) {
      const m = /^(\d+) days\b/.exec(r.notes ?? '');
      if (!m) continue;
      expect(r.periodDays, r.matterType).toBe(Number(m[1]));
      expect(r.periodMonths, r.matterType).toBe(0);
    }
  });

  it('both modes agree for the articles they share', () => {
    const pairs: Array<[string, string]> = [
      ['art-116-civil-appeal-hc', 'First appeal to High Court (civil)'],
      ['art-116-civil-appeal-other', 'First appeal to subordinate civil court'],
      ['art-117-letters-patent', 'Letters Patent / intra-court appeal'],
      ['art-124-review', 'Review application'],
      ['art-131-revision', 'Civil revision application'],
      ['art-122-restoration', 'Restoration of suit dismissed for default'],
      ['art-123-ex-parte', 'Setting aside an ex parte decree'],
      ['art-133-slp', 'Special Leave Petition (civil)'],
      ['art-19-money-lent', 'Recovery of money lent (loan)'],
      ['art-18-work-done', 'Price of work done'],
      ['art-23-money-paid', 'Money paid on behalf of the defendant'],
      ['art-14-goods-sold', 'Price of goods sold and delivered'],
      ['art-35-demand-instrument', 'Suit on a cheque or promissory note payable on demand'],
      ['art-55-breach', 'Compensation for breach of contract (general)'],
      ['art-113-tort-other', 'Compensation for tort with no specific article'],
      ['art-72-statutory-act', 'Compensation for an act done under a statute'],
      ['art-74-malicious-prosecution', 'Compensation for malicious prosecution'],
      ['mv-166-mact', 'Motor accident claim (MACT)'],
      ['art-65-possession', 'Possession of immovable property based on title'],
      ['arb-s34', 'Application to set aside arbitral award (§34 A&C Act)'],
    ];
    for (const trigger of ['2026-01-31', '2026-06-01', '2024-02-29']) {
      for (const [id, matterType] of pairs) {
        expect(due(matterType, trigger), `${id} / ${matterType} from ${trigger}`)
          .toBe(calculate({ filingTypeId: id, triggerDate: trigger, now }).deadline);
      }
    }
  });

  it('article numbers match the Schedule (Art. 19 money lent, 18 work done, 23 money paid, 113 residuary tort)', () => {
    expect(getRule('Recovery of money lent (loan)')!.section).toBe('Article 19');
    expect(getRule('Price of work done')!.section).toBe('Article 18');
    expect(getRule('Money paid on behalf of the defendant')!.section).toBe('Article 23');
    expect(getRule('Compensation for tort with no specific article')!.section).toMatch(/^Article 113/);
    expect(getRule('Compensation for personal injury (not a motor accident)')!.section).toMatch(/^Article 113/);
    expect(getRule('Share in joint family property after exclusion')!.computedFrom).toMatch(/became known/);
    expect(getFilingType('art-19-money-lent')!.reference).toMatch(/Art\. 19$/);
    expect(getFilingType('art-23-money-paid')!.label).toMatch(/Money paid for the defendant/);
    // Art. 72 is acts under a statute, not a general tort article.
    expect(FILING_TYPES.some((t) => /Compensation for tort \(Art\. 72\)/.test(t.label))).toBe(false);
    expect(getRules().some((r) => /Article 18/.test(r.section) && /money lent/i.test(r.notes ?? ''))).toBe(false);
  });

  it('MV Act s.166(3): 6 months, and the note does not claim there is no outer limit', () => {
    expect(due('Motor accident claim (MACT)', '2026-06-01')).toBe('2026-12-01');
    const notes = getRule('Motor accident claim (MACT)')!.notes!;
    expect(notes).toMatch(/six months/);
    expect(notes).toMatch(/Bhagirathi Dash/);
    expect(JSON.stringify(getRules())).not.toMatch(/no outer bar/i);
  });

  it('warns when the deadline lands on a weekend', () => {
    // 2026-02-01 + 90 days = 2026-05-02 (Saturday).
    const r = computeDeadline({ matterType: 'First appeal to High Court (civil)', computedFrom: '2026-02-01', now });
    expect(r.deadline).toBe('2026-05-02');
    expect(r.warnings.some((w) => /Saturday/.test(w))).toBe(true);
  });
});

describe('matter-type NI §138 rule - no single confident deadline', () => {
  const now = new Date(2026, 0, 1);

  it('without the notice date it is flagged as an estimate and shows the ladder', () => {
    const r = computeDeadline({ matterType: 'Complaint under §138 NI Act (full ladder)', computedFrom: '2026-01-01', now });
    expect(r.isEstimate).toBe(true);
    expect(r.steps.map((s) => s.date)).toEqual(['2026-01-31', '2026-02-15', '2026-02-16', '2026-03-16']);
    expect(r.warnings.some((w) => /assume the drawer received the notice/.test(w))).toBe(true);
  });

  it('with the notice date it matches the filing-type ladder exactly (Saketh India)', () => {
    const viaRule = computeDeadline({
      matterType: 'Complaint under §138 NI Act (full ladder)',
      computedFrom: '1995-09-10', noticeReceivedDate: '1995-09-29', now: new Date(1995, 8, 30),
    });
    expect(viaRule.isEstimate).toBe(false);
    expect(viaRule.deadline).toBe('1995-11-15');
    const viaFiling = calculate({ filingTypeId: 'ni138-dishonor', triggerDate: '1995-09-10', noticeReceivedDate: '1995-09-29', now: new Date(1995, 8, 30) });
    expect(viaRule.steps).toEqual(viaFiling.steps);
  });

  it('the rule no longer stores a flat 75-day period', () => {
    const rule = getRule('Complaint under §138 NI Act (full ladder)')!;
    expect(rule.ladder).toBe('ni138');
    expect(rule.periodDays ?? 0).toBe(0);
  });
});
