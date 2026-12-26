/**
 * Email the GST invoice after payment, with the PDF attached (owner 2026-12-26:
 * "the invoice should be shared in the email also"). Goes to the email on the
 * invoice's Bill-to (the account owner's, recorded when it was issued).
 * Runs as the `invoice.email` job: payment and invoice never wait on email.
 */
import { env } from '../env';
import { logger } from '../logger';
import { emailService } from './email.service';
import { day } from './invoice-whatsapp.service';
import { subscriptionInvoiceService, type InvoiceRow } from './subscription-invoice.service';

export type InvoiceEmailResult = 'sent' | 'off' | 'no_email' | 'missing';

const inr = (paise: number) => `Rs. ${(paise / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export function invoiceEmail(inv: InvoiceRow): { subject: string; body: string; filename: string } {
  const base = env.webPublicBaseUrl.replace(/\/$/, '');
  const name = (inv.buyer?.name || '').trim() || 'there';
  const seller = inv.seller?.tradeName || inv.seller?.legalName || 'DifAi';
  const body = [
    `Hello ${name},`,
    '',
    'Thank you for your payment. Your DifAi GST invoice is attached to this email.',
    '',
    `Invoice number: ${inv.invoice_no}`,
    `Amount paid: ${inr(inv.total_paise)}`,
    `Date: ${day(new Date(inv.issued_at))}`,
    '',
    `You can download all your invoices any time from Plan & Billing: ${base}/app/billing`,
    '',
    'If anything on the invoice needs a change (for example your GSTIN or address), just reply to this email.',
    '',
    'Team DifAi',
    seller,
  ].join('\n');
  return {
    subject: `Your DifAi invoice ${inv.invoice_no}`,
    body,
    filename: `DifAi-invoice-${inv.invoice_no.replace(/[^A-Za-z0-9-]+/g, '-')}.pdf`,
  };
}

export const invoiceEmailService = {
  /** Send one invoice by email. Throws when the mail server refuses it (the job retries). */
  async send(invoiceId: string): Promise<InvoiceEmailResult> {
    if (!env.hasSmtp) return 'off';
    const inv = await subscriptionInvoiceService.find(invoiceId, null);
    if (!inv) return 'missing';
    const to = inv.buyer?.email?.trim();
    if (!to) return 'no_email';
    const { subject, body, filename } = invoiceEmail(inv);
    const pdf = await subscriptionInvoiceService.pdf(inv);
    const ok = await emailService.send({
      to, subject, body,
      replyTo: env.INVOICE_SELLER_EMAIL || undefined,
      attachments: [{ filename, content: pdf, contentType: 'application/pdf' }],
    });
    if (!ok) throw new Error('invoice email was not accepted by the mail server');
    logger.info({ invoiceId, invoiceNo: inv.invoice_no }, 'invoice sent by email');
    return 'sent';
  },
};
