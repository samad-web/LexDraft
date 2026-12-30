/**
 * Terms of Service + Privacy Policy as one PDF, by email
 * (build-docs/features/legal-pack-email.md). Owner 2026-12-29: everyone who
 * signs up and pays, the first time, gets the Terms and Privacy conditions as
 * one PDF at the email address they signed in with.
 *
 * When it goes:
 *   - first_payment   the firm's FIRST paid invoice (queued beside the invoice
 *                     email in subscriptionInvoiceService.issueForPayment; the
 *                     job checks it is the first, so renewals never send again)
 *   - complimentary   a free account given from the admin (complimentaryService.grant)
 *   - manual_resend   "Send again" on the admin firm page (audited)
 *
 * Runs as the `legal.pack_email` job: a payment never waits on, or fails
 * because of, this email. Every attempt is a row in legal_pack_emails.
 *
 * Never sent automatically to superadmins, test accounts (BILLING_TEST_EMAILS,
 * SIGNUP_TEST_EMAILS), demo firms or simulated (provider 'test') payments. An
 * automatic send of the same document version reaches a user once.
 *
 * The PDF is apps/api/assets/legal/DifAi-Terms-and-Privacy.pdf, described by
 * legal-pdf.json ({ version, effective, sourceHash, generatedAt }). When it is
 * missing, or its version is not TERMS_VERSION, nothing outdated is sent: the
 * attempt is recorded 'failed' and the error goes to /admin/errors.
 */
import { readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { db } from '../db/client';
import { env } from '../env';
import { logger } from '../logger';
import { TERMS_VERSION } from '../lib/legal';
import { PAID_NOW } from '../lib/paid-now';
import { emailService } from './email.service';
import { errorLogService } from './error-log.service';

export type LegalPackReason = 'first_payment' | 'complimentary' | 'manual_resend';
export type LegalPackStatus = 'sent' | 'failed' | 'skipped';

export type LegalPackJob =
  | { source: 'invoice'; invoiceId: string }
  | { source: 'complimentary'; userId: string; firmId: string };

/** What one attempt came to. `recorded` statuses wrote a legal_pack_emails row. */
export type LegalPackOutcome =
  | { status: LegalPackStatus; id: string | null; error: string | null; retry?: boolean }
  | { status: 'already_sent' | 'not_first' | 'test_payment' | 'no_recipient' | 'missing' | 'off'; id: null; error: null };

/** Same place at runtime as migrations: dist/services -> /app/assets (Docker), src/services -> apps/api/assets (dev). */
export const LEGAL_ASSET_DIR = resolve(__dirname, '..', '..', 'assets', 'legal');
export const LEGAL_PDF_FILE = 'DifAi-Terms-and-Privacy.pdf';
export const LEGAL_META_FILE = 'legal-pdf.json';
export const LEGAL_PAGE_URL = 'https://difai.in/legal';
export const LEGAL_PACK_SUBJECT = 'Your DifAi Terms of Service and Privacy Policy';

let assetDir = LEGAL_ASSET_DIR;
/** Tests point this at a fixture folder; null puts it back. */
export function setLegalAssetDirForTests(dir: string | null): void { assetDir = dir ?? LEGAL_ASSET_DIR; }

export type LegalDocument =
  | { ok: true; pdf: Buffer; version: string; effective: string | null }
  | { ok: false; error: string; version: string | null };

/** The PDF, only when it is the current version. Never throws. */
export async function loadLegalDocument(): Promise<LegalDocument> {
  let meta: { version?: unknown; effective?: unknown };
  try {
    meta = JSON.parse(await readFile(join(assetDir, LEGAL_META_FILE), 'utf8')) as typeof meta;
  } catch {
    return { ok: false, version: null, error: `Terms & Privacy PDF not sent: ${LEGAL_META_FILE} is missing or unreadable in ${assetDir}.` };
  }
  const version = typeof meta?.version === 'string' ? meta.version.trim() : '';
  if (!version) return { ok: false, version: null, error: `Terms & Privacy PDF not sent: ${LEGAL_META_FILE} has no version.` };
  if (version !== TERMS_VERSION) {
    return { ok: false, version, error: `Terms & Privacy PDF not sent: the PDF is version ${version} but the current terms are version ${TERMS_VERSION}. Regenerate the PDF; an outdated document is never sent.` };
  }
  let pdf: Buffer;
  try {
    pdf = await readFile(join(assetDir, LEGAL_PDF_FILE));
  } catch {
    return { ok: false, version, error: `Terms & Privacy PDF not sent: ${LEGAL_PDF_FILE} is missing in ${assetDir}.` };
  }
  if (pdf.subarray(0, 5).toString('latin1') !== '%PDF-') {
    return { ok: false, version, error: `Terms & Privacy PDF not sent: ${LEGAL_PDF_FILE} is not a PDF.` };
  }
  const effective = typeof meta.effective === 'string' && meta.effective.trim() ? meta.effective.trim() : null;
  return { ok: true, pdf, version, effective };
}

/** Subject, plain-English body and attachment name. No personal names of the proprietor. */
export function legalPackEmail(o: { name: string | null; version: string; effective: string | null; complimentary: boolean }): { subject: string; body: string; filename: string } {
  const name = o.name?.trim();
  const which = o.complimentary
    ? 'These are the terms that apply to your DifAi account.'
    : 'These are the terms you agreed to when you signed up.';
  const body = [
    name ? `Hello ${name},` : 'Hello,',
    '',
    'Thank you for joining DifAi.',
    '',
    `Attached is one PDF with our Terms of Service and Privacy Policy (version ${o.version}${o.effective ? `, effective ${o.effective}` : ''}). ${which}`,
    '',
    `You can also read them any time at ${LEGAL_PAGE_URL}`,
    '',
    'If you have any questions, just reply to this email.',
    '',
    'Team DifAi, Sirah Digital',
  ].join('\n');
  return { subject: LEGAL_PACK_SUBJECT, body, filename: `DifAi-Terms-and-Privacy-v${o.version.replace(/[^A-Za-z0-9.-]+/g, '-')}.pdf` };
}

interface Recipient {
  user_id: string; firm_id: string | null; email: string; name: string | null;
  is_superadmin: boolean; complimentary: boolean; is_demo: boolean;
}

/** Owner roles first (the account that pays), then the earliest active user. */
async function ownerOfFirm(firmId: string): Promise<Recipient | null> {
  const sql = db();
  if (!sql) return null;
  const [r] = await sql<Recipient[]>`
    select u.id as user_id, u.firm_id, u.email, u.name, u.is_superadmin,
           coalesce(f.complimentary, false) as complimentary, coalesce(f.is_demo, false) as is_demo
    from users u join firms f on f.id = u.firm_id
    where u.firm_id = ${firmId}::uuid and u.status = 'active'
    order by (u.role in ('Solo Advocate', 'Managing Partner')) desc, u.created_at
    limit 1`;
  return r ?? null;
}

async function userById(userId: string): Promise<Recipient | null> {
  const sql = db();
  if (!sql) return null;
  const [r] = await sql<Recipient[]>`
    select u.id as user_id, u.firm_id, u.email, u.name, u.is_superadmin,
           coalesce(f.complimentary, false) as complimentary, coalesce(f.is_demo, false) as is_demo
    from users u left join firms f on f.id = u.firm_id
    where u.id = ${userId}::uuid`;
  return r ?? null;
}

/** Why an automatic send must not go to this person, or null. */
export function automaticSkipReason(r: Pick<Recipient, 'email' | 'is_superadmin' | 'is_demo'>): string | null {
  const email = (r.email || '').trim().toLowerCase();
  if (r.is_superadmin) return 'superadmin account';
  if (env.razorpay.testEmails.includes(email) || env.signupTestEmails.includes(email)) return 'test account';
  if (r.is_demo) return 'demo firm';
  return null;
}

async function reportError(message: string, r: Recipient, reason: LegalPackReason): Promise<void> {
  logger.error({ userId: r.user_id, firmId: r.firm_id, reason, termsVersion: TERMS_VERSION }, message);
  await errorLogService.capture({
    method: 'JOB', path: 'legal.pack_email', status: 500, error: new Error(message),
    userId: r.user_id, firmId: r.firm_id, context: { reason, termsVersion: TERMS_VERSION, assetDir },
  });
}

/**
 * One attempt to one person, recorded. Serialised per user + version (an
 * advisory lock), so two deliveries of the same job never both send.
 */
async function deliver(r: Recipient, reason: LegalPackReason): Promise<LegalPackOutcome> {
  const sql = db();
  if (!sql) return { status: 'off', id: null, error: null };
  const version = TERMS_VERSION;
  const email = (r.email || '').trim();
  const automatic = reason !== 'manual_resend';

  return sql.begin(async (tx) => {
    const record = async (status: LegalPackStatus, error: string | null): Promise<string | null> => {
      const [row] = await tx<{ id: string }[]>`
        insert into legal_pack_emails (user_id, firm_id, email, legal_version, reason, status, error, sent_at)
        values (${r.user_id}::uuid, ${r.firm_id}::uuid, ${email}, ${version}, ${reason}, ${status}, ${error ? error.slice(0, 1000) : null},
                ${status === 'sent' ? new Date() : null})
        on conflict (user_id, legal_version) where status = 'sent' and reason <> 'manual_resend' do nothing
        returning id`;
      return row?.id ?? null;
    };

    await tx`select pg_advisory_xact_lock(hashtext(${`legal-pack:${r.user_id}:${version}`}))`;
    if (automatic) {
      const skip = automaticSkipReason(r);
      if (skip) {
        logger.info({ userId: r.user_id, reason, skip }, 'legal pack email skipped');
        return { status: 'skipped' as const, id: await record('skipped', skip), error: skip };
      }
      const [seen] = await tx<{ id: string }[]>`
        select id from legal_pack_emails
        where user_id = ${r.user_id}::uuid and legal_version = ${version} and status = 'sent' and reason <> 'manual_resend'
        limit 1`;
      if (seen) return { status: 'already_sent' as const, id: null, error: null };
    }
    if (!email.includes('@')) {
      return { status: 'skipped' as const, id: await record('skipped', 'no email address'), error: 'no email address' };
    }
    if (!env.hasSmtp) {
      const why = 'SMTP is not configured';
      logger.warn({ userId: r.user_id, reason }, 'legal pack email skipped: SMTP is not configured');
      return { status: 'skipped' as const, id: await record('skipped', why), error: why };
    }
    const doc = await loadLegalDocument();
    if (!doc.ok) {
      await reportError(doc.error, r, reason);
      return { status: 'failed' as const, id: await record('failed', doc.error), error: doc.error };
    }
    const { subject, body, filename } = legalPackEmail({ name: r.name, version: doc.version, effective: doc.effective, complimentary: r.complimentary });
    const ok = await emailService.send({
      to: email, subject, body,
      attachments: [{ filename, content: doc.pdf, contentType: 'application/pdf' }],
    });
    if (!ok) {
      const why = 'the mail server did not accept the email';
      return { status: 'failed' as const, id: await record('failed', why), error: why, retry: true };
    }
    logger.info({ userId: r.user_id, firmId: r.firm_id, reason, version }, 'legal pack sent by email');
    return { status: 'sent' as const, id: await record('sent', null), error: null };
  }) as Promise<LegalPackOutcome>;
}

export interface LegalPackSendRow {
  id: string; user_id: string | null; firm_id: string | null; firm_name: string | null; email: string;
  legal_version: string; reason: LegalPackReason; status: LegalPackStatus; error: string | null;
  created_at: Date; sent_at: Date | null;
}

export const legalPackEmailService = {
  /** The firm's first paid invoice → the owner. Renewals, later packs and simulated payments: nothing. */
  async forInvoice(invoiceId: string): Promise<LegalPackOutcome> {
    const sql = db();
    if (!sql) return { status: 'off', id: null, error: null };
    if (!/^[0-9a-f-]{36}$/i.test(invoiceId)) return { status: 'missing', id: null, error: null };
    const [inv] = await sql<{ id: string; firm_id: string; issued_at: Date; razorpay_payment_id: string }[]>`
      select id, firm_id, issued_at, razorpay_payment_id from subscription_invoices where id = ${invoiceId}::uuid`;
    if (!inv) return { status: 'missing', id: null, error: null };
    // First = no earlier invoice for this firm, and no paid billing event a day
    // or more before it (a payer from before invoices were issued). The day of
    // slack keeps this payment's own events (activated beside charged) out.
    const [earlier] = await sql<{ x: number }[]>`
      select 1 as x from subscription_invoices
      where firm_id = ${inv.firm_id}::uuid and id <> ${inv.id}::uuid and issued_at <= ${inv.issued_at}
      union all
      select 1 as x from billing_events
      where firm_id = ${inv.firm_id}::uuid
        and kind in ('subscription_active', 'renewed', 'plan_changed', 'pack_bought')
        and provider <> 'test' and coalesce(amount_paise, amount_inr::bigint * 100, 0) > 0
        and created_at < ${inv.issued_at}::timestamptz - interval '1 day'
      limit 1`;
    if (earlier) return { status: 'not_first', id: null, error: null };
    const [simulated] = await sql<{ x: number }[]>`
      select 1 as x from billing_events where provider_ref = ${inv.razorpay_payment_id} and provider = 'test' limit 1`;
    if (simulated) return { status: 'test_payment', id: null, error: null };
    const owner = await ownerOfFirm(inv.firm_id);
    if (!owner) {
      logger.warn({ invoiceId, firmId: inv.firm_id }, 'legal pack email: firm has no active user');
      return { status: 'no_recipient', id: null, error: null };
    }
    return deliver(owner, 'first_payment');
  },

  /** A free account was given: the account's owner. */
  async forComplimentary(userId: string, firmId: string): Promise<LegalPackOutcome> {
    const r = await userById(userId);
    if (!r || r.firm_id !== firmId) return { status: 'no_recipient', id: null, error: null };
    return deliver(r, 'complimentary');
  },

  /** Admin "Send again": any user, outside the once-per-version rule. The route audits it. */
  async resend(userId: string): Promise<LegalPackOutcome | null> {
    const r = await userById(userId);
    if (!r) return null;
    return deliver(r, 'manual_resend');
  },

  /** The backfill script: the same automatic rules, for a firm owner who never got it. */
  async backfillOne(userId: string, reason: 'first_payment' | 'complimentary'): Promise<LegalPackOutcome> {
    const r = await userById(userId);
    if (!r) return { status: 'no_recipient', id: null, error: null };
    return deliver(r, reason);
  },

  /** The `legal.pack_email` job. Throws only when the mail server refused it, so pg-boss retries. */
  async runJob(data: LegalPackJob): Promise<LegalPackOutcome> {
    const out = data.source === 'invoice'
      ? await legalPackEmailService.forInvoice(data.invoiceId)
      : await legalPackEmailService.forComplimentary(data.userId, data.firmId);
    if ('retry' in out && out.retry) throw new Error(`legal pack email: ${out.error}`);
    return out;
  },

  /** Latest sends (all firms, or one firm), newest first. */
  async list(o: { firmId?: string | null; limit?: number } = {}): Promise<LegalPackSendRow[]> {
    const sql = db();
    if (!sql) return [];
    const limit = Math.min(Math.max(o.limit ?? 200, 1), 200);
    const firmId = o.firmId ?? null;
    return sql<LegalPackSendRow[]>`
      select e.id, e.user_id, e.firm_id, f.name as firm_name, e.email, e.legal_version, e.reason, e.status, e.error, e.created_at, e.sent_at
      from legal_pack_emails e left join firms f on f.id = e.firm_id
      where (${firmId}::uuid is null or e.firm_id = ${firmId}::uuid)
      order by e.created_at desc
      limit ${limit}`;
  },

  async get(id: string): Promise<LegalPackSendRow | null> {
    const sql = db();
    if (!sql) return null;
    const [r] = await sql<LegalPackSendRow[]>`
      select e.id, e.user_id, e.firm_id, f.name as firm_name, e.email, e.legal_version, e.reason, e.status, e.error, e.created_at, e.sent_at
      from legal_pack_emails e left join firms f on f.id = e.firm_id
      where e.id = ${id}::uuid`;
    return r ?? null;
  },

  /**
   * The backfill script's list: active paid and free (complimentary) firms
   * whose owner has no 'sent' row for the current version. Superadmins, test
   * accounts and demo firms are left out (as the automatic sends do).
   */
  async backfillCandidates(): Promise<Array<{ firm_id: string; firm_name: string; user_id: string; email: string; reason: 'first_payment' | 'complimentary' }>> {
    const sql = db();
    if (!sql) return [];
    const testEmails = [...new Set([...env.razorpay.testEmails, ...env.signupTestEmails])];
    const rows = await sql<Array<{ firm_id: string; firm_name: string; user_id: string; email: string; complimentary: boolean }>>`
      select f.id as firm_id, f.name as firm_name, o.id as user_id, o.email, coalesce(f.complimentary, false) as complimentary
      from firms f
      cross join lateral (
        select u.id, u.email, u.is_superadmin from users u
        where u.firm_id = f.id and u.status = 'active'
        order by (u.role in ('Solo Advocate', 'Managing Partner')) desc, u.created_at
        limit 1
      ) o
      where f.status = 'active' and not coalesce(f.is_demo, false)
        and (
          (${sql.unsafe(PAID_NOW)})
          or (coalesce(f.complimentary, false) and f.plan_status = 'active' and (f.renews_at is null or f.renews_at > now())) -- a free account with no end date counts too
        )
        and not o.is_superadmin
        and lower(o.email) <> all(${testEmails}::text[])
        and not exists (
          select 1 from legal_pack_emails e
          where e.user_id = o.id and e.legal_version = ${TERMS_VERSION} and e.status = 'sent'
        )
      order by f.name`;
    return rows.map((r) => ({ firm_id: r.firm_id, firm_name: r.firm_name, user_id: r.user_id, email: r.email, reason: r.complimentary ? 'complimentary' : 'first_payment' }));
  },

  owner: ownerOfFirm,
};

/** Queue the job. Never throws: the payment / grant that calls this has already happened. */
export async function queueLegalPackEmail(data: LegalPackJob): Promise<void> {
  const key = data.source === 'invoice' ? `legal-pack:inv:${data.invoiceId}` : `legal-pack:comp:${data.userId}`;
  await import('./jobs.service')
    .then(({ jobs }) => jobs.enqueue('legal.pack_email', data, { singletonKey: key, retryLimit: 3, retryDelay: 120, retryBackoff: true }))
    .catch((e: unknown) => logger.error({ err: e, ...data }, 'legal pack email job not queued'));
}
