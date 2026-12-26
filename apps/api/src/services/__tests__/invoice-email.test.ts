import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

// Owner 2026-12-26: "the invoice should be shared in the email also".

const h = vi.hoisted(() => ({
  sent: [] as Array<Record<string, unknown>>,
  accept: true,
  row: null as unknown,
}));

vi.mock('../email.service', () => ({
  emailService: { send: vi.fn(async (m: Record<string, unknown>) => { h.sent.push(m); return h.accept; }) },
}));
vi.mock('../subscription-invoice.service', () => ({
  subscriptionInvoiceService: {
    find: vi.fn(async () => h.row),
    pdf: vi.fn(async () => Buffer.from('%PDF-1.4 test')),
  },
}));

let svc: typeof import('../invoice-email.service');

const invoice = (over: Record<string, unknown> = {}) => ({
  id: '9b0ffda1-0f82-400f-8a65-ebdb96fcb5f7', invoice_no: 'DIF/26-27/000002', firm_id: 'f1', total_paise: 100,
  issued_at: new Date('2026-12-26T09:33:00Z'),
  buyer: { name: 'Asha Rao', email: 'asha@example.in' },
  seller: { tradeName: 'SIRAH DIGITAL', legalName: 'M MOHAMED RIYAZ' },
  ...over,
});

beforeAll(async () => {
  Object.assign(process.env, {
    SMTP_HOST: 'smtp.example.in', WEB_PUBLIC_BASE_URL: 'https://app.example.in', INVOICE_SELLER_EMAIL: 'billing@example.in',
  });
  svc = await import('../invoice-email.service');
});

afterEach(() => { h.sent = []; h.accept = true; h.row = null; });

describe('invoice by email', () => {
  it('emails the Bill-to address with the PDF attached and the invoice details in the text', async () => {
    h.row = invoice();
    expect(await svc.invoiceEmailService.send('9b0ffda1-0f82-400f-8a65-ebdb96fcb5f7')).toBe('sent');
    expect(h.sent).toHaveLength(1);
    const m = h.sent[0]!;
    expect(m).toMatchObject({ to: 'asha@example.in', subject: 'Your DifAi invoice DIF/26-27/000002', replyTo: 'billing@example.in' });
    expect(m.body).toContain('Hello Asha Rao,');
    expect(m.body).toContain('Amount paid: Rs. 1.00');
    expect(m.body).toContain('https://app.example.in/app/billing');
    const [att] = m.attachments as Array<{ filename: string; content: Buffer; contentType: string }>;
    expect(att).toMatchObject({ filename: 'DifAi-invoice-DIF-26-27-000002.pdf', contentType: 'application/pdf' });
    expect(att!.content.toString()).toContain('%PDF');
  });

  it('no email on the invoice: nothing sent; unknown invoice: nothing sent', async () => {
    h.row = invoice({ buyer: { name: 'A', email: null } });
    expect(await svc.invoiceEmailService.send('x')).toBe('no_email');
    h.row = null;
    expect(await svc.invoiceEmailService.send('x')).toBe('missing');
    expect(h.sent).toHaveLength(0);
  });

  it('throws when the mail server refuses it, so the job retries', async () => {
    h.row = invoice();
    h.accept = false;
    await expect(svc.invoiceEmailService.send('x')).rejects.toThrow(/not accepted/);
  });
});
