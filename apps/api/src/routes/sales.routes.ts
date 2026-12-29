import { Router, type Request } from 'express';
import { z } from 'zod';
import type { SalesCallOutcome, SalesMeetingMode, SalesStage } from '@lexdraft/types';
import { salesViewerOf } from '../middleware/auth';
import { rejectNonUuidParams } from '../middleware/validate';
import { isHttpError } from '../lib/errors';
import { CALL_OUTCOMES } from '../lib/sales/follow-up';
import { TEMPERATURES } from '../lib/sales/rules';
import { STAGE_KEYS } from '../lib/sales/stages';
import { acceptLead, assignLead, returnLead, RETURN_REASONS } from '../services/sales-team/assignment';
import * as leads from '../services/sales-team/leads';
import * as meetings from '../services/sales-team/meetings';
import { requireManager, visibleLead, type Viewer } from '../services/sales-team/scope';
import * as day from '../services/sales-team/today';

/**
 * Sales dashboard API (build-docs/features/sales-team.md, migration 0170).
 * Mounted at /api/sales behind requireAuth + requireSalesAccess
 * (routes/index.ts), so every handler can call salesViewerOf(req).
 *
 * Scoping is done on the server, never by the client: a rep only ever sees
 * and changes leads, meetings and tasks assigned to them (another lead's id
 * answers 404); managers and superadmins ('owner') see the whole team.
 * Owner-only things (templates, rules, flows, send mode, delete, export)
 * stay in /admin/sales and are not here.
 *
 * Contract: packages/types/src/sales-team.ts.
 */
export const salesRouter: Router = Router();
rejectNonUuidParams(salesRouter, 'id');

type Handler = (req: Request, v: Viewer) => Promise<unknown>;
const idOf = (req: Request) => String(req.params.id);

/** JSON out, 204 for nothing; a SalesConflict puts its fields at the top ({ code, leadId } / { code, meetingId }). */
function on(method: 'get' | 'post' | 'patch', path: string, handler: Handler, status = 200) {
  salesRouter[method](path, async (req, res, next) => {
    try {
      const v: Viewer = { ...salesViewerOf(req), email: req.user?.email };
      const out = await handler(req, v);
      if (out === undefined) res.status(204).end(); else res.status(status).json(out);
    } catch (err) {
      if (err instanceof leads.SalesConflict) {
        res.status(409).json({ error: err.message, code: err.code, ...err.extra });
        return;
      }
      if (isHttpError(err) && err.status === 409 && err.code === 'slot_taken') {
        res.status(409).json({ error: err.message, code: err.code });
        return;
      }
      next(err);
    }
  });
}

const Iso = z.string().datetime({ offset: true });
const Uuid = z.string().uuid();
const Assigned = z.union([Uuid, z.literal('me'), z.literal('none')]).optional();
const Stage = z.enum(STAGE_KEYS);
const Temperature = z.enum(TEMPERATURES as ['HOT', 'WARM', 'COLD']);
const Mode = z.enum(['VISIT', 'VIDEO', 'PHONE', 'WHATSAPP', 'EVENT'] as const satisfies readonly SalesMeetingMode[]);
const Outcome = z.enum(Object.keys(CALL_OUTCOMES) as [SalesCallOutcome, ...SalesCallOutcome[]]);
const Text = (max: number) => z.string().trim().max(max);
const Url = z.string().trim().url().max(2000);
const MessageInput = z.object({ templateKey: z.string().max(60).nullish(), text: z.string().trim().max(1024).nullish() }).strict()
  .refine((m) => !!m.templateKey || !!m.text, 'Choose a template or write a message');

// ---- me, today, team ------------------------------------------------------------

on('get', '/me', (_req, v) => day.me(v));
on('patch', '/me', (req, v) => day.setAvailable(v, z.object({ available: z.boolean() }).strict().parse(req.body).available));
on('get', '/today', (_req, v) => day.today(v));
on('get', '/missed', (_req, v) => day.missed(v));
on('get', '/team', (_req, v) => day.team(v));
on('get', '/templates', () => leads.templates());

// ---- leads ----------------------------------------------------------------------

on('get', '/board', (req, v) => leads.board(v, Assigned.catch(undefined).parse(req.query.assigned)));
on('get', '/leads', (req, v) => leads.listLeads(v, z.object({
  q: z.string().max(100).optional(),
  stage: z.union([Stage, z.literal('open'), z.literal('all')]).optional(),
  assigned: Assigned,
  temperature: Temperature.optional(),
  page: z.coerce.number().int().min(1).max(1000).optional(),
  pageSize: z.coerce.number().int().min(1).max(200).optional(),
}).strip().parse(req.query)));
on('post', '/leads', (req, v) => leads.createLead(v, z.object({
  name: Text(120).min(2),
  phone: Text(24).min(8),
  email: z.string().trim().email().max(200).nullish(),
  city: Text(80).nullish(),
  source: z.enum(['MANUAL', 'REFERRAL', 'OTHER']),
  origin: z.enum(['event', 'walk_in', 'referral', 'other']).optional(),
  note: Text(2000).nullish(),
  assignedToId: Uuid.nullish(),
}).strict().parse(req.body)), 201);
on('get', '/leads/:id', (req, v) => leads.leadDetail(v, idOf(req)));
on('patch', '/leads/:id', (req, v) => leads.patchLead(v, idOf(req), z.object({
  nextFollowUpAt: Iso.nullish(),
  note: Text(2000).nullish(),
  temperature: Temperature.optional(),
}).strict().parse(req.body)));
on('post', '/leads/:id/stage', (req, v) => {
  const b = z.object({ stage: Stage, lostReason: Text(500).nullish() }).strict().parse(req.body);
  return leads.moveStage(v, idOf(req), b.stage as SalesStage, b.lostReason);
});
on('post', '/leads/:id/accept', async (req, v) => {
  await acceptLead(v, idOf(req));
  return leads.leadDetail(v, idOf(req));
});
on('post', '/leads/:id/return', async (req, v) => {
  const b = z.object({ reason: z.enum(RETURN_REASONS.map((r) => r.key) as [string, ...string[]]), note: Text(500).nullish() }).strict().parse(req.body);
  await returnLead(v, idOf(req), b.reason, b.note);
});
on('post', '/leads/:id/assign', async (req, v) => {
  requireManager(v);
  const { userId } = z.object({ userId: Uuid.nullable() }).strict().parse(req.body);
  await visibleLead(v, idOf(req));
  await assignLead({ leadId: idOf(req), toId: userId, byId: v.id, reason: 'manual' });
  return leads.leadDetail(v, idOf(req));
});
on('post', '/leads/:id/reveal-phone', (req, v) => leads.revealPhone(v, idOf(req)));
on('post', '/leads/:id/contact', (req, v) => leads.logContact(v, idOf(req), z.object({
  outcome: Outcome, note: Text(2000).nullish(), callBackAt: Iso.nullish(),
}).strict().parse(req.body)));
on('post', '/leads/:id/notes', (req, v) => leads.addNote(v, idOf(req), z.object({ body: Text(2000).min(1) }).strict().parse(req.body).body));
on('get', '/leads/:id/thread', (req, v) => leads.thread(v, idOf(req)));
on('post', '/leads/:id/messages', (req, v) => leads.sendMessage(v, idOf(req), MessageInput.parse(req.body)));
on('post', '/leads/:id/messages/preview', (req, v) => leads.previewMessage(v, idOf(req), MessageInput.parse(req.body)));
on('post', '/leads/:id/messages/sent-by-hand', (req, v) =>
  leads.sentByHand(v, idOf(req), z.object({ text: Text(2000).min(1) }).strict().parse(req.body).text));

// ---- meetings ---------------------------------------------------------------------

const MeetingFields = {
  durationMin: z.number().int().min(5).max(480).optional(),
  address: Text(500).nullish(),
  mapUrl: Url.nullish(),
  joinUrl: Url.nullish(),
  note: Text(2000).nullish(),
  assignedToId: Uuid.nullish(),
};
on('get', '/meetings', (req, v) => meetings.listMeetings(v, z.object({ from: Iso.optional(), to: Iso.optional(), assigned: Assigned }).strip().parse(req.query)));
on('post', '/meetings', (req, v) => meetings.createMeeting(v, z.object({
  leadId: Uuid, mode: Mode, startsAt: Iso, ...MeetingFields,
}).strict().parse(req.body)), 201);
on('patch', '/meetings/:id', (req, v) => meetings.patchMeeting(v, idOf(req), z.object({
  startsAt: Iso.optional(), mode: Mode.optional(), status: z.literal('CANCELLED').optional(), ...MeetingFields,
}).strict().parse(req.body)));
const OutcomeForm = z.object({
  held: z.enum(['held', 'no_show', 'rescheduled', 'cancelled']),
  mode: Mode,
  interest: Temperature,
  nextStep: Text(500).min(1),
  nextStepAt: Iso.nullable(),
  officeSize: z.object({
    advocates: z.number().int().min(0).max(10_000), juniors: z.number().int().min(0).max(10_000), clerks: z.number().int().min(0).max(10_000),
  }).strict(),
  objection: z.string().max(40),
  consentAsked: z.boolean(),
  consentGiven: z.boolean(),
  decisionMakerPresent: z.boolean().optional(),
  courts: z.array(z.enum(['district', 'high_court', 'supreme_court', 'tribunal'])).max(4).optional(),
  practiceArea: Text(120).optional(),
  draftingLanguage: Text(60).optional(),
  firstDocument: Text(200).optional(),
  currentTool: z.enum(['manual', 'word', 'other_software', 'none']).optional(),
  accountCreated: z.boolean().optional(),
  paid: z.boolean().optional(),
  trialRequested: z.boolean().optional(),
  travelKm: z.number().min(0).max(2000).optional(),
  notes: Text(2000).optional(),
}).strict().refine((o) => !o.consentGiven || o.consentAsked, 'Consent can only be given when it was asked');
on('post', '/meetings/:id/outcome', (req, v) => meetings.recordOutcome(v, idOf(req), z.object({
  outcome: OutcomeForm,
  stage: Stage.optional(),
  lostReason: Text(500).nullish(),
  rescheduleTo: Iso.nullish(),
}).strict().parse(req.body)));

// ---- tasks ------------------------------------------------------------------------

on('get', '/tasks', (req, v) => leads.listTasks(v, { open: req.query.open === '1', assigned: Assigned.catch(undefined).parse(req.query.assigned) }));
on('post', '/tasks', (req, v) => leads.createTask(v, z.object({
  leadId: Uuid, title: Text(200).min(1), dueAt: Iso, priority: z.enum(['LOW', 'NORMAL', 'HIGH']).optional(), assignedToId: Uuid.nullish(),
}).strict().parse(req.body)), 201);
on('patch', '/tasks/:id', (req, v) => leads.setTaskDone(v, idOf(req), z.object({ done: z.boolean() }).strict().parse(req.body).done));
