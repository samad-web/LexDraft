/** Review round 5 (admin-accuracy.md): the web side of the rules — one meaning per number,
 *  links that open the same count, and plain words where data is not tracked. */
import { describe, expect, it } from 'vitest';
import type { AdminAiSpend } from '@lexdraft/types';
import { errorLogParams } from '../ErrorLogView';
import { paidText } from '../BillingView';
import { needsActionRows, DEMO_ACTION_LABEL } from '../DemoRequestsView';
import { activeWindowNote, notPaidBreakdown } from '../AdminDashboardView';
import { spendDiffNote } from '../AiSpendCard';
import { auditActionLabel, auditPayloadLines } from '../audit-format';
import { fmtLastActive, noActivityText } from '../../dates';
import { itemMeta } from '../../analytics/NeedsAttention';
import { appUseText } from '../../analytics/format';

describe('K: the errors card and the Error log show the same count', () => {
  const now = Date.parse('2026-12-30T10:00:00Z');
  it('reads 24 h, unresolved, server faults from the link', () => {
    const p = errorLogParams(new URLSearchParams('hours=24&resolved=false&kind=faults'), now);
    expect(p).toEqual({ tab: 'unresolved', kind: 'faults', status: '', hours: 24, since: '2026-12-29T10:00:00.000Z' });
  });
  it('the 403 line opens user messages with status 403', () => {
    const p = errorLogParams(new URLSearchParams('hours=24&resolved=false&kind=user&status=403'), now);
    expect(p.kind).toBe('user');
    expect(p.status).toBe('403');
  });
  it('no or bad values fall back to the old defaults (no time window)', () => {
    expect(errorLogParams(new URLSearchParams(''), now)).toEqual({ tab: 'unresolved', kind: 'faults', status: '', hours: null, since: undefined });
    expect(errorLogParams(new URLSearchParams('hours=-3&kind=nope&status=999'), now).hours).toBeNull();
  });
});

describe('E: step 3 names new and renewals, no "in order"', () => {
  it('splits paid', () => {
    expect(paidText(10, { new: 7, renewals: 3, packs: 0 })).toBe('10 paid (7 new, 3 renewals)');
    expect(paidText(2, { new: 1, renewals: 0, packs: 1 })).toBe('2 paid (1 new, 1 credit pack)');
    expect(paidText(5, null)).toBe('5 paid');
    expect(paidText(0, { new: 0, renewals: 0, packs: 0 })).toBe('0 paid');
  });
});

describe('D: demos needing action', () => {
  const rows = [{ id: 'a', needsAction: 'time_passed' as const }, { id: 'b', needsAction: null }, { id: 'c', needsAction: 'not_scheduled' as const }];
  it('filters only when asked', () => {
    expect(needsActionRows(rows, false)).toHaveLength(3);
    expect(needsActionRows(rows, true).map((r) => r.id)).toEqual(['a', 'c']);
  });
  it('labels the two cases', () => {
    expect(DEMO_ACTION_LABEL.time_passed).toMatch(/Time passed/);
    expect(DEMO_ACTION_LABEL.not_scheduled).toMatch(/Not scheduled/);
  });
});

describe('G: last active unknown before tracking began', () => {
  it('older accounts read "Not tracked before 29 Dec 2026", newer "No activity yet"', () => {
    expect(noActivityText()).toBe('Not tracked before 29 Dec 2026');
    expect(noActivityText('2026-12-10T10:00:00Z')).toBe('Not tracked before 29 Dec 2026');
    expect(noActivityText('2026-12-29T10:00:00Z')).toBe('No activity yet');
    expect(fmtLastActive(null, false)).toBe('Not tracked before 29 Dec 2026');
  });
  it('WAU/MAU carry a partial note when the window starts before tracking', () => {
    expect(activeWindowNote('last 30 days', true)).toBe('last 30 days · partial: tracking since 29 Dec');
    expect(activeWindowNote('last 7 days', false)).toBe('last 7 days');
  });
});

describe('H: the "totals differ" note only when they differ', () => {
  const spend = (inr: number): AdminAiSpend => ({
    budgetUsd: null, alertPcts: [], autopause: false, monthStart: '2026-12-01', paused: false,
    provider: null, providerError: null, estimate: { usd: 0, inr }, usdInr: 85, usedPct: null,
  });
  it('null when equal (under ₹1), a note when not', () => {
    expect(spendDiffNote(500, spend(500.4))).toBeNull();
    expect(spendDiffNote(500, spend(700))).toMatch(/differs/);
    expect(spendDiffNote(500, undefined)).toBeNull();
  });
});

describe('J: audit rows read as words', () => {
  it('call logged and demo status', () => {
    expect(auditActionLabel('sales.contact.log', { outcome: 'no_answer' })).toBe('Call logged: No answer');
    expect(auditActionLabel('sales.contact.log')).toBe('Call logged');
    expect(auditActionLabel('demo.status', { status: 'demoed', before: 'new' })).toBe('Demo booking set to Demo done');
    expect(auditActionLabel('demo.status')).toBe('Demo booking status changed');
    const lines = auditPayloadLines({ status: 'demoed', before: 'contacted' });
    expect(lines.map((l) => l.value)).toEqual(['Demo done', 'Contacted']);
  });
});

describe('N: smaller wording', () => {
  it('"Late since" joins the day; without a day it reads "Late"', () => {
    const now = new Date('2026-12-30T04:00:00Z');
    expect(itemMeta({ detail: 'Late since', at: '2026-12-27T06:00:00Z' }, now)).toBe('Late since 27 Dec, 11:30 am');
    // Review round 5c: the time first, then the day word.
    expect(itemMeta({ detail: 'Late since', at: '2026-12-29T18:58:00Z' }, now)).toBe('Late since 12:28 am today');
    expect(itemMeta({ detail: 'Late since', at: '2026-12-29T10:40:00Z' }, now)).toBe('Late since 29 Dec, 4:10 pm');
    expect(itemMeta({ detail: 'Late since', at: '2026-12-29' }, now)).toBe('Late since 29 Dec');
    expect(itemMeta({ detail: 'Plan · free until', at: '2027-01-04' }, now)).toContain('free until');
    expect(itemMeta({ detail: 'Asha · Late since', at: null }, now)).toBe('Asha · Late');
  });
  it('never paid is split by how far they got', () => {
    const u = { byStatus: { unpaid: 12, trial: 0, trial_ended: 0, past_due: 2 }, unpaidSplit: { checkout: 4, planNoCheckout: 0, noPlan: 8 } };
    expect(notPaidBreakdown(u as never)).toBe('12 never paid (8 never picked a plan, 4 left at the payment page) · 2 payment failed');
  });
  it('app use is shown apart from visitors', () => {
    expect(appUseText({ sessions: 42, staffSessions: 6 })).toBe('App use (signed-in screens): 42 sessions · 6 on staff screens · not counted as visitors · iPhone app sessions can include DifAi staff (not linked to an account yet)');
    expect(appUseText({ sessions: 1, staffSessions: 0 })).toBe('App use (signed-in screens): 1 session · not counted as visitors · iPhone app sessions can include DifAi staff (not linked to an account yet)');
    expect(appUseText({ sessions: 0, staffSessions: 0 })).toBe('App use (signed-in screens): 0 sessions · not counted as visitors');
  });
});
