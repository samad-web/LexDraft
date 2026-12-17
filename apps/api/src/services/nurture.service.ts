/**
 * WhatsApp nurture: a 7-day message flow for each new sign-up, run from
 * /admin/nurture (build-docs/features/whatsapp-nurture.md).
 *
 * Each step goes out one of two ways:
 *   auto   - Wasi template (same sender as the invoice / renewal messages),
 *            only when the step has an approved template name, auto-send is
 *            on, it is 10:00-19:00 IST and (by default) the lead opted in.
 *   manual - the admin taps "Open WhatsApp": a wa.me chat from their own
 *            WhatsApp with the text filled in. Works for any lead, any time.
 *
 * A step is claimed (nurture_sends row) before it is sent, so it goes out at
 * most once per round whichever way it is sent.
 */
import type {
  NurtureCandidate, NurtureLead, NurtureLeadDetail, NurtureManualReason, NurtureMessage, NurtureOverview,
  NurtureQueueItem, NurtureSegment, NurtureSendRecord, NurtureSettings, NurtureStatus, NurtureTrack,
} from '@lexdraft/types';
import { db } from '../db/client';
import { env } from '../env';
import { logger } from '../logger';
import { BadRequestError, ConflictError, NotFoundError } from '../lib/errors';
import {
  NURTURE_CONSENT_TYPE, NURTURE_CONSENT_VERSION, dueDay, firstName, inSendHours, istDayStart, pickMessage,
  plannedDays, profileOf, renderBody, roundFinished, segmentOf, trackOf, unknownPlaceholders, waLink, type MessageRow,
} from '../lib/nurture';
import { auditService } from './audit.service';
import { normalizePhone } from './phone-otp.service';
import { whatsappService } from './whatsapp.service';

type Actor = { id: string; email: string };

const SETTINGS_KEY = 'nurture';
const DEFAULT_SETTINGS: NurtureSettings = {
  autoEnroll: true, autoSend: true, autoSendNeedsOptIn: true,
  approvedForClients: false, approvedAt: null, approvedBy: null, testPhone: null, lastTestAt: null,
};
const NOT_APPROVED = 'Not live for clients yet: send yourself a test, then approve the messages in WhatsApp nurture → Settings.';
const TEMPLATE_RE = /^[a-z0-9_]{1,100}$/;
const reason = (err: unknown) => (err instanceof Error ? err.message : String(err)).slice(0, 300);
const base = () => env.webPublicBaseUrl.replace(/\/$/, '');
/** Unpaid: back to the plan / payment step. Paid: the app. */
const linkFor = (paid: boolean) => (paid ? `${base()}/app` : `${base()}/onboarding`);

function sqlOrThrow() {
  const sql = db();
  if (!sql) throw new Error('Database not configured');
  return sql;
}

// ---- settings --------------------------------------------------------------

async function readSettings(): Promise<NurtureSettings> {
  const sql = db();
  if (!sql) return DEFAULT_SETTINGS;
  const [r] = await sql<{ value: Partial<NurtureSettings> }[]>`select value from platform_settings where key = ${SETTINGS_KEY}`;
  return { ...DEFAULT_SETTINGS, ...(r?.value ?? {}) };
}

async function writeSettings(next: NurtureSettings, actor: Actor): Promise<void> {
  const sql = sqlOrThrow();
  await sql`
    insert into platform_settings (key, value, updated_at, updated_by)
    values (${SETTINGS_KEY}, ${sql.json(next as never)}, now(), ${actor.id}::uuid)
    on conflict (key) do update set value = excluded.value, updated_at = now(), updated_by = excluded.updated_by`;
}

/** Owner gate (whatsapp-nurture.md): clients get nothing until the messages are approved. */
async function assertApproved(): Promise<void> {
  if (!(await readSettings()).approvedForClients) throw new ConflictError(NOT_APPROVED);
}

// ---- loading leads ---------------------------------------------------------

interface LeadRow {
  enrollment_id: string; user_id: string; firm_id: string; round: number; started_at: Date; status: NurtureStatus;
  converted_at: Date | null; paid_at_start: boolean; note: string | null;
  name: string; email: string; phone: string | null; phone_verified: boolean; account_type: string | null; signed_up_at: Date;
  firm_name: string | null; selected_plan: string | null; paid: boolean; opted_in: boolean | null;
  done_days: number[]; last_failed_day: number | null; last_error: string | null;
}

const leadSelect = (sql: NonNullable<ReturnType<typeof db>>) => sql`
  select e.id as enrollment_id, e.user_id, e.firm_id, e.round, e.started_at, e.status, e.converted_at, e.paid_at_start, e.note,
    u.name, u.email, u.phone, (u.phone_verified_at is not null) as phone_verified, u.account_type, u.created_at as signed_up_at,
    f.name as firm_name, f.selected_plan, (f.plan_status = 'active') as paid,
    (select c.granted from consent_log c where c.user_id = u.id and c.consent_type = ${NURTURE_CONSENT_TYPE}
      order by c.created_at desc limit 1) as opted_in,
    coalesce((select array_agg(s.day::int) from nurture_sends s where s.enrollment_id = e.id and s.round = e.round
      and s.status in ('sending', 'sent', 'skipped')), '{}') as done_days,
    (select s.day::int from nurture_sends s where s.enrollment_id = e.id and s.round = e.round and s.status = 'failed'
      order by s.created_at desc limit 1) as last_failed_day,
    (select s.error from nurture_sends s where s.enrollment_id = e.id and s.round = e.round and s.status = 'failed'
      order by s.created_at desc limit 1) as last_error
  from nurture_enrollments e
  join users u on u.id = e.user_id
  join firms f on f.id = e.firm_id`;

async function loadMessages(): Promise<MessageRow[]> {
  const sql = sqlOrThrow();
  return sql<MessageRow[]>`select id, track, segment, day::int as day, body, wasi_template, active from nurture_messages order by track, day, segment`;
}

function toLead(r: LeadRow, messages: MessageRow[], now: Date): NurtureLead {
  const profile = profileOf(r.account_type, r.selected_plan);
  const segment = segmentOf(profile);
  const track = trackOf(profile, r.paid);
  const planned = plannedDays(messages, track, segment);
  const done = [...new Set(r.done_days)].sort((a, b) => a - b);
  return {
    enrollmentId: r.enrollment_id, userId: r.user_id, firmId: r.firm_id,
    name: r.name, email: r.email, phone: r.phone, firm: r.firm_name ?? '',
    segment, profile, track, paid: r.paid, optedIn: r.opted_in, status: r.status, round: r.round,
    startedAt: r.started_at.toISOString(), signedUpAt: r.signed_up_at.toISOString(),
    convertedAt: r.converted_at?.toISOString() ?? null,
    doneDays: done, plannedDays: planned,
    dueDay: r.status === 'active' ? dueDay(r.started_at, now, planned, done) : null,
    note: r.note,
  };
}

function render(lead: Pick<NurtureLead, 'name' | 'firm' | 'paid'>, body: string): string {
  return renderBody(body, { name: firstName(lead.name), firm: lead.firm || 'your practice', link: linkFor(lead.paid) });
}

/** Why this due step would not go out on its own right now (null = it will, on the next run). */
function manualReason(settings: NurtureSettings, msg: MessageRow, r: Pick<LeadRow, 'opted_in' | 'phone_verified' | 'last_failed_day'>, day: number): NurtureManualReason {
  if (r.last_failed_day === day) return 'auto_failed';
  if (!settings.autoSend) return 'auto_off';
  if (!msg.wasi_template?.trim()) return 'no_template';
  if (settings.autoSendNeedsOptIn && r.opted_in !== true) return 'no_opt_in';
  if (!r.phone_verified) return 'no_opt_in';
  return 'auto_pending';
}

async function getLeadRow(enrollmentId: string): Promise<LeadRow> {
  const sql = sqlOrThrow();
  const [r] = await sql<LeadRow[]>`${leadSelect(sql)} where e.id = ${enrollmentId}::uuid`;
  if (!r) throw new NotFoundError('Lead not found');
  return r;
}

// ---- sending ---------------------------------------------------------------

/** Claim the day, send through Wasi, record the result. Returns false if the day was already taken. */
async function sendAuto(r: LeadRow, msg: MessageRow, day: number, body: string, actor: Actor | null): Promise<boolean> {
  const sql = sqlOrThrow();
  const [claim] = await sql<{ id: string }[]>`
    insert into nurture_sends (enrollment_id, round, day, message_id, channel, status, body, sent_by)
    values (${r.enrollment_id}::uuid, ${r.round}, ${day}, ${msg.id}::uuid, 'auto', 'sending', ${body}, ${actor?.id ?? null})
    on conflict do nothing returning id`;
  if (!claim) return false;
  const lead = { name: r.name, firm: r.firm_name ?? '', paid: r.paid };
  try {
    await whatsappService.sendTemplate(r.phone!, msg.wasi_template!.trim(), {
      name: firstName(lead.name), firm: lead.firm || 'your practice', link: linkFor(lead.paid),
    });
  } catch (err) {
    await sql`update nurture_sends set status = 'failed', error = ${reason(err)} where id = ${claim.id}::uuid`;
    throw err;
  }
  await sql`update nurture_sends set status = 'sent' where id = ${claim.id}::uuid`;
  return true;
}

export const nurtureService = {
  settings: readSettings,

  async updateSettings(patch: Partial<Pick<NurtureSettings, 'autoEnroll' | 'autoSend' | 'autoSendNeedsOptIn' | 'approvedForClients'>>, actor: Actor): Promise<NurtureSettings> {
    const current = await readSettings();
    const next: NurtureSettings = { ...current, ...patch };
    if (patch.approvedForClients === true && !current.approvedForClients) {
      if (!current.lastTestAt) throw new BadRequestError('Send yourself a test message first (Messages tab → Send test), then approve.');
      next.approvedAt = new Date().toISOString();
      next.approvedBy = actor.email;
    }
    if (patch.approvedForClients === false) { next.approvedAt = null; next.approvedBy = null; }
    await writeSettings(next, actor);
    await auditService.write({
      actorUserId: actor.id, actorEmail: actor.email, targetType: 'platform', payload: patch,
      action: patch.approvedForClients !== undefined ? 'nurture.approve' : 'nurture.settings.update',
    });
    return next;
  },

  /**
   * Test one message on the owner's own number before any client gets it.
   * manual: returns the wa.me link. auto: sends the step's Wasi template now.
   * The number is kept as the default for the next test.
   */
  async sendTest(messageId: string, rawPhone: string, channel: 'manual' | 'auto', actor: Actor): Promise<{ body: string; waLink: string | null }> {
    const sql = sqlOrThrow();
    const phone = normalizePhone(rawPhone);
    const [msg] = await sql<MessageRow[]>`select id, track, segment, day::int as day, body, wasi_template, active from nurture_messages where id = ${messageId}::uuid`;
    if (!msg) throw new NotFoundError('Message not found');
    const sample = { name: 'Test', firm: 'Your Chambers', paid: msg.track === 'paid' };
    const body = render(sample, msg.body);
    if (channel === 'auto') {
      if (!msg.wasi_template?.trim()) throw new BadRequestError('This step has no approved Wasi template yet. Use "Send test" (your own WhatsApp) instead.');
      try {
        await whatsappService.sendTemplate(phone, msg.wasi_template.trim(), { name: sample.name, firm: sample.firm, link: linkFor(sample.paid) });
      } catch (err) {
        throw new BadRequestError(`WhatsApp test failed: ${reason(err)}`);
      }
    }
    const current = await readSettings();
    await writeSettings({ ...current, testPhone: phone, lastTestAt: new Date().toISOString() }, actor);
    await auditService.write({ actorUserId: actor.id, actorEmail: actor.email, action: 'nurture.test', targetType: 'platform', targetId: messageId, payload: { channel, day: msg.day, track: msg.track } });
    return { body, waLink: channel === 'manual' ? waLink(phone, body) : null };
  },

  // ---- leads ---------------------------------------------------------------

  async overview(now = new Date()): Promise<NurtureOverview> {
    const sql = db();
    const settings = await readSettings();
    if (!sql) return { settings, stats: { active: 0, dueManual: 0, sentToday: 0, sentWeek: 0, convertedMonth: 0, optedOut: 0 }, queue: [] };
    const messages = await loadMessages();
    const rows = await sql<LeadRow[]>`${leadSelect(sql)} where e.status = 'active' order by e.started_at`;
    const queue: NurtureQueueItem[] = [];
    for (const r of rows) {
      const lead = toLead(r, messages, now);
      if (lead.dueDay == null) continue;
      const msg = pickMessage(messages, lead.track, lead.segment, lead.dueDay);
      if (!msg) continue;
      queue.push({
        lead, day: lead.dueDay, messageId: msg.id, body: render(lead, msg.body),
        reason: manualReason(settings, msg, r, lead.dueDay), lastError: r.last_failed_day === lead.dueDay ? r.last_error : null,
      });
    }
    const today = istDayStart(now);
    const [s] = await sql<{ sent_today: number; sent_week: number; converted: number; opted_out: number }[]>`
      select
        (select count(*) from nurture_sends where status = 'sent' and created_at >= ${today})::int as sent_today,
        (select count(*) from nurture_sends where status = 'sent' and created_at >= ${new Date(now.getTime() - 7 * 86_400_000)})::int as sent_week,
        (select count(*) from nurture_enrollments where converted_at >= ${new Date(now.getTime() - 30 * 86_400_000)})::int as converted,
        (select count(*) from nurture_enrollments where status = 'opted_out')::int as opted_out`;
    return {
      settings,
      stats: {
        active: rows.length, dueManual: queue.filter((q) => q.reason !== 'auto_pending').length,
        sentToday: s!.sent_today, sentWeek: s!.sent_week, convertedMonth: s!.converted, optedOut: s!.opted_out,
      },
      queue,
    };
  },

  async listLeads(filter: 'active' | 'paused' | 'ended' | 'all' = 'all', now = new Date()): Promise<NurtureLead[]> {
    const sql = db();
    if (!sql) return [];
    const messages = await loadMessages();
    const statuses: NurtureStatus[] = filter === 'active' ? ['active'] : filter === 'paused' ? ['paused']
      : filter === 'ended' ? ['stopped', 'opted_out', 'completed'] : ['active', 'paused', 'stopped', 'opted_out', 'completed'];
    const rows = await sql<LeadRow[]>`${leadSelect(sql)} where e.status = any(${statuses}::text[]) order by e.started_at desc limit 500`;
    return rows.map((r) => toLead(r, messages, now));
  },

  async leadDetail(enrollmentId: string, now = new Date()): Promise<NurtureLeadDetail> {
    const sql = sqlOrThrow();
    const r = await getLeadRow(enrollmentId);
    const messages = await loadMessages();
    const lead = toLead(r, messages, now);
    const sends = await sql<{ id: string; round: number; day: number; channel: 'auto' | 'manual'; status: NurtureSendRecord['status']; error: string | null; body: string | null; email: string | null; created_at: Date }[]>`
      select s.id, s.round::int as round, s.day::int as day, s.channel, s.status, s.error, s.body, u.email, s.created_at
      from nurture_sends s left join users u on u.id = s.sent_by
      where s.enrollment_id = ${enrollmentId}::uuid order by s.created_at desc limit 200`;
    return {
      lead,
      sends: sends.map((s) => ({ id: s.id, round: s.round, day: s.day, channel: s.channel, status: s.status, error: s.error, body: s.body, sentByEmail: s.email, createdAt: s.created_at.toISOString() })),
      steps: lead.plannedDays.map((day) => {
        const msg = pickMessage(messages, lead.track, lead.segment, day)!;
        return { day, messageId: msg.id, body: render(lead, msg.body), hasTemplate: !!msg.wasi_template?.trim() };
      }),
    };
  },

  /** Recent sign-ups (account owners with a verified WhatsApp number) not in the flow now. */
  async candidates(days = 60): Promise<NurtureCandidate[]> {
    const sql = db();
    if (!sql) return [];
    const rows = await sql<{ id: string; name: string; email: string; phone: string | null; firm_name: string | null; account_type: string | null; selected_plan: string | null; paid: boolean; created_at: Date; past: NurtureStatus | null }[]>`
      select u.id, u.name, u.email, u.phone, f.name as firm_name, u.account_type, f.selected_plan, (f.plan_status = 'active') as paid,
        u.created_at, e.status as past
      from users u
      join firms f on f.id = u.firm_id
      left join nurture_enrollments e on e.user_id = u.id
      where u.created_at >= now() - make_interval(days => ${days})
        and ${eligibleOwner(sql)}
        and (e.id is null or e.status in ('stopped', 'opted_out', 'completed'))
      order by u.created_at desc limit 500`;
    return rows.map((r) => ({
      userId: r.id, name: r.name, email: r.email, phone: r.phone, firm: r.firm_name ?? '',
      profile: profileOf(r.account_type, r.selected_plan), paid: r.paid, signedUpAt: r.created_at.toISOString(), pastStatus: r.past,
    }));
  },

  /** Put one person in the flow from day 0 now (a past round is kept as history). */
  async enroll(userId: string, actor: Actor): Promise<NurtureLead> {
    const sql = sqlOrThrow();
    await assertApproved();
    const [u] = await sql<{ id: string; firm_id: string; paid: boolean }[]>`
      select u.id, u.firm_id, (f.plan_status = 'active') as paid from users u join firms f on f.id = u.firm_id
      where u.id = ${userId}::uuid and ${eligibleOwner(sql)}`;
    if (!u) throw new BadRequestError('Only an account owner with a verified WhatsApp number can be added.');
    const [row] = await sql<{ id: string }[]>`
      insert into nurture_enrollments (user_id, firm_id, started_by, paid_at_start)
      values (${u.id}::uuid, ${u.firm_id}::uuid, ${actor.id}::uuid, ${u.paid})
      on conflict (user_id) do update set
        round = nurture_enrollments.round + 1, started_at = now(), status = 'active', status_changed_at = now(),
        started_by = excluded.started_by, paid_at_start = excluded.paid_at_start, converted_at = null
      where nurture_enrollments.status in ('stopped', 'opted_out', 'completed')
      returning id`;
    if (!row) throw new ConflictError('This person is already in the nurture flow.');
    await auditService.write({ actorUserId: actor.id, actorEmail: actor.email, action: 'nurture.enroll', targetType: 'user', targetId: userId });
    return toLead(await getLeadRow(row.id), await loadMessages(), new Date());
  },

  async changeStatus(enrollmentId: string, action: 'pause' | 'resume' | 'stop' | 'restart' | 'opt_out' | 'opt_in', actor: Actor, note?: string): Promise<NurtureLead> {
    const sql = sqlOrThrow();
    const r = await getLeadRow(enrollmentId);
    if (action === 'opt_in' || action === 'opt_out') {
      // Consent record: the lead said yes / no on chat (or replied STOP).
      await sql`insert into consent_log (user_id, firm_id, consent_type, consent_version, granted, ip, user_agent)
        values (${r.user_id}::uuid, ${r.firm_id}::uuid, ${NURTURE_CONSENT_TYPE}, ${NURTURE_CONSENT_VERSION}, ${action === 'opt_in'}, null, ${`admin:${actor.email}`.slice(0, 512)})`;
      await auditService.write({ actorUserId: actor.id, actorEmail: actor.email, action: 'nurture.consent', targetType: 'user', targetId: r.user_id, payload: { granted: action === 'opt_in' } });
    }
    const next: Record<typeof action, NurtureStatus | null> = {
      pause: 'paused', resume: 'active', stop: 'stopped', restart: 'active', opt_out: 'opted_out', opt_in: null,
    };
    const status = next[action];
    if (action === 'resume' && r.status !== 'paused') throw new BadRequestError('Only a paused lead can be resumed.');
    if (action === 'pause' && r.status !== 'active') throw new BadRequestError('Only an active lead can be paused.');
    if (action === 'restart') {
      await assertApproved();
      await sql`update nurture_enrollments set round = round + 1, started_at = now(), status = 'active', status_changed_at = now(),
        started_by = ${actor.id}::uuid, paid_at_start = ${r.paid}, converted_at = null where id = ${enrollmentId}::uuid`;
    } else if (status) {
      await sql`update nurture_enrollments set status = ${status}, status_changed_at = now() where id = ${enrollmentId}::uuid`;
    }
    if (note !== undefined) await sql`update nurture_enrollments set note = ${note.trim() || null} where id = ${enrollmentId}::uuid`;
    if (action !== 'opt_in' && action !== 'opt_out') {
      await auditService.write({ actorUserId: actor.id, actorEmail: actor.email, action: 'nurture.status', targetType: 'user', targetId: r.user_id, payload: { action } });
    }
    return toLead(await getLeadRow(enrollmentId), await loadMessages(), new Date());
  },

  async setNote(enrollmentId: string, note: string): Promise<void> {
    const sql = sqlOrThrow();
    const [row] = await sql`update nurture_enrollments set note = ${note.trim() || null} where id = ${enrollmentId}::uuid returning id`;
    if (!row) throw new NotFoundError('Lead not found');
  },

  /**
   * Send one step now. manual: records it and returns the wa.me link (the
   * admin sends from their own WhatsApp). auto: sends through Wasi now.
   * resend (manual only): the day was already sent; open it again without a new record.
   */
  async send(enrollmentId: string, day: number, channel: 'manual' | 'auto', actor: Actor, resend = false): Promise<{ body: string; waLink: string | null; recorded: boolean }> {
    const sql = sqlOrThrow();
    await assertApproved();
    const r = await getLeadRow(enrollmentId);
    if (!r.phone) throw new BadRequestError('This person has no WhatsApp number.');
    const messages = await loadMessages();
    const lead = toLead(r, messages, new Date());
    const msg = pickMessage(messages, lead.track, lead.segment, day);
    if (!msg) throw new BadRequestError(`There is no day ${day} message for this lead.`);
    const body = render(lead, msg.body);
    const audit = (payload: object) => auditService.write({ actorUserId: actor.id, actorEmail: actor.email, action: 'nurture.send', targetType: 'user', targetId: r.user_id, payload: { day, channel, ...payload } });

    if (channel === 'auto') {
      if (!msg.wasi_template?.trim()) throw new BadRequestError('This step has no approved Wasi template yet. Send it from your own WhatsApp instead.');
      const settings = await readSettings();
      if (settings.autoSendNeedsOptIn && r.opted_in !== true) {
        throw new BadRequestError('This person has not agreed to WhatsApp messages. Send it from your own WhatsApp instead, or record their yes first.');
      }
      let sent: boolean;
      try { sent = await sendAuto(r, msg, day, body, actor); } catch (err) {
        await audit({ result: 'failed' });
        throw new BadRequestError(`WhatsApp send failed: ${reason(err)}`);
      }
      if (!sent) throw new ConflictError(`Day ${day} was already sent to this person.`);
      await audit({ result: 'sent' });
      return { body, waLink: null, recorded: true };
    }

    const [row] = await sql<{ id: string }[]>`
      insert into nurture_sends (enrollment_id, round, day, message_id, channel, status, body, sent_by)
      values (${r.enrollment_id}::uuid, ${r.round}, ${day}, ${msg.id}::uuid, 'manual', 'sent', ${body}, ${actor.id}::uuid)
      on conflict do nothing returning id`;
    if (!row && !resend) throw new ConflictError(`Day ${day} was already sent to this person.`);
    await audit({ recorded: !!row, resend: !row });
    return { body, waLink: waLink(r.phone, body), recorded: !!row };
  },

  async skip(enrollmentId: string, day: number, actor: Actor): Promise<void> {
    const sql = sqlOrThrow();
    const r = await getLeadRow(enrollmentId);
    const [row] = await sql`insert into nurture_sends (enrollment_id, round, day, channel, status, sent_by)
      values (${r.enrollment_id}::uuid, ${r.round}, ${day}, 'manual', 'skipped', ${actor.id}::uuid) on conflict do nothing returning id`;
    if (!row) throw new ConflictError(`Day ${day} was already sent or skipped.`);
    await auditService.write({ actorUserId: actor.id, actorEmail: actor.email, action: 'nurture.skip', targetType: 'user', targetId: r.user_id, payload: { day } });
  },

  // ---- messages ------------------------------------------------------------

  async listMessages(): Promise<NurtureMessage[]> {
    const sql = db();
    if (!sql) return [];
    const rows = await sql<(MessageRow & { updated_at: Date })[]>`
      select id, track, segment, day::int as day, body, wasi_template, active, updated_at from nurture_messages order by track, day, segment`;
    return rows.map(toMessage);
  },

  async createMessage(input: { track: NurtureTrack; segment: NurtureSegment; day: number; body: string; wasiTemplate?: string | null; active?: boolean }, actor: Actor): Promise<NurtureMessage> {
    const sql = sqlOrThrow();
    checkBody(input.body);
    const tpl = cleanTemplate(input.wasiTemplate);
    const [row] = await sql<(MessageRow & { updated_at: Date })[]>`
      insert into nurture_messages (track, segment, day, body, wasi_template, active, updated_by)
      values (${input.track}, ${input.segment}, ${input.day}, ${input.body.trim()}, ${tpl}, ${input.active ?? true}, ${actor.id}::uuid)
      on conflict (track, segment, day) do nothing
      returning id, track, segment, day::int as day, body, wasi_template, active, updated_at`;
    if (!row) throw new ConflictError('There is already a message for that track, account type and day. Edit it instead.');
    await auditService.write({ actorUserId: actor.id, actorEmail: actor.email, action: 'nurture.message.create', targetType: 'platform', targetId: row.id, payload: { track: input.track, segment: input.segment, day: input.day } });
    return toMessage(row);
  },

  async updateMessage(id: string, patch: { body?: string; wasiTemplate?: string | null; active?: boolean }, actor: Actor): Promise<NurtureMessage> {
    const sql = sqlOrThrow();
    if (patch.body !== undefined) checkBody(patch.body);
    const tpl = patch.wasiTemplate === undefined ? undefined : cleanTemplate(patch.wasiTemplate);
    const [row] = await sql<(MessageRow & { updated_at: Date })[]>`
      update nurture_messages set
        body = coalesce(${patch.body?.trim() ?? null}, body),
        wasi_template = case when ${tpl !== undefined} then ${tpl ?? null} else wasi_template end,
        active = coalesce(${patch.active ?? null}, active),
        updated_at = now(), updated_by = ${actor.id}::uuid
      where id = ${id}::uuid
      returning id, track, segment, day::int as day, body, wasi_template, active, updated_at`;
    if (!row) throw new NotFoundError('Message not found');
    await auditService.write({ actorUserId: actor.id, actorEmail: actor.email, action: 'nurture.message.update', targetType: 'platform', targetId: id, payload: patch });
    return toMessage(row);
  },

  async deleteMessage(id: string, actor: Actor): Promise<void> {
    const sql = sqlOrThrow();
    const [row] = await sql`delete from nurture_messages where id = ${id}::uuid returning id`;
    if (!row) throw new NotFoundError('Message not found');
    await auditService.write({ actorUserId: actor.id, actorEmail: actor.email, action: 'nurture.message.delete', targetType: 'platform', targetId: id });
  },

  // ---- the scheduled run ---------------------------------------------------

  /**
   * Every 15 minutes: enrol new sign-ups, mark payments and finished rounds,
   * and send the due steps that can go out on their own. Steps that can't
   * wait in the admin's "Send today" list.
   */
  async run(now = new Date()): Promise<{ enrolled: number; sent: number; failed: number; completed: number; converted: number }> {
    const out = { enrolled: 0, sent: 0, failed: 0, completed: 0, converted: 0 };
    const sql = db();
    if (!sql) return out;
    const settings = await readSettings();
    // Not approved yet: nobody joins and nothing is sent (the owner is still testing).
    if (!settings.approvedForClients) return out;
    if (settings.autoEnroll) {
      // Sign-ups of the last day only: switching this on never sweeps in the back catalogue.
      const rows = await sql`
        insert into nurture_enrollments (user_id, firm_id, started_at, paid_at_start)
        select u.id, u.firm_id, u.created_at, (f.plan_status = 'active')
        from users u join firms f on f.id = u.firm_id
        where u.created_at >= ${new Date(now.getTime() - 86_400_000)} and u.created_at <= ${now}
          and ${eligibleOwner(sql)}
        on conflict (user_id) do nothing
        returning id`;
      out.enrolled = rows.length;
    }
    const messages = await loadMessages();
    const rows = await sql<LeadRow[]>`${leadSelect(sql)} where e.status = 'active' order by e.started_at`;
    const sendNow = settings.autoSend && inSendHours(now);
    for (const r of rows) {
      const lead = toLead(r, messages, now);
      if (r.paid && !r.paid_at_start && !r.converted_at) {
        await sql`update nurture_enrollments set converted_at = ${now} where id = ${r.enrollment_id}::uuid and converted_at is null`;
        out.converted++;
      }
      if (roundFinished(r.started_at, now, lead.plannedDays, lead.doneDays)) {
        await sql`update nurture_enrollments set status = 'completed', status_changed_at = now() where id = ${r.enrollment_id}::uuid and status = 'active'`;
        out.completed++;
        continue;
      }
      if (!sendNow || lead.dueDay == null || !r.phone) continue;
      const msg = pickMessage(messages, lead.track, lead.segment, lead.dueDay);
      if (!msg || manualReason(settings, msg, r, lead.dueDay) !== 'auto_pending') continue;
      try {
        if (await sendAuto(r, msg, lead.dueDay, render(lead, msg.body), null)) out.sent++;
      } catch (err) {
        logger.error({ enrollmentId: r.enrollment_id, day: lead.dueDay, err: reason(err) }, 'nurture: WhatsApp send failed');
        out.failed++;
      }
    }
    return out;
  },
};

/** Account owners only (the firm's first user), with a verified WhatsApp
 *  number; never a superadmin, a billing test account or a demo firm. */
function eligibleOwner(sql: NonNullable<ReturnType<typeof db>>) {
  return sql`u.phone is not null and u.phone_verified_at is not null and not u.is_superadmin and u.status = 'active'
    and not coalesce(f.is_demo, false)
    and not (lower(u.email) = any(${env.razorpay.testEmails}::text[]))
    and not exists (select 1 from users o where o.firm_id = u.firm_id and o.created_at < u.created_at)
    and not exists (select 1 from users s where s.firm_id = u.firm_id and s.is_superadmin)`;
}

function toMessage(r: MessageRow & { updated_at: Date }): NurtureMessage {
  return { id: r.id, track: r.track, segment: r.segment, day: r.day, body: r.body, wasiTemplate: r.wasi_template, active: r.active, updatedAt: r.updated_at.toISOString() };
}

function checkBody(body: string): void {
  if (!body.trim()) throw new BadRequestError('Write the message first.');
  const bad = unknownPlaceholders(body);
  if (bad.length) throw new BadRequestError(`Unknown placeholder ${bad.map((b) => `{${b}}`).join(', ')}. Use {name}, {firm} or {link}.`);
}

function cleanTemplate(t: string | null | undefined): string | null {
  const v = t?.trim().toLowerCase() || null;
  if (v && !TEMPLATE_RE.test(v)) throw new BadRequestError('Template names use lower-case letters, numbers and _ only (as in Wasi / Meta).');
  return v;
}
