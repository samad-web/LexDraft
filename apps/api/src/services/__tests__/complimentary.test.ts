import { beforeEach, describe, expect, it, vi } from 'vitest';

// Free (complimentary) accounts from the admin (complimentary-accounts.md):
// one transaction does what /root/make-comp-account.js did, plus the audit
// row, the lead and the follow-up tasks. No password is ever shown or kept
// in readable form. The SQL is faked: each statement is recorded with
// whether it ran inside the transaction.

interface Q { text: string; vals: unknown[]; inTx: boolean }
const h = vi.hoisted(() => ({
  queries: [] as Q[],
  /** Answers by a substring of the statement; first match wins. */
  answers: [] as Array<[string, unknown[]]>,
  mails: [] as Array<{ to: string; subject: string; body: string }>,
  balances: [] as string[],
}));

vi.mock('../../db/client', () => {
  const make = (inTx: boolean) => (strings: TemplateStringsArray, ...vals: unknown[]) => {
    const text = strings.join('?').replace(/\s+/g, ' ').trim();
    h.queries.push({ text, vals, inTx });
    const hit = h.answers.find(([k]) => text.includes(k));
    return Promise.resolve(hit ? hit[1] : []);
  };
  const sql = make(false) as unknown as Record<string, unknown>;
  sql.begin = async (cb: (tx: unknown) => Promise<unknown>) => cb(make(true));
  return { db: () => sql };
});
vi.mock('../auth.service', () => ({ resolveSystemRoleId: vi.fn(async () => '00000000-0000-4000-8000-0000000000aa') }));
vi.mock('../email.service', () => ({
  emailService: { send: vi.fn(async (m: { to: string; subject: string; body: string }) => { h.mails.push(m); return true; }) },
}));
vi.mock('../credit.service', () => ({ creditService: { balance: vi.fn(async (id: string) => { h.balances.push(id); return {}; }) } }));
vi.mock('../plan-status.service', () => ({ invalidatePlanStatusCache: vi.fn() }));
vi.mock('../permissions.service', () => ({ invalidatePermissionsCache: vi.fn() }));

import { accessEnd, complimentaryService, followUpTasks, signInSteps } from '../complimentary.service';

const ACTOR = { id: '00000000-0000-4000-8000-000000000001', email: 'support@example.test' };
const FIRM = '00000000-0000-4000-8000-0000000000f1';
const USER = '00000000-0000-4000-8000-0000000000u1'.replace('u', 'a');
const NOW = new Date('2026-12-29T06:00:00Z');
const KEY = '11111111-1111-4111-8111-111111111111';
const DAY = 86_400_000;

const q = (part: string) => h.queries.filter((x) => x.text.includes(part));

beforeEach(() => {
  h.queries.length = 0;
  h.answers.length = 0;
  h.mails.length = 0;
  h.balances.length = 0;
});

describe('grant: a new person', () => {
  const input = {
    mode: 'new' as const, key: KEY, name: 'Asha Rao', email: ' Asha@Example.TEST ', phone: '98765 43210',
    plan: 'advocate' as const, creditsPerMonth: 100_000, until: null, note: 'Bar association office bearer', requestedBy: 'Riyaz',
  };

  beforeEach(() => {
    h.answers.push(
      ['insert into firms', [{ id: FIRM }]],
      ['insert into users', [{ id: USER }]],
      ['insert into crm_leads', [{ id: 'lead-1' }]],
      ['insert into crm_tasks', [{ id: 'task' }]],
    );
  });

  it('does everything the script did in ONE transaction, plus audit, lead and tasks', async () => {
    const r = await complimentaryService.grant(input, ACTOR, NOW);
    expect(r).toMatchObject({ firmId: FIRM, userId: USER, created: true, duplicate: false, leadId: 'lead-1' });

    const firm = q('insert into firms')[0]!;
    expect(firm.inTx).toBe(true);
    // plan_status 'active', free_plan false, selected_plan advocate, mrr 0, 100000 credits, complimentary true.
    expect(firm.text).toContain("'active', null, false, false");
    expect(firm.vals).toContain('advocate');
    expect(firm.vals).toContain(100_000);
    // No end date = 10 years ahead, like the script.
    const renews = firm.vals.find((v) => v instanceof Date) as Date;
    expect(renews.getUTCFullYear()).toBe(2036);

    const user = q('insert into users')[0]!;
    expect(user.inTx).toBe(true);
    expect(user.vals).toContain('asha@example.test');
    expect(user.vals).toContain('+919876543210');
    expect(user.text).toContain('now()'); // onboarded_at
    expect(user.vals).toContain('advocate'); // account_type

    const ev = q('insert into billing_events')[0]!;
    expect(ev.inTx).toBe(true);
    expect(ev.text).toContain("'complimentary'");
    expect(ev.text).toContain('0, 0, \'manual\'');
    expect(ev.vals).toContain(`comp:${KEY}`);

    const audit = q('insert into audit_log')[0]!;
    expect(audit.inTx).toBe(true);
    expect(audit.vals).toContain('firm.complimentary.grant');

    expect(q('insert into crm_leads')[0]!.inTx).toBe(true);
    expect(q('insert into crm_leads')[0]!.vals).toContain('REFERRAL'); // asked by someone
    expect(q('insert into crm_activities')[0]!.inTx).toBe(true);
    // Nothing important ran outside the transaction (credit grant refresh is a separate service call).
    expect(h.queries.filter((x) => !x.inTx && /insert|update/.test(x.text))).toEqual([]);
    expect(h.balances).toEqual([FIRM]);
  });

  it('creates the follow-up tasks: welcome call tomorrow, usage at 7 days, review at 30 days', async () => {
    const r = await complimentaryService.grant(input, ACTOR, NOW);
    const tasks = q('insert into crm_tasks');
    expect(tasks).toHaveLength(3);
    expect(r.taskIds).toHaveLength(3);
    for (const t of tasks) {
      expect(t.inTx).toBe(true);
      expect(t.vals).toContain(ACTOR.id); // assigned to whoever gave it: shows in "My tasks"
      expect(t.vals).toContain(FIRM);
    }
    const due = tasks.map((t) => (t.vals.find((v) => v instanceof Date) as Date).getTime() - NOW.getTime());
    expect(due).toEqual([1 * DAY, 7 * DAY, 30 * DAY]);
    expect(String(tasks[0]!.vals.find((v) => typeof v === 'string' && v.includes('welcome call')))).toContain('Asha Rao');
  });

  it('never returns, stores readably, audits or emails a password', async () => {
    const r = await complimentaryService.grant(input, ACTOR, NOW);
    const hash = q('insert into users')[0]!.vals.find((v) => typeof v === 'string' && v.startsWith('$2')) as string;
    expect(hash).toMatch(/^\$2[aby]\$10\$/); // bcrypt of a random secret nobody is told
    const out = JSON.stringify(r);
    expect(out).not.toMatch(/password"\s*:|tempPassword|\$2[aby]\$/i);
    const auditPayload = String(q('insert into audit_log')[0]!.vals.find((v) => typeof v === 'string' && v.startsWith('{')));
    expect(auditPayload).not.toMatch(/\$2[aby]\$|password/i);
    expect(h.mails).toHaveLength(1);
    expect(h.mails[0]!.to).toBe('asha@example.test');
    expect(h.mails[0]!.body).toContain('Forgot password');
    expect(h.mails[0]!.body).not.toMatch(/\$2[aby]\$/);
    expect(r.welcomeEmailSent).toBe(true);
    expect(r.signInSteps).toContain('Forgot password');
  });

  it('an end date: access ends that night (IST) and a decision task is due 7 days before', async () => {
    await complimentaryService.grant({ ...input, until: '2027-03-31' }, ACTOR, NOW);
    const firm = q('insert into firms')[0]!;
    const ends = firm.vals.filter((v) => v instanceof Date) as Date[];
    expect(ends[0]!.toISOString()).toBe('2027-03-31T18:29:59.999Z');
    const tasks = q('insert into crm_tasks');
    expect(tasks).toHaveLength(4);
    const endTask = tasks[3]!;
    expect((endTask.vals.find((v) => v instanceof Date) as Date).toISOString()).toBe(new Date(ends[0]!.getTime() - 7 * DAY).toISOString());
    expect(endTask.vals).toContain(`comp:${FIRM}:end:2027-03-31`);
  });

  it('an email that already has an account is refused (409), nothing written', async () => {
    h.answers.unshift(['select id from users where lower(email)', [{ id: 'someone' }]]);
    await expect(complimentaryService.grant(input, ACTOR, NOW)).rejects.toMatchObject({ status: 409, code: 'email_taken' });
    expect(q('insert into')).toEqual([]);
  });

  it('a double submit with the same form key gives one account', async () => {
    h.answers.unshift(['from billing_events where provider_ref', [{ firm_id: FIRM, user_id: USER }]]);
    const r = await complimentaryService.grant(input, ACTOR, NOW);
    expect(r).toMatchObject({ duplicate: true, firmId: FIRM });
    expect(q('insert into')).toEqual([]);
    expect(h.mails).toEqual([]);
  });
});

describe('grant: an existing firm', () => {
  const input = { mode: 'existing' as const, key: KEY, firmId: FIRM, plan: 'chambers' as const, creditsPerMonth: 5000, until: null, note: 'Pilot for a district bar' };
  const firm = (over: Record<string, unknown> = {}) => ({
    id: FIRM, name: 'Rao Chambers', status: 'active', plan_status: 'trial', free_plan: false, renews_at: null, mrr_inr: 0,
    complimentary: false, complimentary_until: null, credit_allowance: null, selected_plan: 'advocate', ...over,
  });

  it('converts it: plan, ₹0, credits, owner onboarded, MANUAL lead link, all in the transaction', async () => {
    h.answers.push(
      ['from firms where id', [firm()]],
      ['from users where firm_id', [{ id: USER, name: 'Asha Rao', email: 'asha@example.test', phone: null }]],
      ['select id from crm_leads', [{ id: 'lead-9' }]],
      ['insert into crm_tasks', [{ id: 't' }]],
    );
    const r = await complimentaryService.grant(input, ACTOR, NOW);
    expect(r).toMatchObject({ created: false, leadId: 'lead-9', welcomeEmailSent: false });
    const upd = q('update firms set plan_tier')[0]!;
    expect(upd.inTx).toBe(true);
    expect(upd.text).toContain('mrr_inr = 0');
    expect(upd.text).toContain('complimentary = true');
    expect(upd.vals).toContain('chambers');
    expect(upd.vals).toContain(5000);
    expect(q('update users set onboarded_at')[0]!.inTx).toBe(true);
    expect(q('insert into crm_leads')).toEqual([]); // linked, not duplicated
    expect(h.mails).toEqual([]);
  });

  it('refuses a firm that is paying now (use Extend plan instead)', async () => {
    h.answers.push(['from firms where id', [firm({ plan_status: 'active', renews_at: new Date('2027-02-01'), mrr_inr: 699 })]]);
    await expect(complimentaryService.grant(input, ACTOR, NOW)).rejects.toMatchObject({ code: 'paying' });
    expect(q('update firms')).toEqual([]);
    expect(q('insert into')).toEqual([]);
  });

  it('refuses a firm that is already free', async () => {
    h.answers.push(['from firms where id', [firm({ complimentary: true })]]);
    await expect(complimentaryService.grant(input, ACTOR, NOW)).rejects.toMatchObject({ code: 'already_free' });
  });
});

describe('extend / change credits / end', () => {
  const free = { id: FIRM, name: 'Rao Chambers', status: 'active', plan_status: 'active', free_plan: false, renews_at: new Date('2036-12-29'),
    mrr_inr: 0, complimentary: true, complimentary_until: null, credit_allowance: 100000, selected_plan: 'advocate', owner_id: USER };

  it('extend to a date: renews_at moves, the old end task closes, a new one is made, audited in the transaction', async () => {
    h.answers.push(['from firms where id', [free]], ['select name from users', [{ name: 'Asha Rao' }]], ['insert into crm_tasks', [{ id: 't2' }]]);
    const r = await complimentaryService.update(FIRM, { until: '2027-06-30', reason: 'Asked for 6 months' }, ACTOR, NOW);
    expect(r.until).toBe('2027-06-30T18:29:59.999Z');
    expect(r.creditsPerMonth).toBe(100000);
    const upd = q('update firms set complimentary_until')[0]!;
    expect(upd.inTx).toBe(true);
    expect(q('update crm_tasks set done = true')[0]!.vals).toContain(`comp:${FIRM}:end:%`);
    expect(q('insert into crm_tasks')[0]!.vals).toContain(`comp:${FIRM}:end:2027-06-30`);
    const audit = q('insert into audit_log')[0]!;
    expect(audit.inTx).toBe(true);
    expect(audit.vals).toContain('firm.complimentary.update');
  });

  it('change credits only: no task changes', async () => {
    h.answers.push(['from firms where id', [free]]);
    const r = await complimentaryService.update(FIRM, { creditsPerMonth: 2000, reason: 'Fair use' }, ACTOR, NOW);
    expect(r.creditsPerMonth).toBe(2000);
    expect(q('crm_tasks')).toEqual([]);
  });

  it('refuses a firm that is not free', async () => {
    h.answers.push(['from firms where id', [{ ...free, complimentary: false }]], ['from firms f where f.id', [{ ...free, complimentary: false }]]);
    await expect(complimentaryService.update(FIRM, { creditsPerMonth: 1, reason: 'x y z' }, ACTOR, NOW)).rejects.toMatchObject({ code: 'not_free' });
    await expect(complimentaryService.end(FIRM, 'done now', ACTOR)).rejects.toMatchObject({ code: 'not_free' });
  });

  it('end: plan ends now, ₹0 complimentary_ended event, open tasks closed, audited, all in one transaction', async () => {
    h.answers.push(['from firms f where f.id', [free]], ['returning complimentary_ended_at', [{ at: NOW }]]);
    const r = await complimentaryService.end(FIRM, 'Stopped practising', ACTOR);
    expect(r.endedAt).toBe(NOW.toISOString());
    const upd = q('update firms set complimentary = false')[0]!;
    expect(upd.inTx).toBe(true);
    expect(upd.text).toContain('renews_at = now()');
    expect(upd.text).toContain('credit_allowance = null');
    const ev = q('insert into billing_events')[0]!;
    expect(ev.inTx).toBe(true);
    expect(ev.text).toContain("'complimentary_ended'");
    expect(q("ref_key like 'comp:%'")[0]!.inTx).toBe(true);
    expect(q('insert into audit_log')[0]!.vals).toContain('firm.complimentary.end');
  });
});

describe('helpers', () => {
  it('followUpTasks: an end date inside 30 days drops the 30-day review; the end task is never due before tomorrow', () => {
    const until = new Date(NOW.getTime() + 3 * DAY);
    const t = followUpTasks({ firmId: FIRM, key: KEY, name: 'A', until, now: NOW });
    expect(t.map((x) => x.refKey.split(':').pop())).toEqual(['welcome', 'usage7', expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/)]);
    expect(t[2]!.dueAt.getTime()).toBe(NOW.getTime() + DAY);
  });

  it('accessEnd: past dates and bad dates are refused; null = 10 years', () => {
    expect(() => accessEnd('2026-12-01', NOW)).toThrow(/passed/);
    expect(() => accessEnd('31-03-2027', NOW)).toThrow(/YYYY-MM-DD/);
    expect(() => accessEnd('2040-01-01', NOW)).toThrow(/10 years/);
    expect(accessEnd(null, NOW).getUTCFullYear()).toBe(2036);
  });

  it('signInSteps never mentions a password value', () => {
    const s = signInSteps({ email: 'a@b.test', created: true, base: 'https://difai.in' });
    expect(s).toContain('https://difai.in');
    expect(s).toContain('Forgot password');
  });
});
