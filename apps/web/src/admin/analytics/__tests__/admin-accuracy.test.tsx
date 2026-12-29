/** admin-accuracy.md: the visit → paying funnel is one cohort, the sign-up
 *  rate is "per 100 visitors" and capped, "within 24 h" says its base, and a
 *  to-do card shows its labelled second line. Static render, no network. */
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { AnalyticsFunnelStep, CommandBucket, LeadResponseTime } from '@lexdraft/types';
import { Funnel, splitFunnel } from '../Funnel';
import { fmtPer100 } from '../format';
import { responseShare } from '../CallList';
import { sortBuckets } from '../NeedsAttention';

const step = (key: AnalyticsFunnelStep['key'], count: number, context?: boolean): AnalyticsFunnelStep => ({ key, label: key, count, previous: null, ...(context ? { context } : {}) });

describe('funnel: one cohort of sign-ups', () => {
  const steps = [step('visited', 40, true), step('signup_started', 9, true), step('signed_up', 10), step('demo_booked', 3), step('paid', 2), step('first_draft', 6)];

  it('context numbers apart from the cohort steps; old API builds fall back on the keys', () => {
    expect(splitFunnel(steps).context.map((s) => s.key)).toEqual(['visited', 'signup_started']);
    expect(splitFunnel(steps.map(({ context: _c, ...s }) => s)).cohort.map((s) => s.key)).toEqual(['signed_up', 'demo_booked', 'paid', 'first_draft']);
  });

  it('shares are of the sign-ups and never "of the step before"', () => {
    const html = renderToStaticMarkup(<Funnel steps={steps} compare={false} />);
    expect(html).toContain('30% of the sign-ups');
    expect(html).toContain('20% of the sign-ups');
    expect(html).toContain('60% of the sign-ups');
    expect(html).not.toContain('of the step before');
    expect(html).toContain('Sign-ups per 100 visitors');
    expect(html).toContain('25'); // 10 per 40 visitors
  });

  it('nobody signed up: says so instead of empty bars', () => {
    expect(renderToStaticMarkup(<Funnel steps={[step('visited', 5, true), step('signed_up', 0)]} compare={false} />)).toContain('Nobody signed up');
  });
});

describe('sign-ups per 100 visitors', () => {
  it.each([[3, 100, '3.0'], [1, 7, '14'], [12, 10, '100+'], [5, 0, '—'], [0, 50, '0.0']])('%i sign-ups, %i visitors → %s', (s, v, out) => {
    expect(fmtPer100(s, v)).toBe(out);
  });
});

describe('lead response time', () => {
  const r: LeadResponseTime = { days: 90, leads: 12, contacted: 6, uncontacted: 6, medianHours: 5, within24hRate: 0.4, leadsOver24h: 10 };
  it('within 24 h is a share of the leads at least a day old', () => {
    expect(responseShare(r)).toBe('40% within 24 h of 10 leads at least a day old');
    expect(responseShare({ ...r, leadsOver24h: 0 })).toBe('no lead is a day old yet');
  });
});

describe('to-do card second line', () => {
  const bucket = (count: number, extra?: CommandBucket['extra']): CommandBucket => ({
    key: 'plans_ending', label: 'Plans ending in 7 days', hint: '', severity: 'today', count, items: [], to: '/admin/billing', ...(extra ? { extra } : {}),
  });
  it('a bucket with only free accounts ending is still open, not "all clear"', () => {
    const extra = { label: 'Free accounts ending in 14 days (not counted above)', count: 2, items: [], to: '/admin/complimentary' };
    expect(sortBuckets([bucket(0, extra)]).open).toHaveLength(1);
    expect(sortBuckets([bucket(0)]).clear).toHaveLength(1);
  });
});

