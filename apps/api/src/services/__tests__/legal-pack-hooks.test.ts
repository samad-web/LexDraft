import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

// legal-pack-email.md: where the Terms + Privacy email is queued. A paid
// invoice queues the job (which then checks it is the firm's first), a
// free account queues it for its owner, and neither ever waits on the email.

const h = vi.hoisted(() => ({
  jobs: [] as Array<{ name: string; data: unknown; opts: Record<string, unknown> | undefined }>,
  failQueue: false,
  rows: (_text: string): unknown[] => [],
}));

vi.mock('../jobs.service', () => ({
  jobs: {
    enqueue: vi.fn(async (name: string, data: unknown, opts?: Record<string, unknown>) => {
      if (h.failQueue) throw new Error('queue down');
      h.jobs.push({ name, data, opts });
      return 'job';
    }),
  },
}));
vi.mock('../../db/client', () => ({
  db: () => {
    const q = (strings: TemplateStringsArray, ..._v: unknown[]) => Promise.resolve(h.rows(strings.join('?').replace(/\s+/g, ' ')));
    return Object.assign(q, { json: (v: unknown) => v, unsafe: (v: string) => v, begin: async (fn: (tx: typeof q) => unknown) => fn(q) });
  },
}));
vi.mock('../auth.service', () => ({ resolveSystemRoleId: vi.fn(async () => '00000000-0000-4000-8000-0000000000aa') }));
vi.mock('../email.service', () => ({ emailService: { send: vi.fn(async () => true) } }));
vi.mock('../credit.service', () => ({ creditService: { balance: vi.fn(async () => ({})) } }));
vi.mock('../plan-status.service', () => ({ invalidatePlanStatusCache: vi.fn() }));
vi.mock('../permissions.service', () => ({ invalidatePermissionsCache: vi.fn() }));

let inv: typeof import('../subscription-invoice.service');
let comp: typeof import('../complimentary.service');

const FIRM = '00000000-0000-4000-8000-0000000000f1';
const USER = '00000000-0000-4000-8000-0000000000a1';
const pay = { firmId: FIRM, paymentId: 'pay_1', amountPaise: 82482, taxablePaise: 69900, subscriptionId: null,
  plan: 'advocate', cycle: 'monthly', seats: 1, periodStart: null, periodEnd: null, at: new Date('2026-12-29T10:00:00Z') };

beforeAll(async () => {
  Object.assign(process.env, {
    INVOICE_SELLER_LEGAL_NAME: 'Seller', INVOICE_SELLER_TRADE_NAME: 'SIRAH DIGITAL', INVOICE_SELLER_GSTIN: '33CVVPM9805M1ZO',
    INVOICE_SELLER_ADDRESS: 'Chennai, Tamil Nadu 600044', INVOICE_SELLER_EMAIL: 'support@example.in', INVOICE_SAC: '998315', INVOICE_PREFIX: 'DIF',
  });
  inv = await import('../subscription-invoice.service');
  comp = await import('../complimentary.service');
});
afterEach(() => { h.jobs = []; h.failQueue = false; h.rows = () => []; });

const legalJobs = () => h.jobs.filter((j) => j.name === 'legal.pack_email');

describe('paid invoice', () => {
  it('a new invoice queues legal.pack_email beside the invoice email, keyed on the invoice', async () => {
    h.rows = (t) => t.includes('from firms f join users u') ? [{ name: 'Asha', email: 'asha@example.in', state: 'Tamil Nadu' }]
      : t.includes('insert into invoice_counters') ? [{ last: 3 }]
      : t.includes('insert into subscription_invoices') ? [{ id: 'inv-1' }] : [];
    expect(await inv.subscriptionInvoiceService.issueForPayment(pay)).toBe('inv-1');
    expect(h.jobs.map((j) => j.name)).toEqual(['invoice.whatsapp', 'invoice.email', 'legal.pack_email']);
    expect(legalJobs()[0]).toMatchObject({ data: { source: 'invoice', invoiceId: 'inv-1' }, opts: { singletonKey: 'legal-pack:inv:inv-1', retryLimit: 3 } });
  });

  it('a redelivered payment (invoice already issued) queues nothing', async () => {
    h.rows = (t) => (t.includes('where razorpay_payment_id') ? [{ id: 'inv-1' }] : []);
    expect(await inv.subscriptionInvoiceService.issueForPayment(pay)).toBeNull();
    expect(legalJobs()).toHaveLength(0);
  });

  it('the queue being down never fails the invoice (the payment path)', async () => {
    h.failQueue = true;
    h.rows = (t) => t.includes('insert into invoice_counters') ? [{ last: 4 }]
      : t.includes('insert into subscription_invoices') ? [{ id: 'inv-2' }] : [];
    expect(await inv.subscriptionInvoiceService.issueForPayment({ ...pay, paymentId: 'pay_2' })).toBe('inv-2');
  });
});

describe('free (complimentary) account', () => {
  const input = {
    mode: 'new' as const, key: '11111111-1111-4111-8111-111111111111', name: 'Asha Rao', email: 'asha@example.test', phone: null,
    plan: 'advocate' as const, creditsPerMonth: 100_000, until: null, note: 'Bar association office bearer',
  };

  it('a grant queues legal.pack_email for the new owner', async () => {
    h.rows = (t) => t.includes('insert into firms') ? [{ id: FIRM }] : t.includes('insert into users') ? [{ id: USER }] : [];
    const r = await comp.complimentaryService.grant(input, { id: USER, email: 'support@example.test' }, new Date('2026-12-29T06:00:00Z'));
    expect(r.duplicate).toBe(false);
    expect(legalJobs()).toEqual([expect.objectContaining({
      data: { source: 'complimentary', userId: USER, firmId: FIRM }, opts: expect.objectContaining({ singletonKey: `legal-pack:comp:${USER}` }),
    })]);
  });

  it('a double submit (duplicate grant) queues nothing', async () => {
    h.rows = (t) => (t.includes('select firm_id, user_id from billing_events') ? [{ firm_id: FIRM, user_id: USER }] : []);
    const r = await comp.complimentaryService.grant(input, { id: USER, email: 'support@example.test' });
    expect(r.duplicate).toBe(true);
    expect(legalJobs()).toHaveLength(0);
  });
});
