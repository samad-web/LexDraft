/**
 * Wasi webhook events (sales-pipeline.md): customer messages and delivery status.
 * POST /api/webhooks/wasi, signed with WASI_WEBHOOK_SECRET (x-wasi-signature-256).
 * Wasi delivers at least once and out of order: a message is deduped on its wamid.
 */
import { createHmac, timingSafeEqual } from 'node:crypto';
import { db } from '../../db/client';
import { env } from '../../env';
import { logger } from '../../logger';
import { START_WORDS, STOP_WORDS, normaliseReply } from '../../lib/sales/rules';
import { addActivity, type LeadRow } from './leads.repo';
import { fireTrigger } from './engine';
import { handleReply, stopRunsForLead } from './flows.engine';

export function verifyWasiSignature(rawBody: Buffer | undefined, header: string | undefined): { ok: true } | { ok: false; status: number; reason: string } {
  const secret = env.WASI_WEBHOOK_SECRET;
  if (!secret) return { ok: false, status: 503, reason: 'Wasi webhook secret is not configured' };
  const supplied = (header ?? '').replace(/^sha256=/, '');
  if (!/^[0-9a-f]{64}$/i.test(supplied)) return { ok: false, status: 401, reason: 'Missing or malformed signature' };
  const expected = createHmac('sha256', secret).update(rawBody ?? Buffer.alloc(0)).digest();
  const given = Buffer.from(supplied, 'hex');
  return given.length === expected.length && timingSafeEqual(given, expected) ? { ok: true } : { ok: false, status: 401, reason: 'Signature verification failed' };
}

interface WasiEvent {
  event?: string;
  data?: {
    message_id?: string;
    wasi_message_id?: string;
    status?: string;
    error?: { code?: number | string; message?: string } | null;
    contact?: { wa_id?: string | null; name?: string | null };
    message?: { body?: string | null; sent_at?: string | null; interactive?: Record<string, unknown> | null };
  };
}

/** Text of a message: the typed body, or the tapped button's title. */
function textOf(m: NonNullable<WasiEvent['data']>['message']): string {
  if (m?.body?.trim()) return m.body.trim();
  const i = m?.interactive as Record<string, unknown> | null | undefined;
  const pick = (o: unknown): string | null => {
    if (!o || typeof o !== 'object') return null;
    const r = o as Record<string, unknown>;
    return typeof r.title === 'string' ? r.title : pick(r.button_reply) ?? pick(r.list_reply) ?? pick(r.button);
  };
  return pick(i)?.trim() ?? '';
}

const STATUS_RANK: Record<string, number> = { QUEUED: 0, SENT: 1, DELIVERED: 2, READ: 3 };

export async function handleWasiEvent(body: WasiEvent): Promise<void> {
  const sql = db();
  if (!sql || !body?.data) return;
  if (body.event === 'message.status') return applyStatus(body.data);
  if (body.event !== 'message.received') return;

  const d = body.data;
  const waId = d.contact?.wa_id?.replace(/\D/g, '');
  const wamid = d.message_id;
  if (!waId || !wamid) return;
  const phone = `+${waId}`;
  const text = textOf(d.message);
  const sentAt = d.message?.sent_at ? new Date(d.message.sent_at) : new Date();
  // The 24-hour window runs from when they wrote (never later than now).
  const at = Number.isNaN(sentAt.getTime()) || sentAt > new Date() ? new Date() : sentAt;

  // Store first; a redelivered message stops here.
  const [msg] = await sql<{ id: string }[]>`
    insert into crm_messages (phone, direction, body, status, wamid)
    values (${phone}, 'IN', ${text || '(media or unsupported message)'}, 'RECEIVED', ${wamid})
    on conflict (wamid) do nothing returning id`;
  if (!msg) return;

  const name = d.contact?.name?.trim() || phone;
  const [lead] = await sql<(LeadRow & { inserted: boolean })[]>`
    insert into crm_leads (name, phone, source, last_inbound_at, last_contact_at)
    values (${name.slice(0, 120)}, ${phone}, 'WHATSAPP', ${at}, ${at})
    on conflict (phone) do update set
      last_inbound_at = greatest(coalesce(crm_leads.last_inbound_at, '-infinity'), excluded.last_inbound_at),
      last_contact_at = greatest(coalesce(crm_leads.last_contact_at, '-infinity'), excluded.last_contact_at)
    returning *, (xmax = 0) as inserted`;
  if (!lead) return;
  await sql`update crm_messages set lead_id = ${lead.id}::uuid where id = ${msg.id}::uuid`;

  const word = normaliseReply(text);
  if (STOP_WORDS.has(word)) {
    await sql`update crm_leads set message_opt_in = false where id = ${lead.id}::uuid`;
    const stopped = await stopRunsForLead(lead.id, { reason: 'Customer sent STOP' });
    await addActivity(lead.id, { type: 'SYSTEM', title: 'Customer sent STOP: no more automated WhatsApp messages', body: stopped ? `${stopped} flow run(s) stopped` : null });
    return;
  }
  if (START_WORDS.has(word)) {
    await sql`update crm_leads set message_opt_in = true where id = ${lead.id}::uuid`;
    await addActivity(lead.id, { type: 'SYSTEM', title: 'Customer sent START: WhatsApp messages back on' });
    return;
  }

  if (lead.inserted) {
    // A new number: LEAD_CREATED flows answer this first message (they wrote
    // first, so quiet hours don't apply), and it is not also a reply to them.
    await addActivity(lead.id, { type: 'SYSTEM', title: 'First WhatsApp message' });
    await fireTrigger('LEAD_CREATED', { leadId: lead.id, refKey: `created:${lead.id}`, replying: true });
    await fireTrigger('MESSAGE_RECEIVED', { leadId: lead.id, refKey: `in:${wamid}`, text, skipFlows: true });
    return;
  }
  const consumed = await handleReply(lead.id, text);
  await fireTrigger('MESSAGE_RECEIVED', { leadId: lead.id, refKey: `in:${wamid}`, text, skipFlows: consumed });
}

async function applyStatus(d: NonNullable<WasiEvent['data']>) {
  const sql = db();
  if (!sql) return;
  const status = String(d.status ?? '').toUpperCase();
  if (!['SENT', 'DELIVERED', 'READ', 'FAILED'].includes(status)) return;
  const error = status === 'FAILED' ? String(d.error?.message ?? d.error?.code ?? 'Not delivered').slice(0, 500) : null;
  const rows = await sql<{ id: string; status: string }[]>`
    select id, status from crm_messages
    where direction = 'OUT' and ((${d.wasi_message_id ?? null}::text is not null and wasi_id = ${d.wasi_message_id ?? null})
       or (${d.message_id ?? null}::text is not null and wamid = ${d.message_id ?? null}))`;
  for (const r of rows) {
    // Out of order: never go back from Read to Delivered.
    if (status !== 'FAILED' && (STATUS_RANK[r.status] ?? 0) >= (STATUS_RANK[status] ?? 0)) continue;
    await sql`update crm_messages set status = ${status}, error = ${error}, wamid = coalesce(wamid, ${d.message_id ?? null}) where id = ${r.id}::uuid`
      .catch((err) => logger.warn({ err }, 'sales: message status not saved'));
  }
}
