/**
 * Meetings (sales-team.md, migration 0170): visits, video, phone, WhatsApp
 * calls and events, one SCHEDULED meeting per rep per start time. After a
 * meeting the rep fills the outcome form; until then the deal can't be
 * closed (leads.ts moveStage, 409 outcome_required).
 */
import type {
  SalesMeeting, SalesMeetingInput, SalesMeetingMode, SalesMeetingPatch, SalesMeetingStatus, SalesOutcomeInput,
} from '@lexdraft/types';
import { logger } from '../../logger';
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from '../../lib/errors';
import { formatDate, formatTime } from '../../lib/sales/rules';
import { addActivity, findLead, sqlOrThrow, type Sql } from '../sales/leads.repo';
import { grantWhatsappConsent } from '../sales/messaging';
import * as pipeline from '../sales/pipeline.service';
import { alertSales, publishSales, salesManagerIds } from './alerts';
import { assignable } from './assignment';
import { assertNotAway } from './availability';
import { assignedFilter, isManager, meetingScope, visibleLead, type Frag, type Viewer } from './scope';

export const MEETING_MODES: Array<{ key: SalesMeetingMode; label: string }> = [
  { key: 'VISIT', label: 'In-person visit' },
  { key: 'VIDEO', label: 'Video call' },
  { key: 'PHONE', label: 'Phone call' },
  { key: 'WHATSAPP', label: 'WhatsApp call' },
  { key: 'EVENT', label: 'At an event' },
];
const modeLabel = (m: string) => MEETING_MODES.find((x) => x.key === m)?.label ?? m;

export const OBJECTIONS: Array<{ key: string; label: string }> = [
  { key: 'none', label: 'No objection' },
  { key: 'price', label: 'Price is too high' },
  { key: 'trust_ai', label: "Doesn't trust AI for legal work" },
  { key: 'language', label: 'Needs another language' },
  { key: 'feature_missing', label: 'A feature they need is missing' },
  { key: 'no_time', label: 'No time to learn something new' },
  { key: 'other_tool', label: 'Happy with another tool' },
  { key: 'ask_someone', label: 'Has to ask someone first' },
  { key: 'other', label: 'Other' },
];

const HELD_LABEL = { held: 'held', no_show: 'they did not come', rescheduled: 'moved to another time', cancelled: 'cancelled' } as const;
const STATUS_OF: Record<keyof typeof HELD_LABEL, SalesMeetingStatus> = { held: 'HELD', no_show: 'NO_SHOW', rescheduled: 'RESCHEDULED', cancelled: 'CANCELLED' };
const CLOSING = new Set(['WON', 'LOST', 'DISQUALIFIED']);

interface MeetingRow {
  id: string; lead_id: string; lead_name: string; lead_city: string | null; assigned_to_id: string | null; assigned_to_name: string | null;
  demo_request_id: string | null; mode: SalesMeetingMode; starts_at: Date; duration_min: number; address: string | null; map_url: string | null;
  join_url: string | null; status: SalesMeetingStatus; outcome: unknown; outcome_at: Date | null; note: string | null; created_at: Date;
  lead_language: string | null;
  // Phase 2 visits (0172).
  on_way_at: Date | null; checkin_at: Date | null; checkin_lat: number | null; checkin_lng: number | null;
  checkin_accuracy_m: number | null; checkin_distance_m: number | null; checkout_at: Date | null; site_lat: number | null; site_lng: number | null;
}

const meetingSelect = (sql: Sql) => sql`
  select m.id, m.lead_id, l.name as lead_name, l.city as lead_city, m.assigned_to_id, a.name as assigned_to_name, m.demo_request_id,
    m.mode, m.starts_at, m.duration_min, m.address, m.map_url, m.join_url, m.status, m.outcome, m.outcome_at, m.note, m.created_at, l.language as lead_language,
    m.on_way_at, m.checkin_at, m.checkin_lat, m.checkin_lng, m.checkin_accuracy_m, m.checkin_distance_m, m.checkout_at, m.site_lat, m.site_lng
  from crm_meetings m join crm_leads l on l.id = m.lead_id left join users a on a.id = m.assigned_to_id`;

export function toMeeting(r: MeetingRow, now = Date.now()): SalesMeeting {
  let outcome = r.outcome as SalesMeeting['outcome'];
  if (typeof outcome === 'string') { try { outcome = JSON.parse(outcome); } catch { outcome = null; } }
  // Checked out of a visit counts as ended: the form is due then (same as MEETING_ENDED_NO_OUTCOME).
  const ended = r.starts_at.getTime() + r.duration_min * 60_000 < now || !!r.checkout_at;
  return {
    id: r.id, leadId: r.lead_id, leadName: r.lead_name, leadCity: r.lead_city, assignedToId: r.assigned_to_id, assignedToName: r.assigned_to_name,
    demoRequestId: r.demo_request_id, mode: r.mode, startsAt: r.starts_at.toISOString(), durationMin: r.duration_min,
    address: r.address, mapUrl: r.map_url, joinUrl: r.join_url, status: r.status, outcome: outcome ?? null, outcomeAt: r.outcome_at?.toISOString() ?? null,
    outcomeMissing: ended && r.status === 'SCHEDULED' && !outcome, note: r.note, createdAt: r.created_at.toISOString(), leadLanguage: r.lead_language,
    onWayAt: r.on_way_at?.toISOString() ?? null,
    checkIn: r.checkin_at && r.checkin_lat != null && r.checkin_lng != null
      ? { at: r.checkin_at.toISOString(), lat: Number(r.checkin_lat), lng: Number(r.checkin_lng), accuracyM: r.checkin_accuracy_m, distanceM: r.checkin_distance_m }
      : null,
    checkOutAt: r.checkout_at?.toISOString() ?? null,
    site: r.site_lat != null && r.site_lng != null ? { lat: Number(r.site_lat), lng: Number(r.site_lng) } : null,
  };
}

export async function meetingsWhere(v: Viewer, cond: Frag, limit = 300): Promise<SalesMeeting[]> {
  const sql = sqlOrThrow();
  const rows = await sql<MeetingRow[]>`${meetingSelect(sql)} where ${meetingScope(sql, v)} and ${cond} order by m.starts_at, m.id limit ${limit}`;
  return rows.map((r) => toMeeting(r));
}

/**
 * Every meeting of one lead (the caller has already been allowed to see the
 * lead), newest first. A rep sees the check-in place (coordinates) only of
 * their own visits: after a hand-over, the earlier rep's location stays hidden.
 */
export async function listMeetingsForLead(leadId: string, v?: Viewer): Promise<SalesMeeting[]> {
  const sql = sqlOrThrow();
  const rows = await sql<MeetingRow[]>`${meetingSelect(sql)} where m.lead_id = ${leadId}::uuid order by m.starts_at desc, m.id limit 100`;
  return rows.map((r) => {
    const m = toMeeting(r);
    if (m.checkIn && v?.role === 'rep' && m.assignedToId !== v.id) m.checkIn = { ...m.checkIn, lat: null, lng: null };
    return m;
  });
}

const IST_MS = 5.5 * 3_600_000;
const istMidnight = (d: Date) => {
  const t = new Date(d.getTime() + IST_MS);
  return new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate()) - IST_MS);
};

/** Default range: today (IST) and the next 13 days. */
export async function listMeetings(v: Viewer, f: { from?: string; to?: string; assigned?: string | null }): Promise<SalesMeeting[]> {
  const sql = sqlOrThrow();
  const from = f.from ? new Date(f.from) : istMidnight(new Date());
  const to = f.to ? new Date(f.to) : new Date(from.getTime() + 14 * 86_400_000);
  const who = assignedFilter(v, f.assigned);
  return meetingsWhere(v, sql`m.starts_at >= ${from} and m.starts_at < ${to}
    and (${who}::text is null or (${who} = 'none' and m.assigned_to_id is null) or m.assigned_to_id::text = ${who}
      or (${!isManager(v)} and m.assigned_to_id is null))`, 500);
}

export async function visibleMeeting(v: Viewer, id: string): Promise<SalesMeeting> {
  const sql = sqlOrThrow();
  const [m] = await meetingsWhere(v, sql`m.id = ${id}::uuid`, 1);
  if (!m) throw new NotFoundError('Meeting not found');
  return m;
}

const SLOT_TAKEN = () => Object.assign(new ConflictError('This person already has a meeting at that time.', { code: 'slot_taken' }));
const isUnique = (err: unknown) => (err as { code?: string })?.code === '23505';

async function notify(m: SalesMeeting): Promise<void> {
  const ids = [m.assignedToId, ...(await salesManagerIds())].filter((x): x is string => !!x);
  await publishSales([...new Set(ids)], { type: 'meeting.updated', meetingId: m.id, leadId: m.leadId }).catch(() => undefined);
}

const when = (d: Date) => `${formatDate(d)}, ${formatTime(d)}`;

/** Who a meeting goes to: a rep books only for themselves; a manager may pick anyone on the team. */
async function meetingAssignee(v: Viewer, wanted: string | null | undefined, fallback: string): Promise<string> {
  if (wanted === undefined || wanted === null) return isManager(v) ? fallback : v.id;
  if (!isManager(v) && wanted !== v.id) throw new ForbiddenError('Only a manager can set a meeting for someone else.', { code: 'manager_only' });
  if (wanted !== v.id && !(await assignable(wanted))) throw new BadRequestError('Choose an active member of the sales team.');
  return wanted;
}

export async function createMeeting(v: Viewer, input: SalesMeetingInput): Promise<SalesMeeting> {
  const sql = sqlOrThrow();
  const lead = await visibleLead(v, input.leadId);
  const to = await meetingAssignee(v, input.assignedToId, lead.assigned_to_id ?? v.id);
  const start = new Date(input.startsAt);
  // Phase 2: not on a day off or outside their hours (409 rep_away), unless "Book anyway".
  await assertNotAway(to, start, input.durationMin ?? 45, input.allowAway);
  let id: string;
  try {
    const [row] = await sql<{ id: string }[]>`
      insert into crm_meetings (lead_id, assigned_to_id, mode, starts_at, duration_min, address, map_url, join_url, note, created_by_id)
      values (${lead.id}::uuid, ${to}::uuid, ${input.mode}, ${start}, ${input.durationMin ?? 45}, ${input.address ?? null},
              ${input.mapUrl ?? null}, ${input.joinUrl ?? null}, ${input.note ?? null}, ${v.id}::uuid)
      returning id`;
    id = row!.id;
  } catch (err) {
    if (isUnique(err)) throw SLOT_TAKEN();
    throw err;
  }
  await addActivity(lead.id, { type: 'SYSTEM', userId: v.id, title: `Meeting set: ${modeLabel(input.mode)}, ${when(start)}`, body: input.note ?? null });
  const m = await visibleMeeting({ id: v.id, role: 'owner' }, id);
  if (to !== v.id) await alertSales([to], { kind: 'info', leadId: lead.id, meetingId: id, title: `Meeting given to you: ${lead.name}`, body: `${modeLabel(input.mode)}, ${when(start)}` });
  await notify(m);
  return m;
}

export async function patchMeeting(v: Viewer, id: string, patch: SalesMeetingPatch): Promise<SalesMeeting> {
  const sql = sqlOrThrow();
  const m = await visibleMeeting(v, id);
  if (m.status !== 'SCHEDULED') throw new ConflictError('This meeting is closed already.', { code: 'meeting_closed' });
  const has = (k: keyof SalesMeetingPatch) => Object.prototype.hasOwnProperty.call(patch, k);
  let to = m.assignedToId;
  if (has('assignedToId') && (patch.assignedToId ?? null) !== m.assignedToId) {
    if (!isManager(v)) throw new ForbiddenError('Only a manager can give a meeting to someone else.', { code: 'manager_only' });
    if (patch.assignedToId && !(await assignable(patch.assignedToId))) throw new BadRequestError('Choose an active member of the sales team.');
    to = patch.assignedToId ?? null;
  }
  const start = has('startsAt') && patch.startsAt ? new Date(patch.startsAt) : new Date(m.startsAt);
  const moved = start.getTime() !== new Date(m.startsAt).getTime();
  const duration = has('durationMin') && patch.durationMin ? patch.durationMin : m.durationMin;
  // A visit that has started (checked in) keeps its check-in: it cannot move to
  // another time or person. Fill its form and book a new meeting instead.
  if (m.checkIn && patch.status !== 'CANCELLED' && (moved || to !== m.assignedToId)) {
    throw new ConflictError('This visit has started (checked in). Fill the meeting form, then book a new meeting.', { code: 'visit_started' });
  }
  // Phase 2: a new time, length or person must not be on a day off or outside their hours.
  if (patch.status !== 'CANCELLED' && (moved || duration !== m.durationMin || to !== m.assignedToId)) {
    await assertNotAway(to, start, duration, patch.allowAway);
  }
  // A new time or a new person: the "starts soon" alert goes again.
  try {
    await sql`
      update crm_meetings set
        assigned_to_id = ${to},
        starts_at = ${start},
        duration_min = ${has('durationMin') && patch.durationMin ? patch.durationMin : m.durationMin},
        mode = ${has('mode') && patch.mode ? patch.mode : m.mode},
        address = ${has('address') ? patch.address ?? null : m.address},
        map_url = ${has('mapUrl') ? patch.mapUrl ?? null : m.mapUrl},
        join_url = ${has('joinUrl') ? patch.joinUrl ?? null : m.joinUrl},
        note = ${has('note') ? patch.note ?? null : m.note},
        status = ${patch.status === 'CANCELLED' ? 'CANCELLED' : 'SCHEDULED'},
        rep_alerted_at = case when ${moved || to !== m.assignedToId} then null else rep_alerted_at end
      where id = ${id}::uuid and status = 'SCHEDULED'`;
  } catch (err) {
    if (isUnique(err)) throw SLOT_TAKEN();
    throw err;
  }
  if (patch.status === 'CANCELLED') await addActivity(m.leadId, { type: 'SYSTEM', userId: v.id, title: `Meeting cancelled (${when(start)})`, body: patch.note ?? null });
  else if (moved) await addActivity(m.leadId, { type: 'SYSTEM', userId: v.id, title: `Meeting moved to ${when(start)}` });
  const out = await visibleMeeting({ id: v.id, role: 'owner' }, id);
  if (to && to !== m.assignedToId && to !== v.id) {
    await alertSales([to], { kind: 'info', leadId: m.leadId, meetingId: id, title: `Meeting given to you: ${m.leadName}`, body: `${modeLabel(out.mode)}, ${when(start)}` });
  }
  await notify(out);
  return out;
}

/** The after-meeting form: checks, then every effect it has on the meeting and the lead. */
export async function recordOutcome(v: Viewer, id: string, input: SalesOutcomeInput): Promise<SalesMeeting> {
  const sql = sqlOrThrow();
  const m = await visibleMeeting(v, id);
  if (m.status !== 'SCHEDULED' || m.outcome) throw new ConflictError('The form for this meeting is filled in already.', { code: 'outcome_done' });
  const o = input.outcome;
  const closing = !!input.stage && CLOSING.has(input.stage);
  if (!closing && !o.nextStepAt) throw new BadRequestError('When is the next step? Set a date and time.', { code: 'next_step_at_required' });
  if (input.stage === 'LOST' && !input.lostReason?.trim()) throw new BadRequestError('Please record why the lead was lost', { code: 'lost_reason_required' });
  if (o.held === 'rescheduled' && !input.rescheduleTo) throw new BadRequestError('Choose the new time for the meeting.', { code: 'reschedule_to_required' });
  if (!OBJECTIONS.some((x) => x.key === o.objection)) throw new BadRequestError('Choose an objection from the list.');

  try {
    await sql.begin(async (txx) => {
      const tx = txx as unknown as Sql;
      const done = await tx`
        update crm_meetings set status = ${STATUS_OF[o.held]}, mode = ${o.mode}, outcome = ${tx.json(o as never)},
          outcome_at = now(), outcome_by_id = ${v.id}::uuid
        where id = ${id}::uuid and status = 'SCHEDULED' and outcome is null returning id`;
      if (!done.length) throw new ConflictError('The form for this meeting is filled in already.', { code: 'outcome_done' });
      if (o.held === 'rescheduled') {
        await tx`
          insert into crm_meetings (lead_id, assigned_to_id, demo_request_id, mode, starts_at, duration_min, address, map_url, join_url, note, created_by_id)
          select lead_id, assigned_to_id, demo_request_id, mode, ${new Date(input.rescheduleTo!)}, duration_min, address, map_url, join_url, note, ${v.id}::uuid
          from crm_meetings where id = ${id}::uuid`;
      }
    });
  } catch (err) {
    if (isUnique(err)) throw SLOT_TAKEN();
    throw err;
  }

  const leadId = m.leadId;
  const held = o.held === 'held';
  const objection = OBJECTIONS.find((x) => x.key === o.objection)?.label ?? o.objection;
  await addActivity(leadId, {
    type: held ? 'CALL' : 'SYSTEM', userId: v.id,
    title: `Meeting outcome: ${HELD_LABEL[o.held]} (${modeLabel(o.mode)})`,
    body: [
      `Next step: ${o.nextStep}${o.nextStepAt ? ` (${when(new Date(o.nextStepAt))})` : ''}`,
      `Interest: ${o.interest}`,
      `Objection: ${objection}`,
      `Office: ${o.officeSize.advocates} advocates, ${o.officeSize.juniors} juniors, ${o.officeSize.clerks} clerks`,
      ...(o.held === 'rescheduled' && input.rescheduleTo ? [`New time: ${when(new Date(input.rescheduleTo))}`] : []),
      ...(o.trialRequested ? ['Asked for a 7-day firm trial'] : []),
      ...(o.notes ? [o.notes] : []),
    ].join('\n'),
  });
  if (held) await sql`update crm_leads set last_contact_at = now() where id = ${leadId}::uuid`;
  await pipeline.setTemperature(leadId, o.interest, v.id);
  if (o.nextStepAt) await pipeline.updateLead(leadId, { nextFollowUpAt: o.nextStepAt }, v.id);
  if (o.consentGiven) {
    const lead = await findLead(leadId);
    // As the SET_WHATSAPP_CONSENT automation does (engine.ts), recorded in consent_log and with Wasi.
    if (lead && !(lead.whatsapp_consent_at && !lead.marketing_opt_out_at)) {
      await grantWhatsappConsent(lead, 'sales_meeting', { log: true, wasi: { method: 'other', note: 'DifAi: asked at a sales meeting' } });
    }
  }
  // A demo booked on difai.in: the demo request follows (Demo done, or the missed-call path).
  if (m.demoRequestId && (o.held === 'held' || o.held === 'no_show')) {
    const status = o.held === 'held' ? 'demoed' : 'missed';
    await sql`update demo_requests set status = ${status} where id = ${m.demoRequestId}::uuid and status <> ${status}`;
    await pipeline.syncDemoStatus(m.demoRequestId, status);
  } else if (held) {
    await pipeline.moveStage({ leadId, to: 'DEMO_DONE', actorId: v.id, forwardOnly: true });
  }
  if (input.stage) {
    const lead = await findLead(leadId);
    if (lead && lead.stage !== input.stage) await pipeline.moveStage({ leadId, to: input.stage, actorId: v.id, lostReason: input.lostReason ?? null });
  }
  if (o.trialRequested) {
    await alertSales(await salesManagerIds(), {
      kind: 'info', leadId, meetingId: id, title: `Trial requested: ${m.leadName}`,
      body: 'Asked for a 7-day firm trial at the meeting. Approve it in the admin panel.',
    }).catch((err) => logger.warn({ err }, 'sales team: trial alert failed'));
  }
  const out = await visibleMeeting({ id: v.id, role: 'owner' }, id);
  await notify(out);
  await publishSales([...new Set([out.assignedToId, ...(await salesManagerIds())].filter((x): x is string => !!x))], { type: 'lead.updated', leadId }).catch(() => undefined);
  return out;
}
