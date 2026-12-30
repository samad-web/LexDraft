import { beforeEach, describe, expect, it, vi } from 'vitest';

// Billing in the correct order (razorpay-billing.md, "Admin billing page"):
// lists newest first with a stable tie-break and a cursor; one firm's
// timeline oldest first with what comes next last; plans that ran out are
// shown as ended, not "active".

const h = vi.hoisted(() => ({ queries: [] as string[], answers: [] as Array<[string, unknown[]]> }));
vi.mock('../../db/client', () => {
  const sql = (strings: TemplateStringsArray | string, ...vals: unknown[]) => {
    const text = (typeof strings === 'string' ? strings : strings.join('?')).replace(/\s+/g, ' ').trim();
    h.queries.push(text);
    const hit = h.answers.find(([k]) => text.includes(k));
    const p = Promise.resolve(hit ? hit[1] : []);
    void vals;
    return p;
  };
  // sql.unsafe(raw SQL text): the text itself (PAID_NOW is a fixed string).
  (sql as unknown as { unsafe: (s: string) => string }).unsafe = (s: string) => s;
  return { db: () => sql };
});

import { adminBillingService, eventInfo, eventNote, expectsInvoice, nowOn, rowAmounts, STATUS_KINDS, testPaymentLabel } from '../admin-billing.service';

const NOW = new Date('2026-12-29T06:00:00Z');
const FIRM = '00000000-0000-4000-8000-0000000000f1';
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const ev = (n: number, kind: string, at: string, over: Record<string, unknown> = {}) => ({
  id: id(n), kind, plan: 'advocate', cycle: 'monthly', amount_inr: null, amount_paise: null, expected_paise: null,
  provider: 'razorpay', provider_ref: `pay_${n}`, note: null, created_at: new Date(at), invoice_id: null, invoice_no: null, ...over,
});

beforeEach(() => { h.queries.length = 0; h.answers.length = 0; });

describe('lifecycle classification', () => {
  it('every stored event kind has a step and a plain label', () => {
    for (const k of ['signup', 'checkout_started', 'subscription_active', 'payment_failed', 'payment_mismatch', 'pack_bought',
      'renewed', 'plan_changed', 'on_hold', 'expired', 'cancelled', 'complimentary', 'complimentary_ended']) {
      expect(eventInfo(k).status).not.toBe('info');
    }
    expect(eventInfo('complimentary')).toMatchObject({ step: 'free', status: 'free' });
    expect(STATUS_KINDS.paid).not.toContain('complimentary'); // free accounts are never payments
  });

  it('a plan whose end date passed reads "ended", not active (one-time orders keep plan_status active)', () => {
    const f = { selected_plan: 'advocate', custom_plan_name: null, plan_status: 'active', free_plan: false, complimentary: false,
      complimentary_until: null, renews_at: new Date('2026-12-01T00:00:00Z'), mrr_inr: 699 };
    expect(nowOn(f, NOW)).toMatch(/ended/);
    expect(nowOn({ ...f, renews_at: new Date('2027-01-20T00:00:00Z') }, NOW)).toMatch(/paid until/);
    expect(nowOn({ ...f, complimentary: true, mrr_inr: 0 }, NOW)).toMatch(/^Free account/);
  });

  it('a simulated (provider test or ₹0) or ₹1 payment reads as a test, never "Paid"', () => {
    const pay = { kind: 'subscription_active', provider: 'razorpay', amount_paise: 82482, amount_inr: 825 };
    expect(testPaymentLabel(pay)).toBeNull();
    expect(testPaymentLabel({ ...pay, provider: 'test' })).toBe('Simulated (test)');
    expect(testPaymentLabel({ ...pay, amount_paise: 0 })).toBe('Simulated (test)');
    expect(testPaymentLabel({ ...pay, amount_paise: 100 })).toBe('Test payment (₹1)');
    expect(testPaymentLabel({ ...pay, kind: 'checkout_started', provider: 'test' })).toBeNull();
  });

  it('a free account note drops the stored "complimentary ·" prefix', () => {
    expect(eventNote('complimentary · Partner account')).toBe('Partner account');
    expect(eventNote('complimentary_ended · Ended early')).toBe('Ended early');
    expect(eventNote('complimentary · ')).toBeNull();
    expect(eventNote('UPI · Ref 1')).toBe('UPI · Ref 1');
    expect(eventNote(null)).toBeNull();
  });

  it('a paid Razorpay order without a GST invoice is flagged; old Autopay events and ₹0 rows are not', () => {
    const base = { kind: 'subscription_active', provider: 'razorpay', provider_ref: 'pay_1', amount_paise: 82482, amount_inr: 825, created_at: new Date('2026-12-28T00:00:00Z') };
    expect(expectsInvoice(base, NOW)).toBe(true);
    expect(expectsInvoice({ ...base, provider_ref: 'sub_ABC' }, NOW)).toBe(false);
    expect(expectsInvoice({ ...base, kind: 'complimentary', amount_paise: 0 }, NOW)).toBe(false);
    expect(expectsInvoice({ ...base, provider: 'test' }, NOW)).toBe(false);
  });
});

describe('activity list', () => {
  it('orders newest first with an id tie-break, pages by (created_at, id) cursor', async () => {
    const rows = [3, 2, 1].map((n) => ({ ...ev(n, 'subscription_active', '2026-12-28T10:00:00Z', { amount_paise: 82482 }), firm_id: FIRM, firm_name: 'F',
      user_name: 'A', email: 'a@x', phone: null, selected_plan: 'advocate', custom_plan_name: null, plan_status: 'active',
      free_plan: false, complimentary: false, complimentary_until: null, renews_at: new Date('2027-01-28'), mrr_inr: 699 }));
    h.answers.push(['group by 1, 2, 3', [
      { kind: 'subscription_active', internal: false, counted: true, n: 3 },
      { kind: 'complimentary', internal: false, counted: true, n: 1 },
      // A simulated test payment is not counted as paid; an internal firm's rows are hidden and counted apart.
      { kind: 'subscription_active', internal: false, counted: false, n: 2 },
      { kind: 'signup', internal: true, counted: true, n: 4 },
    ]]);
    h.answers.push(['order by e.created_at desc', rows]);
    const page = await adminBillingService.activity({ limit: 2 });
    const list = h.queries.find((q) => q.includes('order by e.created_at desc, e.id desc'));
    expect(list).toBeDefined();
    expect(list).toContain('(e.created_at, e.id) <');
    expect(page.items.map((r) => r.id)).toEqual([id(3), id(2)]);
    expect(page.next).toBe(`2026-12-28T10:00:00.000Z_${id(2)}`);
    expect(page.items[0]!.invoiceMissing).toBe(true);
    expect(page.totals.counts).toMatchObject({ paid: 3, free: 1, signup: 0 });
    expect(page.totals.hiddenInternal).toBe(4);
  });

  it('P2: "Opened payment page" counts and lists one row per firm: its latest payment page in the range, not paying now', async () => {
    await adminBillingService.activity({ status: 'checkout', from: '2026-12-01', to: '2026-12-30' });
    // The fake client records each fragment on its own: the one `counted` rule feeds the list, the counts and the footer.
    const counted = h.queries.find((q) => q.includes("e.kind <> 'checkout_started' or (not ("));
    expect(counted).toBeDefined();
    expect(counted).toContain('not coalesce(f.complimentary, false)');
    expect(counted).toContain("lc.kind = 'checkout_started' and (lc.created_at, lc.id) > (e.created_at, e.id)");
  });

  it('D1: "Signed up" is one row per firm from the sign-up set, and the footer splits the same rows by plan', async () => {
    h.answers.push(['group by f.selected_plan', [{ plan: null, n: 2 }, { plan: 'advocate', n: 1 }]]);
    const page = await adminBillingService.activity({ status: 'signup' });
    const rows = h.queries.find((q) => q.includes("from billing_events be where be.kind <> 'signup' union all"));
    expect(rows).toContain("e1.kind = 'signup' order by e1.created_at asc, e1.id asc limit 1");
    expect(h.queries.find((q) => q.includes('order by e.created_at desc, e.id desc'))).toContain('from (?) e join firms f');
    const byPlan = h.queries.find((q) => q.includes('group by f.selected_plan'))!;
    expect(byPlan).toContain("e.kind = 'signup'");
    expect(page.totals.signupsByPlan).toEqual({ none: 2, advocate: 1 });
  });

  it('rejects a bad cursor and a reversed date range', async () => {
    await expect(adminBillingService.activity({ before: 'nope' })).rejects.toMatchObject({ status: 400 });
    await expect(adminBillingService.activity({ from: '2026-12-10', to: '2026-12-01' })).rejects.toMatchObject({ status: 400 });
  });

  it('invoices are listed newest first with the same tie-break', async () => {
    await adminBillingService.invoices({});
    expect(h.queries.some((q) => q.includes('order by i.issued_at desc, i.id desc'))).toBe(true);
  });
});

describe('firm timeline', () => {
  const firm = (over: Record<string, unknown> = {}) => ({
    selected_plan: 'advocate', custom_plan_name: null, plan_status: 'active', free_plan: false, complimentary: false,
    complimentary_until: null, complimentary_ended_at: null, renews_at: new Date('2027-01-28T10:00:00Z'), mrr_inr: 699,
    status: 'active', created_at: new Date('2026-12-01T09:00:00Z'), trial_ends_at: null, ...over,
  });

  it('oldest first; the invoice sits on its payment; an unlinked invoice gets its own row; "what next" is last', async () => {
    h.answers.push(
      ['from firms f where f.id', [firm()]],
      ['from billing_events e left join subscription_invoices', [
        ev(1, 'signup', '2026-12-01T09:00:00Z'),
        ev(2, 'checkout_started', '2026-12-01T09:05:00Z', { amount_inr: 699 }),
        ev(3, 'payment_failed', '2026-12-01T09:06:00Z'),
        ev(4, 'subscription_active', '2026-12-28T10:00:00Z', { amount_paise: 82482, invoice_id: id(90), invoice_no: 'DIF/26-27/000007' }),
      ]],
      ['from subscription_invoices where firm_id', [
        { id: id(90), invoice_no: 'DIF/26-27/000007', issued_at: new Date('2026-12-28T10:00:01Z'), total_paise: 82482, razorpay_payment_id: 'pay_4', plan: 'advocate' },
        { id: id(91), invoice_no: 'DIF/26-27/000002', issued_at: new Date('2026-12-02T00:00:00Z'), total_paise: 11800, razorpay_payment_id: 'manual:x', plan: 'credits' },
      ]],
    );
    const t = await adminBillingService.firmTimeline(FIRM, NOW);
    expect(t.items.map((i) => i.label)).toEqual([
      'Signed up', 'Opened the payment page', 'Payment failed', 'GST invoice DIF/26-27/000002', 'Paid · plan started', 'Paid until 28 Jan 2027',
    ]);
    expect(t.items[4]!.invoice?.invoiceNo).toBe('DIF/26-27/000007');
    expect(t.items[4]!.amountInr).toBe(824.82);
    // The payment page row holds ₹699 before GST; the timeline shows it incl. GST like the payments list.
    expect(t.items[1]!.amountInr).toBe(824.82);
    expect(t.items.at(-1)!.step).toBe('next');
    const ats = t.items.slice(0, -1).map((i) => i.at);
    expect([...ats].sort()).toEqual(ats);
  });

  it('a one-time plan that ran out shows "Plan ended (not renewed)" at its end date; renewal due inside 7 days', async () => {
    h.answers.push(['from firms f where f.id', [firm({ renews_at: new Date('2026-12-20T00:00:00Z') })]],
      ['from billing_events e left join', [ev(1, 'subscription_active', '2026-12-01T10:00:00Z')]]);
    const t = await adminBillingService.firmTimeline(FIRM, NOW);
    expect(t.items.map((i) => i.label)).toEqual(['Account created', 'Paid · plan started', 'Plan ended (not renewed)']);
    expect(t.current).toMatch(/ended/);

    h.answers.length = 0;
    h.answers.push(['from firms f where f.id', [firm({ renews_at: new Date('2027-01-02T00:00:00Z') })]]);
    const soon = await adminBillingService.firmTimeline(FIRM, NOW);
    expect(soon.items.at(-1)!.label).toBe('Renewal due 2 Jan 2027');
  });

  it('a free account ends with its free-until line', async () => {
    h.answers.push(['from firms f where f.id', [firm({ complimentary: true, mrr_inr: 0, complimentary_until: new Date('2027-03-31T18:29:59Z') })]],
      ['from billing_events e left join', [ev(1, 'complimentary', '2026-12-28T00:00:00Z', { provider: 'manual', note: 'complimentary · pilot', amount_paise: 0 })]]);
    const t = await adminBillingService.firmTimeline(FIRM, NOW);
    expect(t.items.at(-1)!.label).toBe('Free access ends 31 Mar 2027');
    expect(t.items[1]!.detail).toContain('pilot');
  });
});

describe('one amount per row (admin polish 2026-12-29)', () => {
  it('incl. GST everywhere, with its ex-GST value; the invoice is exact', () => {
    // A payment: stored incl. GST (₹824.82), ex-GST worked out at 18%.
    expect(rowAmounts({ kind: 'subscription_active', amount_inr: 825, amount_paise: 82482 })).toEqual({ inclGstInr: 824.82, exGstInr: 699, exGstExact: false });
    // With its GST invoice: both from the invoice.
    expect(rowAmounts({ kind: 'subscription_active', amount_inr: 825, amount_paise: 82482, invoice_taxable_paise: 69900, invoice_total_paise: 82482 }))
      .toEqual({ inclGstInr: 824.82, exGstInr: 699, exGstExact: true });
    // An old "opened the payment page" row held the plan price before GST.
    expect(rowAmounts({ kind: 'checkout_started', amount_inr: 699, amount_paise: null })).toEqual({ inclGstInr: 824.82, exGstInr: 699, exGstExact: true });
    // A new one holds what Razorpay will charge, incl. GST.
    expect(rowAmounts({ kind: 'checkout_started', amount_inr: 825, amount_paise: 82482 })).toMatchObject({ inclGstInr: 824.82, exGstInr: 699 });
    expect(rowAmounts({ kind: 'signup', amount_inr: null, amount_paise: null })).toEqual({ inclGstInr: null, exGstInr: null, exGstExact: false });
    expect(rowAmounts({ kind: 'complimentary', amount_inr: 0, amount_paise: 0 })).toMatchObject({ inclGstInr: 0, exGstInr: 0 });
  });

  it('a free account given by an admin shows the customer, with the admin apart', async () => {
    h.answers.push(['group by e.kind', []]);
    h.answers.push(['order by e.created_at desc', [{ ...ev(7, 'complimentary', '2026-12-28T10:00:00Z', { amount_inr: 0, amount_paise: 0, provider: 'admin' }),
      firm_id: FIRM, firm_name: 'Rao Chambers', user_name: 'Asha Rao', email: 'asha@x', phone: null, by_admin: 'Support',
      selected_plan: 'advocate', custom_plan_name: null, plan_status: 'active', free_plan: false, complimentary: true,
      complimentary_until: null, renews_at: null, mrr_inr: 0 }]]);
    const page = await adminBillingService.activity({});
    const list = h.queries.find((q) => q.includes('order by e.created_at desc, e.id desc'))!;
    expect(list).toContain('by_admin');
    expect(page.items[0]).toMatchObject({ userName: 'Asha Rao', byAdmin: 'Support', amountInclGstInr: 0 });
  });
});
