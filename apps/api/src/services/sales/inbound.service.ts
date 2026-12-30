/**
 * Wasi webhook events (sales-pipeline.md): customer messages and delivery status.
 * POST /api/webhooks/wasi, signed with WASI_WEBHOOK_SECRET (x-wasi-signature-256).
 * Wasi delivers at least once and out of order: a message is deduped on its wamid.
 *
 * Nurture v2 (whatsapp-nurture-v2.md):
 *  - the WhatsApp number is shared with another product (Wasi CRM), so a number
 *    DifAi does not know that does not mention DifAi is stored unrouted (phone,
 *    time, reason and media type only, never the text) and left alone: no lead,
 *    no reply, no STOP handling. "Known" = an account, a demo booking, or a lead
 *    that is not a bare WhatsApp lead (a WHATSAPP-source lead with no account and
 *    no demo counts only if one of its messages ever named DifAi);
 *  - always on for a known lead: STOP (promotions) / STOP ALL (DifAi only, never
 *    Wasi opted_out: the number is shared) / START (only after a stop), the
 *    consent buttons and the "Tell me first" student button;
 *  - the rest of the reply router (lib/sales/reply-intents.ts) follows the sales
 *    setting replyRouter: 'off' (default) = replies are handled as before v2;
 *    'tasks' = tasks for a person; 'replies' = tasks plus the automatic answers
 *    (price, who is this, the acknowledgement, wrong number).
 */
import { createHmac, timingSafeEqual } from 'node:crypto';
import { db } from '../../db/client';
import { env } from '../../env';
import { logger } from '../../logger';
import { PLANS, MUNSHI } from '../../lib/plans';
import type { SalesReplyRouter } from '@lexdraft/types';
import { MEDIA_PLACEHOLDER, classify, type ReplyIntent } from '../../lib/sales/reply-intents';
import { replyBy } from '../../lib/sales/working-hours';
import { addActivity, findLead, type LeadRow } from './leads.repo';
import { fireTrigger } from './engine';
import { keywordFlowFor, pauseRunsOnReply, replyOutcome, stopMarketingRuns, stopRunsForLead, waitingReply } from './flows.engine';
import { grantWhatsappConsent, leadVars, readSettings, resumeAfterStop, sendToLead, stopMarketing, withLeadLock } from './messaging';
import { formatTime } from '../../lib/sales/rules';
import { alertSales, publishSales, salesManagerIds } from '../sales-team/alerts';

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

/**
 * A number DifAi knows: an account, a demo booking, or a lead. A WHATSAPP-source
 * lead with no account and no demo booking (the webhook made one for every number
 * that wrote since 2026-12-28, Wasi CRM customers included) counts only if one of
 * its inbound messages ever named DifAi.
 */
async function knownNumber(phone: string): Promise<boolean> {
  const sql = db();
  if (!sql) return false;
  const [r] = await sql<{ known: boolean }[]>`
    select exists (select 1 from users where phone = ${phone})
        or exists (select 1 from demo_requests where phone = ${phone})
        or exists (
          select 1 from crm_leads l where l.phone = ${phone}
            and (l.source <> 'WHATSAPP' or l.user_id is not null or l.demo_request_id is not null
                 or exists (select 1 from crm_messages m where m.phone = l.phone and m.direction = 'IN' and m.body ~* ${'\\ydifai\\y'}))
        ) as known`;
  return !!r?.known;
}

/** Why an inbound message was not routed (crm_messages.unrouted_reason). */
export const UNROUTED_SHARED_INBOX = 'unknown_number_shared_inbox';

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
  // Shared number: someone writing to the other product is not a DifAi lead.
  const routed = MENTIONS_DIFAI.test(text) || (await knownNumber(phone));
  if (!routed) {
    // Kept only as a trace (phone, time, reason, media type): never the text or the media of someone else's customer.
    // The wamid stays, so a redelivery is still recognised.
    await sql`
      insert into crm_messages (phone, direction, body, status, wamid, media_type, unrouted_reason)
      values (${phone}, 'IN', '', 'RECEIVED', ${wamid}, ${media?.type ?? null}, ${UNROUTED_SHARED_INBOX})
      on conflict (wamid) do nothing`;
    return;
  }

  // Store first; a redelivered message stops here.
  const [msg] = await sql<{ id: string }[]>`
    insert into crm_messages (phone, direction, body, status, wamid, media_type, media_ref)
    values (${phone}, 'IN', ${text || MEDIA_PLACEHOLDER}, 'RECEIVED', ${wamid}, ${media?.type ?? null}, ${media?.ref ?? null})
    on conflict (wamid) do nothing returning id`;
  if (!msg) return;

  const name = d.contact?.name?.trim() || phone;
  // Only last_inbound_at: last_contact_at means a person at DifAi called or
  // messaged them (admin "not contacted" counts read it; migration 0162). The
  // no-response automation reads the later of the two, so it still never
  // nudges someone who just wrote in.
  const [lead] = await sql<(LeadRow & { inserted: boolean })[]>`
    insert into crm_leads (name, phone, source, last_inbound_at)
    values (${name.slice(0, 120)}, ${phone}, 'WHATSAPP', ${at})
    on conflict (phone) do update set
      last_inbound_at = greatest(coalesce(crm_leads.last_inbound_at, '-infinity'), excluded.last_inbound_at)
    returning *, (xmax = 0) as inserted`;
  if (!lead) return;
  await sql`update crm_messages set lead_id = ${lead.id}::uuid where id = ${msg.id}::uuid`;
  // The person on this lead sees it at once (sales-team.md). Not awaited: the webhook answers Wasi quickly.
  void tellSalesAboutReply(lead, msg.id, text || MEDIA_PLACEHOLDER, at)
    .catch((err) => logger.warn({ err, leadId: lead.id }, 'sales: reply alert failed'));

  let intent = classify(text, { media: !!media });
  // START only undoes an earlier stop; otherwise it is an ordinary message (a common bot keyword on a shared number).
  if (intent === 'start' && lead.message_opt_in && !lead.marketing_opt_out_at) intent = 'other';
  if (await applyOptChoice(lead, intent)) return;

  if (lead.inserted) {
    // A new number: LEAD_CREATED flows answer this first message (they wrote
    // first, so quiet hours don't apply), and it is not also a reply to them.
    await addActivity(lead.id, { type: 'SYSTEM', title: 'First WhatsApp message' });
    await fireTrigger('LEAD_CREATED', { leadId: lead.id, refKey: `created:${lead.id}`, replying: true });
    await fireTrigger('MESSAGE_RECEIVED', { leadId: lead.id, refKey: `in:${wamid}`, text, skipFlows: true });
    return;
  }

  const mode = (await readSettings()).replyRouter ?? 'off';
  const ack = intent === 'emoji_ack';
  // A run waiting for this reply takes it first (unless it is a STOP / START, handled above).
  let consumed = false;
  const waiting = mode === 'off' ? null : await waitingReply(lead.id, text);
  if (mode === 'off') {
    // As before v2: a waiting run takes the reply (its options, or its 'any' output); no router answers or tasks.
    const out = await replyOutcome(lead.id, text, { ack });
    consumed = out !== 'none';
    // Pausing flows (v2, pauseOnReplyHours) still hold for a person; they are off until the owner switches them on.
    if (out !== 'paused') await pauseRunsOnReply(lead.id, text, { taskCreated: out === 'stopped', ack });
  } else if (waiting && waiting.option >= 0) {
    consumed = (await replyOutcome(lead.id, text)) !== 'none';
  } else {
    // A keyword flow answers its keyword itself; a waiting step with an 'any reply' output makes its own task.
    const flowAnswers = await keywordFlowFor(text);
    const taskCreated = flowAnswers ? true : await routeIntent(lead, intent, text, { flowMakesTask: !!waiting?.hasAny, mode });
    const out = await replyOutcome(lead.id, text, { taskCreated, ack });
    consumed = out !== 'none';
    // Runs in a wait: a person answers before the next message (pausing flows only).
    if (out !== 'paused') await pauseRunsOnReply(lead.id, text, { taskCreated: taskCreated || out === 'stopped', ack });
  }
  await fireTrigger('MESSAGE_RECEIVED', { leadId: lead.id, refKey: `in:${wamid}`, text, skipFlows: consumed });
}

// ---- the sales team ---------------------------------------------------------

/** One "replied" pop-up per person per lead per 30 minutes while unread; the live thread updates every time. */
const REPLY_ALERT_GAP_MIN = 30;
const WINDOW_MS = 24 * 3_600_000;

/** "23 h 10 min" */
function timeLeft(ms: number): string {
  const min = Math.max(0, Math.floor(ms / 60_000));
  const h = Math.floor(min / 60);
  return h ? `${h} h ${min % 60} min` : `${min} min`;
}

/** The free-reply window as the rep reads it: "Free reply until 3:45 pm (23 h 59 min left)". */
export function replyWindowText(at: Date, now = new Date()): string {
  const until = new Date(at.getTime() + WINDOW_MS);
  return until <= now ? 'The 24-hour free reply window has closed.' : `Free reply until ${formatTime(until)} (${timeLeft(until.getTime() - now.getTime())} left)`;
}

/**
 * A lead wrote on WhatsApp: the assignee (else the sales managers, else the
 * owner) gets the live thread event and a 'lead_replied' pop-up with the time
 * left in the 24-hour window. A brand-new number is not a reply: new-lead
 * handling (round-robin, Unassigned) covers it.
 */
export async function tellSalesAboutReply(lead: LeadRow & { inserted?: boolean }, messageId: string, text: string, at: Date): Promise<void> {
  const sql = db();
  if (!sql) return;
  const to = lead.assigned_to_id ? [lead.assigned_to_id] : await salesManagerIds();
  if (!to.length) return;
  await publishSales(to, { type: 'message.created', leadId: lead.id, messageId });
  if (lead.inserted) return;
  const fresh = await sql<{ id: string }[]>`
    select u.id from unnest(${to}::uuid[]) as u(id)
     where not exists (
       select 1 from crm_notifications n
        where n.user_id = u.id and n.lead_id = ${lead.id}::uuid and n.kind = 'lead_replied' and not n.read
          and n.created_at > now() - make_interval(mins => ${REPLY_ALERT_GAP_MIN}))`;
  if (!fresh.length) return;
  const quote = text.length > 140 ? `${text.slice(0, 139)}…` : text;
  await alertSales(fresh.map((r) => r.id), {
    kind: 'lead_replied',
    title: `${lead.name} replied on WhatsApp`,
    body: `"${quote}"\n${replyWindowText(at)}`,
    leadId: lead.id,
  });
}

// ---- reply router -----------------------------------------------------------

export const REPLIES = {
  stopMarketing: 'Done. DifAi will not send you tips or updates. You will still get messages about a demo you book or a payment you make; reply STOP ALL to stop those too.',
  stopAll: 'Done. DifAi will not message this number again. Reply START if you change your mind.',
  start: 'Welcome back. DifAi tips are on again for this number. Reply STOP at any time.',
  /** START from someone who never said yes to tips: only their own demo, payment and account messages come back. */
  startNoTips: 'Done. DifAi can message this number again about your demo, payment or account. Reply STOP ALL at any time.',
  studentWaitlist: 'Noted. We will message you once when a student plan opens.',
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

/**
 * STOP ALL (or a wrong number): DifAi sends this number nothing more. Recorded
 * in DifAi only: the WhatsApp number is shared with another product, and Wasi's
 * opted_out is final and would block that product too.
 */
async function stopAll(lead: LeadRow, why: string) {
  const sql = db();
  if (!sql) return;
  await sql`update crm_leads set message_opt_in = false where id = ${lead.id}::uuid`;
  const stopped = await stopRunsForLead(lead.id, { reason: `Customer sent ${why}` });
  await addActivity(lead.id, { type: 'SYSTEM', title: `Customer sent ${why}: no more WhatsApp messages from DifAi`, body: stopped ? `${stopped} flow run(s) stopped` : null });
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
      // Only after an earlier stop (handleWasiEvent): undoes it, never creates consent.
      const { marketing } = await resumeAfterStop(lead);
      await addActivity(lead.id, { type: 'SYSTEM', title: `Customer sent START: WhatsApp messages back on${marketing ? '' : ' (no tips: no consent recorded)'}` });
      await reply((await findLead(lead.id))!, marketing ? REPLIES.start : REPLIES.startNoTips);
      return true;
    }
    case 'student_waitlist': {
      // "Tell me first" on student_day0_v2: one message when a student plan opens.
      await sql`update crm_leads set student_waitlist_at = coalesce(student_waitlist_at, now()) where id = ${lead.id}::uuid`;
      await addActivity(lead.id, { type: 'SYSTEM', title: 'Student plan: asked to be told when it opens' });
      if (lead.message_opt_in) await reply(lead, REPLIES.studentWaitlist);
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

const ACK_CLAIM = 'WhatsApp acknowledgement sent';

/**
 * "Thank you, Ravi. Someone ... will reply here by today 4:30 pm." At most once
 * per lead every 12 hours: claimed first (an activity row, under a per-lead
 * advisory lock), so two messages handled at once send one acknowledgement.
 */
async function acknowledge(lead: LeadRow) {
  if (!db() || !lead.message_opt_in) return;
  const claimed = await withLeadLock(lead.id, 'ack', (tx) => tx<{ id: string }[]>`
    insert into crm_activities (lead_id, type, title)
    select ${lead.id}::uuid, 'SYSTEM', ${ACK_CLAIM}
    where not exists (
      select 1 from crm_activities where lead_id = ${lead.id}::uuid and type = 'SYSTEM' and title = ${ACK_CLAIM} and created_at > now() - interval '12 hours')
      and not exists (
      select 1 from crm_messages where lead_id = ${lead.id}::uuid and direction = 'OUT' and body like ${`%${ACK_PREFIX}%`} and created_at > now() - interval '12 hours')
    returning id`);
  if (!claimed.length) return;
  const vars = await leadVars(lead);
  await reply(lead, `Thank you, ${vars.name}. ${ACK_PREFIX} ${replyBy(new Date())}.`);
}

/**
 * What the router does with a reply nobody's flow asked for (replyRouter
 * 'tasks' or 'replies'). Returns true when it created a task for a person (so
 * a pausing run does not make a second one). 'tasks' sends nothing to the customer.
 */
async function routeIntent(lead: LeadRow, intent: ReplyIntent, text: string, opts: { flowMakesTask?: boolean; mode: Exclude<SalesReplyRouter, 'off'> }): Promise<boolean> {
  const quote = text.slice(0, 120);
  const answers = opts.mode === 'replies';
  // The waiting flow step's 'any reply' output makes the task: only the answers and the acknowledgement here.
  const task = opts.flowMakesTask ? async () => undefined : makeTask;
  const answer = answers ? reply : async () => undefined;
  const ackIfOn = answers ? acknowledge : async () => undefined;
  switch (intent) {
    case 'wrong_number':
      // 'tasks': a person checks first. 'replies': sorry, and DifAi stops messaging the number (DifAi only, never Wasi).
      if (answers) {
        await reply(lead, REPLIES.wrongNumber, true);
        await stopAll(lead, 'wrong number');
      }
      await makeTask(lead, lead.user_id ? 'Fix phone on account (wrong number)' : 'Wrong number: check this lead', 'NORMAL', 24);
      return true;
    case 'who_is_this':
      if (!answers) {
        await task(lead, `Asked who we are on WhatsApp: "${quote}"`);
        return true;
      }
      await reply(lead, REPLIES.whoIsThis);
      return false;
    case 'price':
      await answer(lead, priceReply());
      await task(lead, `Asked the price on WhatsApp: "${quote}"`);
      return true;
    case 'data_safety':
      await task(lead, `Data question on WhatsApp (owner-approved facts only): "${quote}"`);
      await ackIfOn(lead);
      return true;
    case 'call_me':
      await task(lead, `Asked for a call on WhatsApp: "${quote}"`);
      await ackIfOn(lead);
      return true;
    case 'voice_or_media':
      await task(lead, 'Sent a voice note or file on WhatsApp: listen and reply');
      await ackIfOn(lead);
      return true;
    case 'other':
      await task(lead, `Reply on WhatsApp: "${quote}"`);
      await ackIfOn(lead);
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
