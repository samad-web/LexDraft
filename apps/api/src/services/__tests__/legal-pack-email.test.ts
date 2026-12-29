import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeLegalPdfFixture } from '../../__tests__/fixtures/legal-pdf-fixture';
import { TERMS_VERSION } from '../../lib/legal';

// Owner 2026-12-29: everyone who signs up and pays, the first time, gets the
// Terms and Privacy conditions as one PDF at the email they signed in with.

type Row = Record<string, unknown>;
const h = vi.hoisted(() => ({
  sent: [] as Array<Record<string, unknown>>,
  accept: true,
  errors: [] as Array<Record<string, unknown>>,
  // Fake tables.
  invoices: [] as Array<{ id: string; firm_id: string; issued_at: Date; razorpay_payment_id: string }>,
  earlierInvoice: false,
  earlierPaidEvent: false,
  testPaymentRefs: [] as string[],
  users: [] as Array<{ user_id: string; firm_id: string; email: string; name: string; is_superadmin: boolean; complimentary: boolean; is_demo: boolean }>,
  rows: [] as Row[],
  queries: [] as string[],
}));

vi.mock('../../db/client', () => ({
  db: () => {
    const sql = (strings: TemplateStringsArray, ...v: unknown[]): Promise<unknown[]> => {
      const text = strings.join('?').replace(/\s+/g, ' ');
      h.queries.push(text);
      if (text.includes('from subscription_invoices where id =')) return Promise.resolve(h.invoices.filter((i) => i.id === v[0]));
      if (text.includes('select 1 as x from subscription_invoices')) {
        return Promise.resolve(h.earlierInvoice || h.earlierPaidEvent ? [{ x: 1 }] : []);
      }
      if (text.includes("provider = 'test'")) return Promise.resolve(h.testPaymentRefs.includes(String(v[0])) ? [{ x: 1 }] : []);
      if (text.includes('from users u join firms f')) return Promise.resolve(h.users.filter((u) => u.firm_id === v[0]).slice(0, 1));
      if (text.includes('from users u left join firms f')) return Promise.resolve(h.users.filter((u) => u.user_id === v[0]));
      if (text.includes('pg_advisory_xact_lock')) return Promise.resolve([]);
      if (text.includes('select id from legal_pack_emails')) {
        return Promise.resolve(h.rows.filter((r) => r.user_id === v[0] && r.legal_version === v[1] && r.status === 'sent' && r.reason !== 'manual_resend'));
      }
      if (text.includes('insert into legal_pack_emails')) {
        const [user_id, firm_id, email, legal_version, reason, status, error, sent_at] = v;
        // The partial unique index: one automatic 'sent' per user + version.
        const clash = status === 'sent' && reason !== 'manual_resend'
          && h.rows.some((r) => r.user_id === user_id && r.legal_version === legal_version && r.status === 'sent' && r.reason !== 'manual_resend');
        if (clash) return Promise.resolve([]);
        const id = `row-${h.rows.length + 1}`;
        h.rows.push({ id, user_id, firm_id, email, legal_version, reason, status, error, sent_at, created_at: new Date() });
        return Promise.resolve([{ id }]);
      }
      return Promise.resolve([]);
    };
    return Object.assign(sql, {
      json: (x: unknown) => x,
      unsafe: (x: string) => x,
      begin: async (fn: (tx: typeof sql) => Promise<unknown>) => fn(sql),
    });
  },
}));
vi.mock('../email.service', () => ({
  emailService: { send: vi.fn(async (m: Record<string, unknown>) => { h.sent.push(m); return h.accept; }) },
}));
vi.mock('../error-log.service', () => ({
  errorLogService: { capture: vi.fn(async (e: Record<string, unknown>) => { h.errors.push(e); }) },
}));

let svc: typeof import('../legal-pack-email.service');
let env: typeof import('../../env')['env'];
let fixture: { dir: string; cleanup: () => Promise<void> };

const FIRM = '11111111-1111-4111-8111-111111111111';
const OWNER = '22222222-2222-4222-8222-222222222222';
const INV = '33333333-3333-4333-8333-333333333333';

const owner = (over: Partial<(typeof h.users)[number]> = {}) => ({
  user_id: OWNER, firm_id: FIRM, email: 'asha@example.in', name: 'Asha Rao', is_superadmin: false, complimentary: false, is_demo: false, ...over,
});

beforeAll(async () => {
  Object.assign(process.env, {
    SMTP_HOST: 'smtp.example.in', BILLING_TEST_EMAILS: 'tester@example.in', SIGNUP_TEST_EMAILS: 'signup-test@example.in',
  });
  vi.resetModules();
  svc = await import('../legal-pack-email.service');
  env = (await import('../../env')).env;
  fixture = await makeLegalPdfFixture({ version: TERMS_VERSION, effective: '16 November 2026' });
  svc.setLegalAssetDirForTests(fixture.dir);
});
afterAll(async () => {
  svc.setLegalAssetDirForTests(null);
  await fixture.cleanup();
});
beforeEach(() => {
  h.invoices = [{ id: INV, firm_id: FIRM, issued_at: new Date('2026-12-29T10:00:00Z'), razorpay_payment_id: 'pay_1' }];
  h.users = [owner()];
});
afterEach(() => {
  h.sent = []; h.accept = true; h.errors = []; h.rows = []; h.queries = [];
  h.earlierInvoice = false; h.earlierPaidEvent = false; h.testPaymentRefs = [];
  (env as { hasSmtp: boolean }).hasSmtp = true;
  svc.setLegalAssetDirForTests(fixture.dir);
});

describe('first payment', () => {
  it('emails the owner the PDF with the agreed subject, body and file name, and records it sent', async () => {
    const out = await svc.legalPackEmailService.runJob({ source: 'invoice', invoiceId: INV });
    expect(out.status).toBe('sent');
    expect(h.sent).toHaveLength(1);
    const m = h.sent[0]!;
    expect(m).toMatchObject({ to: 'asha@example.in', subject: 'Your DifAi Terms of Service and Privacy Policy' });
    const body = String(m.body);
    expect(body).toContain('Hello Asha Rao,');
    expect(body).toContain('Thank you for joining DifAi.');
    expect(body).toContain(`version ${TERMS_VERSION}, effective 16 November 2026`);
    expect(body).toContain('agreed to when you signed up');
    expect(body).toContain('https://difai.in/legal');
    expect(body).toContain('reply to this email');
    expect(body.trim().endsWith('Team DifAi, Sirah Digital')).toBe(true);
    expect(body).not.toMatch(/riyaz|mohamed/i);
    const [att] = m.attachments as Array<{ filename: string; content: Buffer; contentType: string }>;
    expect(att).toMatchObject({ filename: `DifAi-Terms-and-Privacy-v${TERMS_VERSION}.pdf`, contentType: 'application/pdf' });
    expect(att!.content.subarray(0, 5).toString()).toBe('%PDF-');
    expect(h.rows).toEqual([expect.objectContaining({ user_id: OWNER, firm_id: FIRM, email: 'asha@example.in', legal_version: TERMS_VERSION, reason: 'first_payment', status: 'sent', error: null })]);
    expect(h.rows[0]!.sent_at).toBeInstanceOf(Date);
  });

  it('a renewal (an earlier invoice) sends nothing', async () => {
    h.earlierInvoice = true;
    expect((await svc.legalPackEmailService.runJob({ source: 'invoice', invoiceId: INV })).status).toBe('not_first');
    expect(h.sent).toHaveLength(0);
    expect(h.rows).toHaveLength(0);
  });

  it('a customer who paid before invoices existed (earlier paid event) is not first either', async () => {
    h.earlierPaidEvent = true;
    expect((await svc.legalPackEmailService.forInvoice(INV)).status).toBe('not_first');
    const q = h.queries.find((t) => t.includes('select 1 as x from subscription_invoices'))!;
    expect(q).toContain("provider <> 'test'");
    expect(q).toContain("interval '1 day'");
  });

  it('a simulated (provider test) payment sends nothing', async () => {
    h.testPaymentRefs = ['pay_1'];
    expect((await svc.legalPackEmailService.forInvoice(INV)).status).toBe('test_payment');
    expect(h.sent).toHaveLength(0);
  });

  it.each([
    ['superadmin', owner({ is_superadmin: true }), 'superadmin account'],
    ['billing test email', owner({ email: 'Tester@example.in' }), 'test account'],
    ['sign-up test email', owner({ email: 'signup-test@example.in' }), 'test account'],
    ['demo firm', owner({ is_demo: true }), 'demo firm'],
  ])('%s: skipped and recorded, nothing sent', async (_n, u, why) => {
    h.users = [u];
    const out = await svc.legalPackEmailService.forInvoice(INV);
    expect(out).toMatchObject({ status: 'skipped', error: why });
    expect(h.sent).toHaveLength(0);
    expect(h.rows).toEqual([expect.objectContaining({ status: 'skipped', error: why, reason: 'first_payment' })]);
  });

  it('unknown invoice or a firm with no active user: nothing', async () => {
    expect((await svc.legalPackEmailService.forInvoice('44444444-4444-4444-8444-444444444444')).status).toBe('missing');
    expect((await svc.legalPackEmailService.forInvoice('not-a-uuid')).status).toBe('missing');
    h.users = [];
    expect((await svc.legalPackEmailService.forInvoice(INV)).status).toBe('no_recipient');
    expect(h.sent).toHaveLength(0);
  });
});

describe('complimentary', () => {
  it('a free account given: the owner gets it, worded for a free account', async () => {
    h.users = [owner({ complimentary: true })];
    const out = await svc.legalPackEmailService.runJob({ source: 'complimentary', userId: OWNER, firmId: FIRM });
    expect(out.status).toBe('sent');
    expect(String(h.sent[0]!.body)).toContain('These are the terms that apply to your DifAi account.');
    expect(h.rows[0]).toMatchObject({ reason: 'complimentary', status: 'sent' });
  });

  it('a user of another firm is never sent to', async () => {
    expect((await svc.legalPackEmailService.forComplimentary(OWNER, '55555555-5555-4555-8555-555555555555')).status).toBe('no_recipient');
    expect(h.sent).toHaveLength(0);
  });
});

describe('once per version', () => {
  it('the same version goes once: a second automatic trigger sends nothing and adds no row', async () => {
    expect((await svc.legalPackEmailService.forComplimentary(OWNER, FIRM)).status).toBe('sent');
    // ...then the free account pays for the first time.
    expect((await svc.legalPackEmailService.forInvoice(INV)).status).toBe('already_sent');
    expect(h.sent).toHaveLength(1);
    expect(h.rows).toHaveLength(1);
  });

  it('a manual resend goes even when it was sent, and is recorded as manual_resend', async () => {
    await svc.legalPackEmailService.forInvoice(INV);
    const out = await svc.legalPackEmailService.resend(OWNER);
    expect(out!.status).toBe('sent');
    expect(h.sent).toHaveLength(2);
    expect(h.rows.map((r) => r.reason)).toEqual(['first_payment', 'manual_resend']);
  });

  it('a manual resend ignores the superadmin / test skips (deliberate admin action)', async () => {
    h.users = [owner({ email: 'tester@example.in' })];
    expect((await svc.legalPackEmailService.resend(OWNER))!.status).toBe('sent');
  });

  it('resend of an unknown user is null', async () => {
    h.users = [];
    expect(await svc.legalPackEmailService.resend(OWNER)).toBeNull();
  });
});

describe('never an outdated or missing document', () => {
  it('legal-pdf.json version differs from TERMS_VERSION: failed, error logged to /admin/errors, nothing sent, no retry', async () => {
    const old = await makeLegalPdfFixture({ version: '0.9' });
    svc.setLegalAssetDirForTests(old.dir);
    try {
      const out = await svc.legalPackEmailService.runJob({ source: 'invoice', invoiceId: INV });
      expect(out.status).toBe('failed');
      expect(out.error).toContain(`version 0.9 but the current terms are version ${TERMS_VERSION}`);
      expect(h.sent).toHaveLength(0);
      expect(h.rows).toEqual([expect.objectContaining({ status: 'failed', reason: 'first_payment', legal_version: TERMS_VERSION })]);
      expect(h.errors).toHaveLength(1);
      expect(h.errors[0]).toMatchObject({ method: 'JOB', path: 'legal.pack_email', status: 500, userId: OWNER, firmId: FIRM });
    } finally { await old.cleanup(); }
  });

  it('PDF file missing: failed', async () => {
    const none = await makeLegalPdfFixture({ version: TERMS_VERSION }, { pdf: false });
    svc.setLegalAssetDirForTests(none.dir);
    try {
      const out = await svc.legalPackEmailService.forInvoice(INV);
      expect(out).toMatchObject({ status: 'failed' });
      expect(out.error).toContain('DifAi-Terms-and-Privacy.pdf is missing');
      expect(h.sent).toHaveLength(0);
      expect(h.errors).toHaveLength(1);
    } finally { await none.cleanup(); }
  });

  it('legal-pdf.json missing: failed', async () => {
    const none = await makeLegalPdfFixture(null);
    svc.setLegalAssetDirForTests(none.dir);
    try {
      expect((await svc.loadLegalDocument()).ok).toBe(false);
      expect((await svc.legalPackEmailService.forInvoice(INV)).status).toBe('failed');
    } finally { await none.cleanup(); }
  });

  it('the runtime folder is assets/legal two levels above the compiled file (dist/services -> /app/assets/legal)', () => {
    expect(svc.LEGAL_ASSET_DIR.replace(/\\/g, '/')).toMatch(/apps\/api\/assets\/legal$/);
  });
});

describe('mail problems never reach the payment', () => {
  it('SMTP not configured: recorded skipped, nothing thrown', async () => {
    (env as { hasSmtp: boolean }).hasSmtp = false;
    const out = await svc.legalPackEmailService.runJob({ source: 'invoice', invoiceId: INV });
    expect(out).toMatchObject({ status: 'skipped', error: 'SMTP is not configured' });
    expect(h.sent).toHaveLength(0);
    expect(h.rows).toEqual([expect.objectContaining({ status: 'skipped' })]);
  });

  it('the mail server refuses it: recorded failed and the job throws so pg-boss retries', async () => {
    h.accept = false;
    await expect(svc.legalPackEmailService.runJob({ source: 'invoice', invoiceId: INV })).rejects.toThrow(/did not accept/);
    expect(h.rows).toEqual([expect.objectContaining({ status: 'failed', error: 'the mail server did not accept the email' })]);
  });

  it('queueing never throws, even when the queue fails', async () => {
    vi.doMock('../jobs.service', () => ({ jobs: { enqueue: vi.fn(async () => { throw new Error('queue down'); }) } }));
    await expect(svc.queueLegalPackEmail({ source: 'invoice', invoiceId: INV })).resolves.toBeUndefined();
    vi.doUnmock('../jobs.service');
  });
});
