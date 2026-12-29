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

/** A sales message (sales-pipeline.md): free text or reply buttons inside the
 *  24-hour window, a named-param template outside it. */
export type SalesWhatsApp =
  | { type: 'text'; body: string }
  | { type: 'buttons'; body: string; buttons: string[] }
  /** headerMediaUrl: a per-message header file for a VIDEO / DOCUMENT template (nurture v2; not used yet). */
  | { type: 'template'; template: string; params: Record<string, string>; headerMediaUrl?: string };

/** A customer's WhatsApp marketing choice as Wasi records it (POST /api/v1/contacts/consent). */
export type WasiConsentStatus = 'opted_in' | 'opted_out';
export type WasiConsentMethod = 'website_form' | 'whatsapp_reply' | 'other';

/** Wasi refused a free-form message: more than 24 hours since the customer wrote. */
export class WindowClosedError extends Error {}

async function salesViaWasi(phone: string, msg: SalesWhatsApp, idempotencyKey: string): Promise<{ id: string | null; wamid: string | null }> {
  if (!env.WASI_API_KEY || !env.WASI_CLIENT_ID) throw new Error('WhatsApp (Wasi) is not configured');
  const to = phone.replace(/^\+/, '');
  const payload = msg.type === 'text' ? { type: 'text', body: msg.body }
    : msg.type === 'buttons' ? { type: 'interactive', body: msg.body, buttons: msg.buttons.map((title, i) => ({ id: `b${i}`, title })) }
    : { type: 'template', template: msg.template, params: msg.params, ...(msg.headerMediaUrl ? { headerMediaUrl: msg.headerMediaUrl } : {}) };
  const res = await fetch(`${env.WASI_API_BASE_URL.replace(/\/$/, '')}/api/v1/messages`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.WASI_API_KEY}`, 'Content-Type': 'application/json', 'Idempotency-Key': idempotencyKey },
    body: JSON.stringify({ client_id: env.WASI_CLIENT_ID, to, ...payload }),
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) {
    const detail = (await res.text().catch(() => '')).slice(0, 300);
    if (res.status === 409 && detail.includes('session_window_closed')) throw new WindowClosedError('More than 24 hours since the customer last wrote: only an approved template can be sent.');
    throw new Error(`Wasi ${res.status}: ${detail}`);
  }
  // 201 sent, or 202 queued (Wasi retries it itself: never resend).
  const j = (await res.json().catch(() => ({}))) as { id?: string; meta_message_id?: string };
  return { id: j.id ?? null, wamid: j.meta_message_id ?? null };
}

async function consentViaWasi(phone: string, status: WasiConsentStatus, method: WasiConsentMethod, note: string): Promise<void> {
  if (!env.WASI_API_KEY) throw new Error('WhatsApp (Wasi) is not configured');
  const res = await fetch(`${env.WASI_API_BASE_URL.replace(/\/$/, '')}/api/v1/contacts/consent`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.WASI_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ phone: phone.replace(/^\+/, ''), status, method, note: note.slice(0, 200) }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) {
    const detail = (await res.text().catch(() => '')).slice(0, 300);
    throw new Error(`Wasi ${res.status}: ${detail}`);
  }
}

export const whatsappService = {
  /**
   * Where a sent message is now, from Wasi (GET /api/v1/messages/:id/status):
   * queued / sent / delivered / read / failed, with Meta's error code when it
   * failed. null when Wasi is not configured or did not answer (try later).
   */
  async messageStatus(wasiMessageId: string): Promise<{ status: string; metaErrorCode: number | null } | null> {
    if (env.WHATSAPP_PROVIDER !== 'wasi' || !env.WASI_API_KEY) return null;
    const res = await fetch(`${env.WASI_API_BASE_URL.replace(/\/$/, '')}/api/v1/messages/${encodeURIComponent(wasiMessageId)}/status`, {
      headers: { Authorization: `Bearer ${env.WASI_API_KEY}` },
      signal: AbortSignal.timeout(8_000),
    }).catch(() => null);
    if (!res?.ok) return null;
    const j = (await res.json().catch(() => ({}))) as { status?: string; meta_error_code?: number | null };
    if (!j.status) return null;
    return { status: String(j.status).toLowerCase(), metaErrorCode: typeof j.meta_error_code === 'number' ? j.meta_error_code : null };
  },

  /** Sends a sales message. Returns Wasi's ids; throws with the reason. */
  async sendSales(phone: string, msg: SalesWhatsApp, idempotencyKey: string): Promise<{ id: string | null; wamid: string | null }> {
    if (env.WHATSAPP_PROVIDER === 'wasi') return salesViaWasi(phone, msg, idempotencyKey);
    if (env.WHATSAPP_PROVIDER === 'console' && !env.isProd) {
      logger.info({ last4: phone.slice(-4), type: msg.type }, 'whatsapp(console): sales message - not actually sent');
      return { id: null, wamid: null };
    }
    throw new Error(`Sales messages are not supported for provider ${env.WHATSAPP_PROVIDER}`);
  },

  /**
   * Records the customer's marketing choice on Wasi, which refuses Marketing
   * templates to a contact with no recorded choice (consent_required) and
   * everything to one marked opted_out. Throws with the reason.
   */
  async setConsent(phone: string, status: WasiConsentStatus, method: WasiConsentMethod, note: string): Promise<void> {
    if (env.WHATSAPP_PROVIDER === 'wasi') return consentViaWasi(phone, status, method, note);
    if (env.WHATSAPP_PROVIDER === 'console' && !env.isProd) {
      logger.info({ last4: phone.slice(-4), status, method }, 'whatsapp(console): contact consent - not actually sent');
      return;
    }
    logger.warn({ provider: env.WHATSAPP_PROVIDER }, 'whatsapp: contact consent not supported for this provider');
  },

  /** Templates on the Wasi account, with the named params each one takes. */
  async listTemplates(): Promise<Array<{ name: string; status: string; category: string | null; language: string | null; body: string | null; params: string[] }>> {
    if (env.WHATSAPP_PROVIDER !== 'wasi' || !env.WASI_API_KEY) return [];
    const res = await fetch(`${env.WASI_API_BASE_URL.replace(/\/$/, '')}/api/v1/templates`, {
      headers: { Authorization: `Bearer ${env.WASI_API_KEY}` },
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) throw new Error(`Wasi ${res.status}: could not list templates`);
    const j = (await res.json().catch(() => ({}))) as unknown;
    const list = (Array.isArray(j) ? j : ((j as { data?: unknown[]; templates?: unknown[] }).data ?? (j as { templates?: unknown[] }).templates ?? [])) as Array<Record<string, unknown>>;
    return list.map((t) => {
      const body = typeof t.body === 'string' ? t.body : null;
      const examples = t.bodyParamExamples && typeof t.bodyParamExamples === 'object' ? Object.keys(t.bodyParamExamples as object) : [];
      const inBody = body ? [...body.matchAll(/\{\{\s*([\w]+)\s*\}\}/g)].map((m) => m[1]!) : [];
      return {
        name: String(t.name ?? ''), status: String(t.status ?? ''),
        category: typeof t.category === 'string' ? t.category : null,
        language: typeof t.language === 'string' ? t.language : null,
        body, params: [...new Set([...examples, ...inBody])],
      };
    }).filter((t) => t.name);
  },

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
