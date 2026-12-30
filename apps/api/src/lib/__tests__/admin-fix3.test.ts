// admin-accuracy.md "Fix round 3": one sign-up set, accounts made by DifAi, real money only,
// day-only last active, free-account leads treated as converted, the call list's off-list leads.
import { describe, expect, it } from 'vitest';
import { isRealMoney, realInvoice, realMoney } from '../internal-accounts';
import { CREATED_BY_DIFAI_WINDOW_MIN, createdByDifai, isCreatedByDifai, istLastDays, signupFirm, signupsIn } from '../signups';
import { ACTIVITY_TRACKING_SINCE, lastActiveFields, lastActiveOf, userLastActiveDayOnly } from '../last-active';
import { isLeadNotContacted, leadHasFreeAccount, leadNotContacted } from '../sales/person-contact';
import { offListReasons } from '../../services/admin-command.service';

/** A stand-in for postgres-js that renders fragments to text, so the SQL can be checked. */
type Frag = { text: string };
const fake = ((strings: TemplateStringsArray | string, ...vals: unknown[]): Frag => {
  if (typeof strings === 'string') return { text: strings }; // sql('alias'): an identifier
  let t = strings[0] ?? '';
  vals.forEach((v, i) => {
    t += v && typeof v === 'object' && 'text' in (v as object) ? (v as Frag).text : '$';
    t += strings[i + 1] ?? '';
  });
  return { text: t.replace(/\s+/g, ' ') };
}) as unknown as Parameters<typeof realMoney>[0] & { unsafe: (s: string) => Frag };
(fake as unknown as { unsafe: (s: string) => Frag }).unsafe = (s: string) => ({ text: s });
const text = (f: unknown) => (f as Frag).text;
const LISTS = { emails: [], phones: [] };

describe('D6: a payment with no amount is not real money', () => {
  it('SQL defaults a missing amount to 0, not ₹1.01', () => {
    const t = text(realMoney(fake, 'e'));
    expect(t).toContain("coalesce(e.amount_paise, e.amount_inr * 100, 0) > 100");
    expect(t).not.toContain('101');
  });
  it.each([
    [{ provider: 'razorpay', amount_paise: 82482 }, true],
    [{ provider: 'razorpay', amount_paise: null, amount_inr: 699 }, true],
    [{ provider: 'razorpay', amount_paise: null, amount_inr: null }, false],
    [{ provider: 'razorpay' }, false],
    [{ provider: 'razorpay', amount_paise: 100 }, false],
    [{ provider: 'test', amount_paise: 82482 }, false],
  ])('%j → %s', (e, real) => {
    expect(isRealMoney(e)).toBe(real);
  });
});

describe('D4: "Paid in total" counts real-money invoices only', () => {
  it('leaves out a ₹1 invoice and one for a simulated payment', () => {
    const t = text(realInvoice(fake, 'i'));
    expect(t).toContain('coalesce(i.total_paise, 0) > 100');
    expect(t).toContain("rie.provider_ref = i.razorpay_payment_id and rie.provider = 'test'");
  });
});

describe('P4: accounts DifAi made itself are not sign-ups; a later free account is', () => {
  const made = '2026-12-04T10:00:00Z';
  it('a free account given minutes after the firm was made = made by DifAi', () => {
    expect(isCreatedByDifai({ createdAt: made, complimentaryGrantedAt: '2026-12-04T10:03:00Z' })).toBe(true);
    expect(isCreatedByDifai({ createdAt: made, firstComplimentaryEventAt: '2026-12-04T10:09:59Z' })).toBe(true);
  });
  it('a self sign-up on 4 Dec who got a free account later is still a sign-up', () => {
    expect(isCreatedByDifai({ createdAt: made, complimentaryGrantedAt: '2026-12-28T09:00:00Z' })).toBe(false);
    expect(isCreatedByDifai({ createdAt: made })).toBe(false);
  });
  it('an explicit marker (admin "Create firm" / Free accounts "new") wins', () => {
    expect(isCreatedByDifai({ createdAt: made, auditCreated: true })).toBe(true);
  });
  it('the SQL reads the audit markers, then the 10-minute rule', () => {
    const t = text(createdByDifai(fake, 'f'));
    expect(t).toContain("cda.action = 'firm.create'");
    expect(t).toContain("cda.action = 'firm.complimentary.grant' and cda.payload->>'mode' = 'new'");
    expect(t).toContain('f.complimentary_granted_at <= f.created_at + make_interval(mins => $)');
    expect(CREATED_BY_DIFAI_WINDOW_MIN).toBe(10);
  });
  it('the sign-up rule no longer drops every complimentary firm', () => {
    const t = text(signupFirm(fake, LISTS));
    expect(t).not.toContain('f.complimentary, false');
    expect(t).toContain('not coalesce(f.free_plan, false)');
    expect(t).toContain('cda.action');
  });
});

describe('D1: one sign-up set, India calendar days', () => {
  it('the set is the founder of each firm, created in the window', () => {
    const t = text(signupsIn(fake, new Date(0), new Date(1), LISTS));
    expect(t).toContain('order by su0.created_at asc, su0.id asc limit 1');
    expect(t).toContain('su.created_at >= $ and su.created_at < $');
  });
  it('the last 30 India days run from midnight IST 29 days ago to midnight IST tomorrow', () => {
    const w = istLastDays(30, new Date('2026-12-30T20:00:00Z')); // 31 Dec 01:30 IST
    expect(w.from).toBe('2026-12-02');
    expect(w.to).toBe('2026-12-31');
    expect(w.start.toISOString()).toBe('2026-12-01T18:30:00.000Z');
    expect(w.end.toISOString()).toBe('2026-12-31T18:30:00.000Z');
  });
});

describe('P6: a day-only last active shows the day, not "12:00 am"', () => {
  it('the active day wins only when no moment is on or after it', () => {
    expect(lastActiveOf([null, '2026-12-20T08:00:00Z'], '2026-12-25')).toEqual({ at: '2026-12-24T18:30:00.000Z', dayOnly: true });
    expect(lastActiveOf(['2026-12-25T09:15:00Z'], '2026-12-25')).toEqual({ at: '2026-12-25T09:15:00.000Z', dayOnly: false });
    expect(lastActiveOf([null], null)).toEqual({ at: null, dayOnly: false });
  });
  it('the API carries the flag', () => {
    expect(lastActiveFields(new Date('2026-12-24T18:30:00Z'), true)).toEqual({ lastActiveAt: '2026-12-24T18:30:00.000Z', lastActiveDayOnly: true });
    expect(lastActiveFields(null, true)).toEqual({ lastActiveAt: null, lastActiveDayOnly: false });
    expect(text(userLastActiveDayOnly(fake, 'u'))).toContain('is not null and (greatest(u.last_seen_at');
  });
  it('one tracking-started date', () => {
    expect(ACTIVITY_TRACKING_SINCE).toBe('2026-12-29');
  });
});

describe('P9: a lead whose firm has a free account is treated like converted', () => {
  const old = { stage: 'NEW', createdAt: '2026-12-01T00:00:00Z', lastContactAt: null };
  it('is not "nobody has contacted"', () => {
    expect(isLeadNotContacted(old, new Date('2026-12-30T00:00:00Z'))).toBe(true);
    expect(isLeadNotContacted({ ...old, freeAccount: true }, new Date('2026-12-30T00:00:00Z'))).toBe(false);
  });
  it('the SQL rule checks FREE_NOW on the lead\'s firm or its user\'s firm', () => {
    expect(text(leadNotContacted(fake, 'l'))).toContain('not coalesce(exists (select 1 from firms f');
    const t = text(leadHasFreeAccount(fake, 'l'));
    expect(t).toContain('f.id = l.firm_id or f.id = (select lfu.firm_id from users lfu where lfu.id = l.user_id)');
    expect(t).toContain('f.complimentary and f.status');
  });
});

describe('D2: why some uncontacted leads are not on the call list', () => {
  it('splits them by demo booker without a sign-up, other no sign-up, signed up but not listed', () => {
    const leads = [
      { id: 'a', user_id: 'u1', demo_request_id: null, source: 'SIGNUP' }, // on the list
      { id: 'b', user_id: null, demo_request_id: 'd1', source: 'DEMO' },
      { id: 'c', user_id: null, demo_request_id: null, source: 'WHATSAPP' },
      { id: 'd', user_id: 'u2', demo_request_id: null, source: 'SIGNUP' }, // paying, not on the list
    ];
    expect(offListReasons(leads, new Set(['a']))).toEqual({ demoNoSignup: 1, noSignup: 1, signedUpNotListed: 1 });
    expect(offListReasons(leads.slice(0, 1), new Set(['a']))).toEqual({ demoNoSignup: 0, noSignup: 0, signedUpNotListed: 0 });
  });
});
