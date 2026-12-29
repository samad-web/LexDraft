/**
 * Wasi webhook events (sales-pipeline.md): customer messages and delivery status.
 * POST /api/webhooks/wasi, signed with WASI_WEBHOOK_SECRET (x-wasi-signature-256).
 * Wasi delivers at least once and out of order: a message is deduped on its wamid.
 *
 * Nurture v2 (whatsapp-nurture-v2.md):
 *  - the WhatsApp number is shared with another product, so a number DifAi does
 *    not know (no lead, user or demo booking) that does not mention DifAi is
 *    stored unrouted and left alone: no lead, no reply, no STOP handling;
 *  - a known lead's reply goes through the reply router (lib/sales/reply-intents.ts):
 *    STOP (promotions) / STOP ALL / START, the consent buttons, wrong number,
 *    who is this, price, and a task for a person for the rest.
 */
import { createHmac, timingSafeEqual } from 'node:crypto';
import { db } from '../../db/client';
import { env } from '../../env';
import { logger } from '../../logger';
import { PLANS, MUNSHI } from '../../lib/plans';
import { MEDIA_PLACEHOLDER, classify, type ReplyIntent } from '../../lib/sales/reply-intents';
import { replyBy } from '../../lib/sales/working-hours';
import { addActivity, findLead, type LeadRow } from './leads.repo';
import { fireTrigger } from './engine';
import { keywordFlowFor, pauseRunsOnReply, replyOutcome, stopMarketingRuns, stopRunsForLead, waitingReply } from './flows.engine';
import { grantWhatsappConsent, leadVars, sendToLead, stopMarketing, wasiConsent } from './messaging';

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
    message?: {
      body?: string | null; sent_at?: string | null; interactive?: Record<string, unknown> | null;
      // Media as Wasi may send it: a type and a media object, or the WhatsApp-style object under the type's name.
      type?: string | null;
      media?: { id?: string | null; url?: string | null; link?: string | null; mime_type?: string | null } | null;
      [k: string]: unknown;
    };
  };
}

const MEDIA_TYPES = ['audio', 'voice', 'image', 'video', 'document', 'sticker', 'location', 'contacts'] as const;

/** A voice note, image, document...: its type and Wasi's media id or URL. Null for text and button taps. */
export function mediaOf(m: NonNullable<WasiEvent['data']>['message']): { type: string; ref: string | null } | null {
  if (!m) return null;
  const pickRef = (o: unknown): string | null => {
    if (!o || typeof o !== 'object') return null;
    const r = o as Record<string, unknown>;
    const v = r.id ?? r.media_id ?? r.url ?? r.link;
    return typeof v === 'string' && v.trim() ? v.trim().slice(0, 500) : null;
  };
  const declared = typeof m.type === 'string' ? m.type.toLowerCase() : null;
  if (declared && declared !== 'text' && declared !== 'interactive' && declared !== 'button') {
    return { type: declared.slice(0, 40), ref: pickRef(m.media) ?? pickRef(m[declared]) };
  }
  for (const t of MEDIA_TYPES) if (m[t] && typeof m[t] === 'object') return { type: t, ref: pickRef(m[t]) };
  if (m.media && typeof m.media === 'object') return { type: 'media', ref: pickRef(m.media) };
  return null;
}

/** Mentions DifAi: the click-to-chat prefill "Hi DifAi" on every difai.in link and poster. */
const MENTIONS_DIFAI = /\bdifai\b/i;

/** A number DifAi knows: a lead, an account or a demo booking. */
async function knownNumber(phone: string): Promise<boolean> {
  const sql = db();
  if (!sql) return false;
  const [r] = await sql<{ known: boolean }[]>`
    select exists (select 1 from crm_leads where phone = ${phone})
        or exists (select 1 from users where phone = ${phone})
        or exists (select 1 from demo_requests where phone = ${phone}) as known`;
  return !!r?.known;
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

  const media = mediaOf(d.message);
  // Store first; a redelivered message stops here.
  const [msg] = await sql<{ id: string }[]>`
    insert into crm_messages (phone, direction, body, status, wamid, media_type, media_ref)
    values (${phone}, 'IN', ${text || MEDIA_PLACEHOLDER}, 'RECEIVED', ${wamid}, ${media?.type ?? null}, ${media?.ref ?? null})
    on conflict (wamid) do nothing returning id`;
  if (!msg) return;

  // Shared number: someone writing to the other product is not a DifAi lead.
  if (!MENTIONS_DIFAI.test(text) && !(await knownNumber(phone))) {
    await sql`update crm_messages set unrouted_reason = 'unknown_number_shared_inbox' where id = ${msg.id}::uuid`;
    return;
  }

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

  const intent = classify(text, { media: !!media });
  if (await applyOptChoice(lead, intent)) return;

  if (lead.inserted) {
    // A new number: LEAD_CREATED flows answer this first message (they wrote
    // first, so quiet hours don't apply), and it is not also a reply to them.
    await addActivity(lead.id, { type: 'SYSTEM', title: 'First WhatsApp message' });
    await fireTrigger('LEAD_CREATED', { leadId: lead.id, refKey: `created:${lead.id}`, replying: true });
    await fireTrigger('MESSAGE_RECEIVED', { leadId: lead.id, refKey: `in:${wamid}`, text, skipFlows: true });
    return;
  }

  // A run waiting for this reply takes it first (unless it is a STOP / START, handled above).
  let consumed = false;
  const waiting = await waitingReply(lead.id, text);
  if (waiting && waiting.option >= 0) {
    consumed = (await replyOutcome(lead.id, text)) !== 'none';
  } else {
    // A keyword flow answers its keyword itself; a waiting step with an 'any reply' output makes its own task.
    const flowAnswers = await keywordFlowFor(text);
    const taskCreated = flowAnswers ? true : await routeIntent(lead, intent, text, { flowMakesTask: !!waiting?.hasAny });
    const ack = intent === 'emoji_ack';
    const out = await replyOutcome(lead.id, text, { taskCreated, ack });
    consumed = out !== 'none';
    // Runs in a wait: a person answers before the next message (pausing flows only).
    if (out !== 'paused') await pauseRunsOnReply(lead.id, text, { taskCreated: taskCreated || out === 'stopped', ack });
  }
  await fireTrigger('MESSAGE_RECEIVED', { leadId: lead.id, refKey: `in:${wamid}`, text, skipFlows: consumed });
}

// ---- reply router -----------------------------------------------------------

export const REPLIES = {
  stopMarketing: 'Done. DifAi will not send you tips or updates. You will still get messages about a demo you book or a payment you make; reply STOP ALL to stop those too.',
  stopAll: 'Done. DifAi will not message this number again. Reply START if you change your mind.',
  start: 'Welcome back. DifAi tips are on again for this number. Reply STOP at any time.',
  wrongNumber: 'Sorry for the trouble. We have removed this number and will not message it again.',
  whoIsThis: 'This is DifAi, the drafting and case diary app for advocates from Sirah Digital. This number signed up or wrote to us at difai.in. Reply STOP and we will not send tips again.',
} as const;

const inr = (n: number) => n.toLocaleString('en-IN');
/** The four prices, from lib/plans.ts so they never drift. */
export function priceReply(): string {
  return [
    'DifAi prices (GST extra):',
    `- Advocate: Rs ${inr(PLANS.advocate.monthlyInr)} a month, 1 advocate`,
    `- Chambers: Rs ${inr(PLANS.chambers.monthlyInr)} a month, ${PLANS.chambers.seats} advocates`,
    `- Firm: Rs ${inr(PLANS.law_firm.monthlyInr)} a month, ${PLANS.law_firm.seats} advocates`,
    `- Munshi (clerk) seat: Rs ${inr(MUNSHI.monthlyInr)} a month on any plan`,
    `Yearly costs 11 months' price (Advocate Rs ${inr(PLANS.advocate.annualInr)} a year).`,
  ].join('\n');
}

/** A confirmation or answer. A failure is logged, never thrown: the choice itself is already saved. */
async function reply(lead: LeadRow, text: string, ignoreOptOut = false) {
  try {
    await sendToLead({ ...lead, last_inbound_at: lead.last_inbound_at ?? new Date() }, { text, automated: true, ignoreOptOut });
  } catch (err) {
    logger.warn({ err, leadId: lead.id }, 'sales: WhatsApp reply not sent');
  }
}

async function makeTask(lead: LeadRow, title: string, priority: 'NORMAL' | 'HIGH' = 'HIGH', hours = 2) {
  const sql = db();
  if (!sql) return;
  await sql`insert into crm_tasks (lead_id, assigned_to_id, title, due_at, priority)
    values (${lead.id}::uuid, ${lead.assigned_to_id}, ${`${title} · ${lead.name}`.slice(0, 200)}, ${new Date(Date.now() + hours * 3_600_000)}, ${priority})`;
}

/** STOP ALL: no message of any kind, here and on Wasi. */
async function stopAll(lead: LeadRow, why: string) {
  const sql = db();
  if (!sql) return;
  await sql`update crm_leads set message_opt_in = false where id = ${lead.id}::uuid`;
  const stopped = await stopRunsForLead(lead.id, { reason: `Customer sent ${why}` });
  await addActivity(lead.id, { type: 'SYSTEM', title: `Customer sent ${why}: no more WhatsApp messages`, body: stopped ? `${stopped} flow run(s) stopped` : null });
  await wasiConsent(lead.phone, 'opted_out', 'whatsapp_reply', `DifAi: customer sent ${why}`);
}

/** STOP / STOP ALL / START and the consent buttons. True when the message was one of them. */
async function applyOptChoice(lead: LeadRow, intent: ReplyIntent): Promise<boolean> {
  const sql = db();
  if (!sql) return false;
  switch (intent) {
    case 'stop_marketing': {
      await stopMarketing(lead, 'customer sent STOP', { log: true });
      await stopMarketingRuns(lead.id, 'Customer sent STOP');
      if (lead.message_opt_in) await reply(lead, REPLIES.stopMarketing);
      return true;
    }
    case 'stop_all':
      await reply(lead, REPLIES.stopAll, true);
      await stopAll(lead, 'STOP ALL');
      return true;
    case 'start': {
      await sql`update crm_leads set message_opt_in = true, marketing_opt_out_at = null where id = ${lead.id}::uuid`;
      const fresh = (await findLead(lead.id))!;
      await grantWhatsappConsent(fresh, 'whatsapp_start', { log: true, wasi: { method: 'whatsapp_reply', note: 'DifAi: customer sent START' } });
      await addActivity(lead.id, { type: 'SYSTEM', title: 'Customer sent START: WhatsApp messages back on' });
      await reply(fresh, REPLIES.start);
      return true;
    }
    case 'consent_yes':
      if (!lead.message_opt_in) return true;
      await grantWhatsappConsent(lead, 'whatsapp_reply', { log: true, wasi: { method: 'whatsapp_reply', note: 'DifAi: tapped Yes, send tips' } });
      return true;
    case 'consent_no':
      await sql`update crm_leads set whatsapp_consent_at = null where id = ${lead.id}::uuid`;
      await stopMarketing(lead, 'said no to tips', { log: true });
      return true;
    default:
      return false;
  }
}

const ACK_PREFIX = 'Someone from the DifAi team will reply here by';

/** "Thank you, Ravi. Someone ... will reply here by today 4:30 pm." At most once per lead every 12 hours. */
async function acknowledge(lead: LeadRow) {
  const sql = db();
  if (!sql || !lead.message_opt_in) return;
  const [recent] = await sql<{ n: number }[]>`
    select count(*)::int as n from crm_messages
    where lead_id = ${lead.id}::uuid and direction = 'OUT' and body like ${`%${ACK_PREFIX}%`} and created_at > now() - interval '12 hours'`;
  if ((recent?.n ?? 0) > 0) return;
  const vars = await leadVars(lead);
  await reply(lead, `Thank you, ${vars.name}. ${ACK_PREFIX} ${replyBy(new Date())}.`);
}

/**
 * What the router does with a reply nobody's flow asked for. Returns true when
 * it created a task for a person (so a pausing run does not make a second one).
 */
async function routeIntent(lead: LeadRow, intent: ReplyIntent, text: string, opts: { flowMakesTask?: boolean } = {}): Promise<boolean> {
  const quote = text.slice(0, 120);
  // The waiting flow step's 'any reply' output makes the task: only the answers and the acknowledgement here.
  const task = opts.flowMakesTask ? async () => undefined : makeTask;
  switch (intent) {
    case 'wrong_number':
      await reply(lead, REPLIES.wrongNumber, true);
      await stopAll(lead, 'wrong number');
      await makeTask(lead, lead.user_id ? 'Fix phone on account (wrong number)' : 'Wrong number: check this lead', 'NORMAL', 24);
      return true;
    case 'who_is_this':
      await reply(lead, REPLIES.whoIsThis);
      return false;
    case 'price':
      await reply(lead, priceReply());
      await task(lead, `Asked the price on WhatsApp: "${quote}"`);
      return true;
    case 'data_safety':
      await task(lead, `Data question on WhatsApp (owner-approved facts only): "${quote}"`);
      await acknowledge(lead);
      return true;
    case 'call_me':
      await task(lead, `Asked for a call on WhatsApp: "${quote}"`);
      await acknowledge(lead);
      return true;
    case 'voice_or_media':
      await task(lead, 'Sent a voice note or file on WhatsApp: listen and reply');
      await acknowledge(lead);
      return true;
    case 'other':
      await task(lead, `Reply on WhatsApp: "${quote}"`);
      await acknowledge(lead);
      return true;
    default:
      return false; // emoji_ack: nothing to do
  }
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
