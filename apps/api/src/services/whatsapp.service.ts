/**
 * WhatsApp OTP sender.
 *
 * Feature code calls `whatsappService.sendOtp()` and never talks to a
 * provider directly, so swapping providers is a change here only.
 *
 *   console - logs the code (dev). Refused in production so a code can never
 *             end up only in a log file.
 *   wasi    - Wasi Hub API (POST /api/v1/messages), the approved provider.
 *   meta    - WhatsApp Cloud API, sending an approved "authentication"
 *             template whose body takes the code as {{1}} and whose
 *             copy-code button takes it as the URL parameter.
 *
 * Unlike email.service, a failed send throws: the user is waiting on the
 * screen for this code, and silently succeeding would strand them.
 */
import { env } from '../env';
import { logger } from '../logger';
import { HttpError } from '../lib/errors';

/** Delivery state of a sent code, from Wasi's message status. */
export type OtpDelivery = 'pending' | 'delivered' | 'failed';

export const NOT_ON_WHATSAPP =
  'WhatsApp could not deliver a code to this number. Check that it is a WhatsApp number, or use a different one.';

/** Wasi status -> our three states (pending -> sent -> delivered -> read, or failed). */
async function wasiDelivery(messageId: string): Promise<{ state: OtpDelivery; metaErrorCode: number | null }> {
  const res = await fetch(`${env.WASI_API_BASE_URL.replace(/\/$/, '')}/api/v1/messages/${encodeURIComponent(messageId)}/status`, {
    headers: { Authorization: `Bearer ${env.WASI_API_KEY}` },
    signal: AbortSignal.timeout(5_000),
  });
  if (!res.ok) return { state: 'pending', metaErrorCode: null };
  const j = (await res.json().catch(() => ({}))) as { status?: string; meta_error_code?: number | null };
  const state: OtpDelivery = j.status === 'failed' ? 'failed' : j.status === 'delivered' || j.status === 'read' ? 'delivered' : 'pending';
  return { state, metaErrorCode: j.meta_error_code ?? null };
}

/** How long a send waits for WhatsApp to say delivered/failed (owner 2026-12-25:
 *  a number that is not on WhatsApp must not reach the code screen). Meta
 *  usually fails such a number within a few seconds; a real phone that is
 *  offline stays "sent", so after this we let the user through and the code
 *  screen keeps asking (GET /auth/phone-code/:id/delivery). */
const DELIVERY_WAIT_MS = Number(process.env['OTP_DELIVERY_WAIT_MS'] ?? 6000);
const DELIVERY_POLL_MS = 1000;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function waitForDelivery(messageId: string, phone: string): Promise<void> {
  const until = Date.now() + DELIVERY_WAIT_MS;
  while (Date.now() < until) {
    await sleep(DELIVERY_POLL_MS);
    const d = await wasiDelivery(messageId).catch(() => ({ state: 'pending' as const, metaErrorCode: null }));
    if (d.state === 'delivered') return;
    if (d.state === 'failed') {
      logger.warn({ metaErrorCode: d.metaErrorCode, last4: phone.slice(-4) }, 'whatsapp: OTP not delivered');
      throw new HttpError(400, NOT_ON_WHATSAPP, { code: 'not_on_whatsapp' });
    }
  }
}

async function sendViaWasi(phone: string, code: string): Promise<string | null> {
  if (!env.WASI_API_KEY || !env.WASI_CLIENT_ID) {
    throw new HttpError(503, 'WhatsApp verification is not configured.');
  }
  const res = await fetch(`${env.WASI_API_BASE_URL.replace(/\/$/, '')}/api/v1/messages`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.WASI_API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      client_id: env.WASI_CLIENT_ID,
      to: phone.replace(/^\+/, ''),
      type: 'template',
      template: env.WHATSAPP_OTP_TEMPLATE,
      // The template's copy-code button reuses {{1}}; Wasi fills it.
      params: { '1': code },
    }),
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => '');
    logger.error({ status: res.status, detail: detail.slice(0, 500) }, 'whatsapp: wasi send failed');
    throw new HttpError(502, 'Could not send the WhatsApp code. Check the number and try again.');
  }
  const sent = (await res.json().catch(() => ({}))) as { id?: string };
  if (!sent.id) return null;
  await waitForDelivery(sent.id, phone);
  return sent.id;
}

async function sendViaMeta(phone: string, code: string): Promise<void> {
  if (!env.WHATSAPP_META_PHONE_NUMBER_ID || !env.WHATSAPP_META_ACCESS_TOKEN) {
    throw new HttpError(503, 'WhatsApp verification is not configured.');
  }
  const url = `https://graph.facebook.com/${env.WHATSAPP_META_API_VERSION}/${env.WHATSAPP_META_PHONE_NUMBER_ID}/messages`;
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.WHATSAPP_META_ACCESS_TOKEN}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      messaging_product: 'whatsapp',
      to: phone.replace(/^\+/, ''),
      type: 'template',
      template: {
        name: env.WHATSAPP_OTP_TEMPLATE,
        language: { code: env.WHATSAPP_OTP_TEMPLATE_LANG },
        components: [
          { type: 'body', parameters: [{ type: 'text', text: code }] },
          { type: 'button', sub_type: 'url', index: '0', parameters: [{ type: 'text', text: code }] },
        ],
      },
    }),
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => '');
    logger.error({ status: res.status, detail: detail.slice(0, 500) }, 'whatsapp: meta send failed');
    throw new HttpError(502, 'Could not send the WhatsApp code. Check the number and try again.');
  }
}

/** A business-started template message with named text params (Wasi only). */
async function templateViaWasi(phone: string, template: string, params: Record<string, string>): Promise<void> {
  if (!env.WASI_API_KEY || !env.WASI_CLIENT_ID) throw new Error('WhatsApp (Wasi) is not configured');
  const res = await fetch(`${env.WASI_API_BASE_URL.replace(/\/$/, '')}/api/v1/messages`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.WASI_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ client_id: env.WASI_CLIENT_ID, to: phone.replace(/^\+/, ''), type: 'template', template, params }),
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) {
    const detail = (await res.text().catch(() => '')).slice(0, 300);
    throw new Error(`Wasi ${res.status}: ${detail}`);
  }
}

export const whatsappService = {
  /** Sends the code. Returns the provider's message id when it can be
   *  checked later (Wasi), else null. Throws not_on_whatsapp when WhatsApp
   *  reports the number undeliverable within a few seconds. */
  async sendOtp(phone: string, code: string): Promise<string | null> {
    switch (env.WHATSAPP_PROVIDER) {
      case 'wasi':
        return sendViaWasi(phone, code);
      case 'meta':
        await sendViaMeta(phone, code);
        return null;
      case 'console':
        if (env.isProd) throw new HttpError(503, 'WhatsApp verification is not configured.');
        logger.info({ phone, code }, 'whatsapp(console): OTP - not actually sent');
        return null;
    }
  },

  /** Delivery state of a code sent earlier (message id from sendOtp). */
  async otpDelivery(messageId: string): Promise<OtpDelivery> {
    if (env.WHATSAPP_PROVIDER !== 'wasi') return 'pending';
    return (await wasiDelivery(messageId).catch(() => ({ state: 'pending' as const }))).state;
  },

  /** Send an approved template (invoice etc.). Throws with the provider's reason. */
  async sendTemplate(phone: string, template: string, params: Record<string, string>): Promise<void> {
    if (env.WHATSAPP_PROVIDER === 'wasi') return templateViaWasi(phone, template, params);
    if (env.WHATSAPP_PROVIDER === 'console' && !env.isProd) {
      logger.info({ phone, template, params }, 'whatsapp(console): template - not actually sent');
      return;
    }
    throw new Error(`WhatsApp templates are not supported for provider ${env.WHATSAPP_PROVIDER}`);
  },
};
