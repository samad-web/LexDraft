/**
 * Visits and the meeting buttons (sales-team.md, Phase 2, migration 0172).
 *
 *   POST /meetings/:id/on-my-way {notifyLead}  VISIT, SCHEDULED; assignee (managers too)
 *   POST /meetings/:id/check-in {lat,lng,accuracyM?}  VISIT, SCHEDULED, assignee only,
 *        from 2 h before the start until 4 h after the end, once
 *   POST /meetings/:id/check-out               assignee only, after check-in, once
 *   POST /meetings/:id/send {template}         visit_confirmed | meeting_reminder
 *   POST /leads/:id/introduce                  rep_changed, by the lead's assignee
 *   GET  /visits/messages                      can each button's template go now?
 *
 * Location: taken once, when the rep presses Check in; never tracked. The
 * meeting place comes from the map link when it carries coordinates.
 *
 * Messages go through pipeline.sendManual, the same path and rules as
 * POST /leads/:id/messages (opt-out, consent, the 24-hour window, send mode).
 * A refusal comes back in message.reason; it never fails the action. A Tamil
 * lead (crm_leads.language = 'ta') gets the `_ta` copy. The same template to
 * the same lead within 10 minutes answers 409 already_sent (On my way: a
 * reason in the result, since "on the way" is saved anyway). The 10-minute
 * claim is a short transaction; no connection is held while WhatsApp is called.
 */
import type {
  SalesMeeting, SalesVisitActionResult, SalesVisitMessageResult, SalesVisitMessages, SalesVisitTemplateKey,
} from '@lexdraft/types';
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError, isHttpError } from '../../lib/errors';
import { firstName, formatDate, formatTime } from '../../lib/sales/rules';
import { addActivity, findLead, sqlOrThrow, type LeadRow, type Sql } from '../sales/leads.repo';
import { COUNTED_STATUSES, readSettings, templateSendable } from '../sales/messaging';
import * as pipeline from '../sales/pipeline.service';
import { alertSales, publishSales, salesManagerIds } from './alerts';
import { meetingsWhere, visibleMeeting } from './meetings';
import { isManager, visibleLead, type Viewer } from './scope';

const MIN = 60_000;
const HOUR = 60 * MIN;
export const CHECK_IN_BEFORE_MS = 2 * HOUR;
export const CHECK_IN_AFTER_END_MS = 4 * HOUR;
/** Over this, managers hear about it. */
export const FAR_M = 1000;
const RESEND_MIN = 10;
/** "Send reminder" says "starts in about 15 minutes": only from 20 minutes before the start to 5 minutes after. */
export const REMIND_BEFORE_MS = 20 * MIN;
export const REMIND_AFTER_START_MS = 5 * MIN;

export const VISIT_TEMPLATE_KEYS: readonly SalesVisitTemplateKey[] = ['visit_confirmed', 'meeting_reminder', 'visit_on_my_way', 'rep_changed'];

// ---- map links and distance (pure) ---------------------------------------------

type LatLng = { lat: number; lng: number };

function pair(s: string | null | undefined): LatLng | null {
  if (!s) return null;
  const m = /^\s*(?:loc:)?\s*(-?\d{1,2}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)\s*$/.exec(s);
  if (!m) return null;
  const lat = Number(m[1]);
  const lng = Number(m[2]);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  return { lat, lng };
}

/**
 * The meeting place from a map link, when the link carries coordinates:
 * Google Maps `!3d<lat>!4d<lng>` (the pin of a /place/ link), `q=` / `query=` /
 * `ll=` / `center=` with "lat,lng", `@lat,lng`, and `geo:lat,lng`. Short links
 * (maps.app.goo.gl, goo.gl/maps) carry none: null. A place name in q= is null too.
 */
export function parseMapUrl(raw: string | null | undefined): LatLng | null {
  const text = (raw ?? '').trim();
  if (!text) return null;
  const geo = /^geo:([^?;]+)/i.exec(text);
  if (geo) return pair(decodeURIComponent(geo[1]!));
  let u: URL;
  try { u = new URL(text); } catch { return null; }
  if (!/^https?:$/.test(u.protocol)) return null;
  const host = u.hostname.toLowerCase();
  if (host === 'maps.app.goo.gl' || (host === 'goo.gl' && u.pathname.startsWith('/maps'))) return null;
  let path = u.pathname;
  try { path = decodeURIComponent(path); } catch { /* keep it raw */ }
  // The pin itself (place links): ...!3d13.0827!4d80.2707
  const pin = /!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/.exec(`${path}${u.search}${u.hash}`);
  if (pin) { const p = pair(`${pin[1]},${pin[2]}`); if (p) return p; }
  for (const k of ['q', 'query', 'll', 'center', 'daddr', 'destination']) {
    const p = pair(u.searchParams.get(k));
    if (p) return p;
  }
  const at = /@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/.exec(path);
  if (at) return pair(`${at[1]},${at[2]}`);
  return null;
}

/** Great-circle distance in metres (haversine, mean Earth radius). */
export function haversineM(a: LatLng, b: LatLng): number {
  const R = 6_371_008.8;
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** "120 m", "3.2 km", "12 km". */
export function fmtDistance(m: number): string {
  if (m < 1000) return `${Math.round(m)} m`;
  const km = m / 1000;
  return `${km < 10 ? km.toFixed(1).replace(/\.0$/, '') : Math.round(km)} km`;
}

/** When the rep should reach the client: the start, or 15 minutes from now when that is later (rounded up to 5 minutes). */
export function arrivalTime(startsAt: Date, now = new Date()): Date {
  const t = Math.max(startsAt.getTime(), now.getTime() + 15 * MIN);
  return new Date(Math.ceil(t / (5 * MIN)) * 5 * MIN);
}

// ---- helpers ---------------------------------------------------------------------

const endOf = (m: SalesMeeting) => new Date(m.startsAt).getTime() + m.durationMin * MIN;
/** The meeting is theirs: given to them, or unowned on a lead of theirs (a rep only sees those). */
const isAssignee = (v: Viewer, m: SalesMeeting) => m.assignedToId === v.id || (m.assignedToId === null && !isManager(v));

function requireVisit(m: SalesMeeting): void {
  if (m.mode !== 'VISIT') throw new ConflictError('This is only for office visits.', { code: 'not_a_visit' });
}
function requireScheduled(m: SalesMeeting): void {
  if (m.status !== 'SCHEDULED') throw new ConflictError('This meeting is closed already.', { code: 'meeting_closed' });
}
function requireAssignee(v: Viewer, m: SalesMeeting): void {
  if (!isAssignee(v, m)) throw new ForbiddenError('Only the person going to this meeting can do this.', { code: 'assignee_only' });
}

async function notifyMeeting(m: SalesMeeting): Promise<void> {
  const ids = [m.assignedToId, ...(await salesManagerIds())].filter((x): x is string => !!x);
  await publishSales([...new Set(ids)], { type: 'meeting.updated', meetingId: m.id, leadId: m.leadId }).catch(() => undefined);
}

const reload = (v: Viewer, id: string) => visibleMeeting({ id: v.id, role: 'owner' }, id);
/** The first name, as {{name}} and {{rep}} use it everywhere (rules.ts firstName). */
const firstWord = (name: string | null | undefined) => (name?.trim() ? firstName(name) : '') || null;

async function nameOf(userId: string | null): Promise<string | null> {
  if (!userId) return null;
  const sql = sqlOrThrow();
  const [u] = await sql<{ name: string }[]>`select name from users where id = ${userId}::uuid`;
  return u?.name ?? null;
}

// ---- sending from a button -------------------------------------------------------

interface TplState { key: string; active: boolean; seed_key: string | null; wasi_status: string | null; wasi_template: string | null }

async function templateStates(keys: string[]): Promise<TplState[]> {
  const sql = sqlOrThrow();
  return sql<TplState[]>`
    select key, active, seed_key, wasi_status, wasi_template from crm_message_templates where key = any(${keys}::text[])`;
}

/**
 * The template a button sends. A Tamil lead gets the `_ta` copy when that one
 * can go now, else the English one; everyone else the English one. Whether a
 * copy "can go" is the sender's own rule (messaging.templateSendable), so
 * GET /visits/messages (which reports the English copy) never says ready for
 * a message the sender would refuse.
 */
export async function pickTemplate(base: SalesVisitTemplateKey, language: string | null | undefined, sendMode: 'simulated' | 'live'): Promise<string | null> {
  const rows = await templateStates([base, `${base}_ta`]);
  const en = rows.find((r) => r.key === base && r.active) ?? null;
  const ta = rows.find((r) => r.key === `${base}_ta` && r.active) ?? null;
  if (language === 'ta' && ta && (templateSendable(ta, sendMode) || !en || !templateSendable(en, sendMode))) return ta.key;
  return en?.key ?? null;
}

const refused = (reason: string, templateKey: string | null = null): SalesVisitMessageResult => ({ sent: false, reason, templateKey });
const ALREADY_SENT = () => new ConflictError('This message went to them a few minutes ago.', { code: 'already_sent' });
const claimKey = (leadId: string, base: string) => `sales_button_claim:${leadId}:${base}`;

/**
 * The 10-minute rule, claimed in one short transaction (no connection is held
 * while WhatsApp is called): refused when the same template went to the lead
 * in the last 10 minutes, or another tap is sending it right now. Returns the
 * claim's stamp, or null.
 */
async function claimSend(leadId: string, base: SalesVisitTemplateKey): Promise<string | null> {
  const sql = sqlOrThrow();
  return sql.begin(async (txx) => {
    const tx = txx as unknown as Sql;
    const [recent] = await tx<{ n: number }[]>`
      select count(*)::int as n from crm_messages
      where lead_id = ${leadId}::uuid and direction = 'OUT' and template_key = any(${[base, `${base}_ta`]}::text[])
        and status = any(${COUNTED_STATUSES as unknown as string[]}::text[])
        and created_at > now() - make_interval(mins => ${RESEND_MIN}::int)`;
    if ((recent?.n ?? 0) > 0) return null;
    const at = new Date().toISOString();
    const [row] = await tx<{ key: string }[]>`
      insert into platform_settings (key, value) values (${claimKey(leadId, base)}, ${tx.json({ at } as never)})
      on conflict (key) do update set value = excluded.value
        where coalesce((platform_settings.value->>'at')::timestamptz, '-infinity') < now() - make_interval(mins => ${RESEND_MIN}::int)
      returning key`;
    return row ? at : null;
  }) as Promise<string | null>;
}

/** After the send: a message that went is counted by crm_messages from now on; one that did not go can be tried again. */
async function releaseClaim(leadId: string, base: SalesVisitTemplateKey, at: string): Promise<void> {
  const sql = sqlOrThrow();
  await sql`delete from platform_settings where key = ${claimKey(leadId, base)} and value->>'at' = ${at}`.catch(() => undefined);
}

/**
 * Sends one of the button templates to the lead, with the meeting's values.
 * Same rules as the composer; a refusal is a result, not an error. 409
 * already_sent when the same template went to this lead in the last 10 minutes.
 */
export async function sendButtonMessage(
  v: Viewer, lead: LeadRow, base: SalesVisitTemplateKey, vars: Record<string, string | null>,
): Promise<SalesVisitMessageResult> {
  if (!lead.message_opt_in) return refused('opted_out');
  const { sendMode } = await readSettings();
  const key = await pickTemplate(base, (lead as { language?: string | null }).language, sendMode);
  if (!key) return refused('template_missing');
  const claim = await claimSend(lead.id, base);
  if (!claim) throw ALREADY_SENT();
  try {
    const out = await pipeline.sendManual(lead.id, { templateKey: key, vars }, v.id);
    return out.status === 'SIMULATED' ? refused('simulated', key) : { sent: true, reason: null, templateKey: key };
  } catch (err) {
    if (isHttpError(err) && err.status === 400) {
      const code = err.code && err.code !== 'BadRequestError' ? err.code : null;
      return refused(code === 'contact_opted_out' ? 'opted_out' : code ?? err.message.replace(/^Not sent: /, ''), key);
    }
    throw err;
  } finally {
    await releaseClaim(lead.id, base, claim);
  }
}

async function leadOfMeeting(m: SalesMeeting): Promise<LeadRow> {
  const lead = await findLead(m.leadId);
  if (!lead) throw new NotFoundError('Lead not found');
  return lead;
}

async function repFirstName(v: Viewer, m: SalesMeeting): Promise<string> {
  return firstWord(m.assignedToName) ?? firstWord(await nameOf(v.id)) ?? 'Our team';
}

// ---- the actions -------------------------------------------------------------------

export async function onMyWay(v: Viewer, id: string, input: { notifyLead: boolean }, now = new Date()): Promise<SalesVisitActionResult> {
  const sql = sqlOrThrow();
  const m = await visibleMeeting(v, id);
  requireVisit(m);
  requireScheduled(m);
  if (!isAssignee(v, m) && !isManager(v)) requireAssignee(v, m);
  const [first] = await sql<{ id: string }[]>`
    update crm_meetings set on_way_at = now() where id = ${id}::uuid and on_way_at is null returning id`;
  if (first) await addActivity(m.leadId, { type: 'SYSTEM', userId: v.id, title: 'On the way to the visit' });
  let message: SalesVisitMessageResult | null = null;
  if (input.notifyLead) {
    const lead = await leadOfMeeting(m);
    const at = arrivalTime(new Date(m.startsAt), now);
    // Pressed twice within 10 minutes: "On the way" is saved anyway, so the second message is a reason, not an error.
    message = await sendButtonMessage(v, lead, 'visit_on_my_way', { rep: await repFirstName(v, m), time: formatTime(at), date: formatDate(at) })
      .catch((err: unknown) => {
        if (isHttpError(err) && err.status === 409 && err.code === 'already_sent') return refused('already_sent');
        throw err;
      });
  }
  const out = await reload(v, id);
  await notifyMeeting(out);
  return { meeting: out, message };
}

export async function checkIn(v: Viewer, id: string, input: { lat: number; lng: number; accuracyM?: number | null }, now = new Date()): Promise<SalesVisitActionResult> {
  const sql = sqlOrThrow();
  const m = await visibleMeeting(v, id);
  requireVisit(m);
  requireAssignee(v, m);
  if (m.checkIn) throw new ConflictError('You have checked in for this visit already.', { code: 'already_checked_in' });
  requireScheduled(m);
  const start = new Date(m.startsAt).getTime();
  if (now.getTime() < start - CHECK_IN_BEFORE_MS) {
    throw new ConflictError('Check in opens 2 hours before the visit.', { code: 'too_early' });
  }
  if (now.getTime() > endOf(m) + CHECK_IN_AFTER_END_MS) {
    throw new ConflictError('Check in closed 4 hours after the visit ended.', { code: 'too_late' });
  }
  const [row] = await sql<{ map_url: string | null }[]>`select map_url from crm_meetings where id = ${id}::uuid`;
  const site = parseMapUrl(row?.map_url);
  const here = { lat: input.lat, lng: input.lng };
  const distance = site ? Math.round(haversineM(site, here)) : null;
  const accuracy = input.accuracyM == null ? null : Math.max(0, Math.round(input.accuracyM));
  const done = await sql<{ id: string }[]>`
    update crm_meetings set checkin_at = ${now}, checkin_lat = ${here.lat}, checkin_lng = ${here.lng},
      checkin_accuracy_m = ${accuracy}, checkin_distance_m = ${distance},
      site_lat = ${site?.lat ?? null}, site_lng = ${site?.lng ?? null}
    where id = ${id}::uuid and checkin_at is null and status = 'SCHEDULED' returning id`;
  if (!done.length) throw new ConflictError('You have checked in for this visit already.', { code: 'already_checked_in' });
  await addActivity(m.leadId, {
    type: 'SYSTEM', userId: v.id,
    title: `Checked in for the visit (${distance == null ? 'no map pin to compare' : `${fmtDistance(distance)} from the map pin`})`,
  });
  if (distance != null && distance > FAR_M) {
    const rep = (await nameOf(v.id)) ?? 'Someone';
    await alertSales(await salesManagerIds(), {
      kind: 'info', leadId: m.leadId, meetingId: id,
      title: `${rep} checked in ${fmtDistance(distance)} from the map pin for ${m.leadName}`,
      body: 'Check that the map link on the meeting is right, or ask them where the visit was.',
    }).catch(() => undefined);
  }
  const out = await reload(v, id);
  await notifyMeeting(out);
  return { meeting: out, message: null };
}

export async function checkOut(v: Viewer, id: string): Promise<SalesVisitActionResult> {
  const sql = sqlOrThrow();
  const m = await visibleMeeting(v, id);
  requireVisit(m);
  requireAssignee(v, m);
  if (!m.checkIn) throw new ConflictError('Check in first.', { code: 'not_checked_in' });
  const done = await sql<{ id: string }[]>`
    update crm_meetings set checkout_at = now() where id = ${id}::uuid and checkin_at is not null and checkout_at is null returning id`;
  if (!done.length) throw new ConflictError('You have checked out of this visit already.', { code: 'already_checked_out' });
  const mins = Math.max(1, Math.round((Date.now() - new Date(m.checkIn.at).getTime()) / MIN));
  await addActivity(m.leadId, { type: 'SYSTEM', userId: v.id, title: `Checked out of the visit (${mins} min at the office)` });
  const out = await reload(v, id);
  await notifyMeeting(out);
  return { meeting: out, message: null };
}

/**
 * Send confirmation / Send reminder: the meeting's own date and time (the reminder names the person).
 * The confirmation says "someone from the DifAi team will come to your office", so only for visits
 * (video and phone demos booked on difai.in get the booker's own confirmation
 * email and invite). The reminder says "in about 15 minutes", so only then.
 */
export async function sendMeetingMessage(v: Viewer, id: string, template: 'visit_confirmed' | 'meeting_reminder', now = new Date()): Promise<SalesVisitActionResult> {
  const m = await visibleMeeting(v, id);
  requireScheduled(m);
  if (!isAssignee(v, m) && !isManager(v)) requireAssignee(v, m);
  const start = new Date(m.startsAt);
  if (template === 'visit_confirmed') {
    if (m.mode !== 'VISIT') {
      throw new BadRequestError('The confirmation tells the client someone will come to their office, so it is only for office visits.', { code: 'not_a_visit' });
    }
    if (m.checkIn || now.getTime() >= start.getTime()) throw new ConflictError('This visit has started already.', { code: 'too_late' });
  } else {
    const t = now.getTime() - start.getTime();
    if (t < -REMIND_BEFORE_MS) throw new ConflictError('The reminder can go from 20 minutes before the meeting.', { code: 'too_early' });
    if (t > REMIND_AFTER_START_MS || m.checkIn) throw new ConflictError('The meeting has started already.', { code: 'too_late' });
  }
  const lead = await leadOfMeeting(m);
  const message = await sendButtonMessage(v, lead, template, { rep: await repFirstName(v, m), date: formatDate(start), time: formatTime(start) });
  return { meeting: await reload(v, id), message };
}

/** "Introduce yourself": the lead's new person says hello (rep_changed). */
export async function introduce(v: Viewer, leadId: string): Promise<{ message: SalesVisitMessageResult }> {
  const lead = await visibleLead(v, leadId);
  if (lead.assigned_to_id !== v.id) throw new ForbiddenError('Only the person looking after this deal can introduce themselves.', { code: 'assignee_only' });
  const message = await sendButtonMessage(v, lead, 'rep_changed', { rep: firstWord(await nameOf(v.id)) ?? 'Our team' });
  return { message };
}

/** For the web: which buttons show "Waiting for WhatsApp approval". */
export async function messageReadiness(): Promise<SalesVisitMessages> {
  const { sendMode } = await readSettings();
  const rows = await templateStates(VISIT_TEMPLATE_KEYS.flatMap((k) => [k, `${k}_ta`]));
  // Each copy by the sender's own rule; the web picks the copy a lead would get, as pickTemplate does.
  const ok = (key: string) => rows.some((r) => r.key === key && templateSendable(r, sendMode));
  const ready = Object.fromEntries(VISIT_TEMPLATE_KEYS.map((k) => [k, { en: ok(k), ta: ok(`${k}_ta`) }])) as SalesVisitMessages['ready'];
  return { sendMode, ready };
}

/** Managers' missed list: visits that ended in the last 7 days with no check-in. */
export function visitsWithoutCheckIn(v: Viewer, sql: Sql, now = new Date()): Promise<SalesMeeting[]> {
  return meetingsWhere(v, sql`m.mode = 'VISIT' and m.status in ('SCHEDULED', 'HELD') and m.checkin_at is null
    and m.starts_at + make_interval(mins => m.duration_min) < ${now}
    and m.starts_at + make_interval(mins => m.duration_min) > ${new Date(now.getTime() - 7 * 24 * HOUR)}`, 100);
}
