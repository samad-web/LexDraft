/** Admin review round 5 (build-docs/features/admin-accuracy.md): the pure rules behind the fixes. */
import { describe, expect, it } from 'vitest';
import {
  CONTACT_STAGE_TITLE_PATTERNS, DEMO_CONTACT_TITLES, demoContactTitle, isLeadNotContacted, isPersonContactActivity, isPersonContactStage,
} from '../sales/person-contact';
import { isFollowUpDue } from '../sales/follow-up';
import { STAGES } from '../sales/stages';
import { planRanOutDay, type FirmStatusInput } from '../firm-status';
import { plansEndedIn } from '../plans-ended';
import { demoActionReason } from '../demo-action';
import { activityPartial, isSignedInPath, buildOverview, type OverviewRaw } from '../../services/admin-analytics.service';
import { parsePeriod } from '../analytics-period';
import { SALES_LEAD_ACTIONS, auditIdsToResolve, salesAuditTargetType } from '../../services/audit-names.service';
import { aiUsageWindow } from '../../routes/admin.routes';
import { istLastDays } from '../signups';
import { PAID_SPLIT, STATUS_KINDS } from '../../services/admin-billing.service';

const now = new Date('2026-12-30T06:00:00Z'); // 11:30 am IST
const hour = 3600_000;
const day = 24 * hour;

describe('A: contact by a person includes their own stage move or demo update', () => {
  it('moving to Contacted or a later stage is contact; Lost / Disqualified / New are not', () => {
    for (const s of ['CONTACTED', 'QUALIFIED', 'DEMO_BOOKED', 'DEMO_DONE', 'PLAN_CHOSEN', 'WON']) expect(isPersonContactStage(s)).toBe(true);
    for (const s of ['NEW', 'LOST', 'DISQUALIFIED']) expect(isPersonContactStage(s)).toBe(false);
  });

  it('a stage-change row counts only with a person on it and a contact stage as the target', () => {
    expect(isPersonContactActivity({ type: 'STAGE_CHANGE', title: 'Stage New → Contacted', userId: 'u1' })).toBe(true);
    expect(isPersonContactActivity({ type: 'STAGE_CHANGE', title: 'Stage Contacted → Demo booked', userId: 'u1' })).toBe(true);
    expect(isPersonContactActivity({ type: 'STAGE_CHANGE', title: 'Stage Plan chosen → Paid', userId: 'u1' })).toBe(true);
    // An automation or the system (no user): not contact.
    expect(isPersonContactActivity({ type: 'STAGE_CHANGE', title: 'Stage New → Demo booked', userId: null })).toBe(false);
    // Moved to Lost by a person: not contact.
    expect(isPersonContactActivity({ type: 'STAGE_CHANGE', title: 'Stage New → Lost', userId: 'u1' })).toBe(false);
  });

  it('the SQL patterns match the titles moveStage writes', () => {
    const like = (pattern: string, s: string) => new RegExp(`^${pattern.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/%/g, '.*')}$`).test(s);
    const title = `Stage ${STAGES.NEW.label} → ${STAGES.CONTACTED.label}`;
    expect(CONTACT_STAGE_TITLE_PATTERNS.some((p) => like(p, title))).toBe(true);
    expect(CONTACT_STAGE_TITLE_PATTERNS.some((p) => like(p, `Stage ${STAGES.NEW.label} → ${STAGES.LOST.label}`))).toBe(false);
  });

  it('a linked demo set to contacted, done or won by a person is contact; lost / missed / new are not', () => {
    expect(demoContactTitle('contacted')).toBe('Demo request set to Contacted');
    expect(demoContactTitle('demoed')).toBe('Demo request set to Demo done');
    expect(demoContactTitle('won')).toBe('Demo request set to Won');
    for (const s of ['lost', 'missed', 'new']) expect(demoContactTitle(s)).toBeNull();
    for (const t of DEMO_CONTACT_TITLES) {
      expect(isPersonContactActivity({ type: 'SYSTEM', title: t, userId: 'u1' })).toBe(true);
      expect(isPersonContactActivity({ type: 'SYSTEM', title: t, userId: null })).toBe(false);
    }
  });

  it('calls and messages keep their rule', () => {
    expect(isPersonContactActivity({ type: 'CALL', title: 'Call: Spoke to them', userId: 'u1' })).toBe(true);
    expect(isPersonContactActivity({ type: 'CALL', title: 'Call: No answer', userId: 'u1' })).toBe(false);
    expect(isPersonContactActivity({ type: 'MESSAGE', title: 'WhatsApp message sent', userId: null })).toBe(false);
    expect(isPersonContactActivity({ type: 'MESSAGE', title: 'WhatsApp sent from a phone (x)', userId: null })).toBe(true);
  });

  it('an old lead moved on by a person (no last_contact_at) is not "nobody has contacted"', () => {
    const lead = { stage: 'DEMO_BOOKED', createdAt: new Date(now.getTime() - 3 * day), lastContactAt: null };
    expect(isLeadNotContacted(lead, now)).toBe(true);
    expect(isLeadNotContacted({ ...lead, personContact: true }, now)).toBe(false);
  });
});

describe('B: follow-ups due = the Overview card rule', () => {
  it('open lead, follow-up before the end of today (IST)', () => {
    expect(isFollowUpDue({ stage: 'QUALIFIED', nextFollowUpAt: new Date(now.getTime() - hour) }, now)).toBe(true);
    // 11:00 pm IST today: still today.
    expect(isFollowUpDue({ stage: 'NEW', nextFollowUpAt: new Date('2026-12-30T17:30:00Z') }, now)).toBe(true);
    // 00:30 am IST tomorrow: not yet.
    expect(isFollowUpDue({ stage: 'NEW', nextFollowUpAt: new Date('2026-12-30T19:00:00Z') }, now)).toBe(false);
    expect(isFollowUpDue({ stage: 'WON', nextFollowUpAt: new Date(now.getTime() - hour) }, now)).toBe(false);
    expect(isFollowUpDue({ stage: 'LOST', nextFollowUpAt: new Date(now.getTime() - hour) }, now)).toBe(false);
    expect(isFollowUpDue({ stage: 'NEW', nextFollowUpAt: null }, now)).toBe(false);
  });
});

describe('C: Billing "Ended" = a paid plan ran out and was not renewed', () => {
  const base: FirmStatusInput = {
    internal: false, user_count: 1, status: 'active', plan_status: 'active', free_plan: false, complimentary: false,
    complimentary_until: null, complimentary_ended_at: null, renews_at: new Date('2026-12-20T00:00:00Z'), mrr_inr: 699,
    trial_ends_at: null, created_at: new Date('2026-10-01T00:00:00Z'), payment_problem: false,
  };
  it('counts only the renews_at rule', () => {
    expect(planRanOutDay(base, now)).toBe('2026-12-20');
    expect(planRanOutDay({ ...base, plan_status: 'cancelled' }, now)).toBeNull();
    expect(planRanOutDay({ ...base, complimentary: true, complimentary_ended_at: new Date('2026-12-20T00:00:00Z') }, now)).toBeNull();
    expect(planRanOutDay({ ...base, renews_at: new Date('2027-01-20T00:00:00Z') }, now)).toBeNull(); // still paying
    expect(planRanOutDay({ ...base, internal: true }, now)).toBeNull();
    expect(planRanOutDay({ ...base, payment_problem: true }, now)).toBeNull(); // payment failed, not ended
  });
  it('by the renewal day in the period', () => {
    const rows = [base, { ...base, renews_at: new Date('2026-11-10T00:00:00Z') }, { ...base, plan_status: 'cancelled' }];
    expect(plansEndedIn(rows, '2026-12-01', '2026-12-30', now)).toBe(1);
    expect(plansEndedIn(rows, null, null, now)).toBe(2);
  });
});

describe('D: demos needing action', () => {
  it('time passed over an hour ago, still new or contacted', () => {
    const d = { scheduledAt: new Date(now.getTime() - 2 * hour), submittedAt: new Date(now.getTime() - 3 * day), status: 'contacted' };
    expect(demoActionReason(d, now)).toBe('time_passed');
    expect(demoActionReason({ ...d, scheduledAt: new Date(now.getTime() - 30 * 60_000) }, now)).toBeNull();
    for (const status of ['demoed', 'won', 'lost', 'missed']) expect(demoActionReason({ ...d, status }, now)).toBeNull();
    expect(demoActionReason({ ...d, internal: true }, now)).toBeNull();
  });
  it('no time booked, still new after 24 hours', () => {
    const d = { scheduledAt: null, submittedAt: new Date(now.getTime() - 25 * hour), status: 'new' };
    expect(demoActionReason(d, now)).toBe('not_scheduled');
    expect(demoActionReason({ ...d, submittedAt: new Date(now.getTime() - 23 * hour) }, now)).toBeNull();
    expect(demoActionReason({ ...d, status: 'contacted' }, now)).toBeNull();
  });
});

describe('E: paid split', () => {
  it('every paid kind has a group', () => {
    for (const k of STATUS_KINDS.paid) expect(PAID_SPLIT[k]).toBeDefined();
    expect(PAID_SPLIT.subscription_active).toBe('new');
    expect(PAID_SPLIT.renewed).toBe('renewals');
  });
});

describe('F: visitors are prospects', () => {
  it('signed-in and staff screens are not prospect pages', () => {
    for (const p of ['/app', '/app/dashboard', '/sales', '/sales/leads/:id', '/admin', '/admin/billing']) expect(isSignedInPath(p)).toBe(true);
    for (const p of ['/', '/pricing', '/application-format', '/apparel', '/administrative-law', null]) expect(isSignedInPath(p)).toBe(false);
  });

  it('the overview carries the app use count apart from visitors', () => {
    const raw: OverviewRaw = {
      sessions: [], pathViews: [], signupStarted: [], people: [], visits: [],
      activity: { dau: 0, wau: 0, mau: 0, pdau: 0, pwau: 0, pmau: 0 },
      activeByDay: [], activeByPlatform: [], activeByDevice: [], trackingSince: null,
      activitySince: '2026-12-29', appUse: { sessions: 12, staffSessions: 3 },
    };
    const o = buildOverview(parsePeriod({ from: '2026-12-01', to: '2026-12-30' }, '2026-12-30'), raw);
    expect(o.appUse).toEqual({ sessions: 12, staffSessions: 3 });
    expect(o.kpis.visitors.value).toBe(0);
  });
});

describe('G: activity tracking started 29 Dec 2026', () => {
  it('WAU / MAU are partial while their window starts before tracking', () => {
    expect(activityPartial('2026-12-30', '2026-12-29')).toEqual({ wau: true, mau: true });
    expect(activityPartial('2027-01-04', '2026-12-29')).toEqual({ wau: false, mau: true });
    expect(activityPartial('2027-01-27', '2026-12-29')).toEqual({ wau: false, mau: false });
    expect(activityPartial('2027-01-28', '2026-12-29')).toEqual({ wau: false, mau: false });
    expect(activityPartial('2027-01-26', '2026-12-29')).toEqual({ wau: false, mau: true });
  });
});

describe('J: call logged and demo status are audited with names', () => {
  it('a logged call is a lead action (the lead name resolves)', () => {
    expect(SALES_LEAD_ACTIONS.has('sales.contact.log')).toBe(true);
    expect(salesAuditTargetType('sales.contact.log')).toBe('lead');
    const lead = '11111111-1111-4111-8111-111111111111';
    const demo = '22222222-2222-4222-8222-222222222222';
    const ids = auditIdsToResolve([
      { id: '1', actorUserId: '', actorEmail: '', action: 'sales.contact.log', targetType: 'lead', targetId: lead, payload: null, createdAt: '' },
      { id: '2', actorUserId: '', actorEmail: '', action: 'demo.status', targetType: 'demo_request', targetId: demo, payload: null, createdAt: '' },
    ]);
    expect(ids.leadIds).toEqual([lead]);
    expect(ids.demoIds).toEqual([demo]);
  });
});

describe('L: AI use windows are India calendar days', () => {
  it('"30 days" = today and the 29 India days before', () => {
    const w = aiUsageWindow({ days: 30 }, now);
    expect(w.start.toISOString()).toBe(istLastDays(30, now).start.toISOString());
    expect(w.start.toISOString()).toBe('2026-11-30T18:30:00.000Z');
    expect(w.end.toISOString()).toBe('2026-12-30T18:30:00.000Z');
  });
  it('`from` stays as given (the calendar month of the AI spend card)', () => {
    expect(aiUsageWindow({ from: '2026-12-01T00:00:00.000Z' }, now).start.toISOString()).toBe('2026-12-01T00:00:00.000Z');
  });
});
