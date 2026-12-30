import { Router, type Request } from 'express';
import { z } from 'zod';
import { rejectNonUuidParams } from '../middleware/validate';
import { auditService } from '../services/audit.service';
import { STAGE_KEYS } from '../lib/sales/stages';
import type { SalesCallOutcome } from '@lexdraft/types';
import { ACCOUNT_TYPES, SOURCES, TEMPERATURES } from '../lib/sales/rules';
import { flowSettingsSchema } from '../lib/sales/schema';
import { CALL_OUTCOMES } from '../lib/sales/follow-up';
import { CHANNELS } from '../lib/traffic-channel';
import * as pipeline from '../services/sales/pipeline.service';
import * as admin from '../services/sales/admin.service';
import { readSettings } from '../services/sales/messaging';
import { stopRun } from '../services/sales/flows.engine';
import { ensureDefaults } from '../services/sales/defaults';
import { ensureDefaultsV2 } from '../services/sales/defaults-v2';
import { startFlowTestInBackground } from '../services/sales/flow-test';
import { salesAuditTargetType } from '../services/audit-names.service';

/**
 * Sales pipeline, automations and WhatsApp flows, superadmin only
 * (build-docs/features/sales-pipeline.md). Mounted at /admin/sales behind
 * requireAuth + requireSuperadmin in routes/index.ts; no auth of its own.
 */
export const adminSalesRouter: Router = Router();
rejectNonUuidParams(adminSalesRouter, 'id');

type Handler = (req: Request) => Promise<unknown>;
/** The :id path param (a uuid: rejectNonUuidParams checks it first). */
const idOf = (req: Request) => String(req.params.id);
const actor = (req: Request) => ({ id: req.user!.id, email: req.user!.email });
type AuditAction = Parameters<typeof auditService.write>[0]['action'];
const audit = (req: Request, action: AuditAction, targetId?: string, payload?: object) =>
  auditService.write({ actorUserId: req.user!.id, actorEmail: req.user!.email, action, targetType: salesAuditTargetType(action), targetId, payload });

function on(method: 'get' | 'post' | 'patch' | 'delete', path: string, handler: Handler) {
  adminSalesRouter[method](path, async (req, res, next) => {
    try {
      const out = await handler(req);
      if (out === undefined) res.status(204).end(); else res.json(out);
    } catch (err) { next(err); }
  });
}

/** v1 defaults, then the nurture v2 templates and flows (each seeded once). */
const seedDefaults = async () => { await ensureDefaults(); await ensureDefaultsV2(); };

const Phone = z.string().trim().min(8).max(24);
const Money = z.number().min(0).max(10_000_000).nullable();
const LeadInput = z.object({
  name: z.string().trim().min(2).max(120),
  phone: Phone,
  email: z.string().trim().email().max(200).nullish(),
  city: z.string().trim().max(80).nullish(),
  source: z.enum(SOURCES as [string, ...string[]]).optional(),
  accountType: z.enum(ACCOUNT_TYPES as [string, ...string[]]).nullish(),
  temperature: z.enum(TEMPERATURES as [string, ...string[]]).optional(),
  value: Money.optional(),
  assignedToId: z.string().uuid().nullish(),
  note: z.string().max(2000).nullish(),
}).strict();
const LeadPatch = LeadInput.omit({ phone: true }).partial().extend({
  nextFollowUpAt: z.string().datetime().nullish(),
  messageOptIn: z.boolean().optional(),
}).strict();

// ---- meta + settings ----------------------------------------------------------

on('get', '/meta', async () => { await seedDefaults(); return admin.meta(); });
on('get', '/settings', () => readSettings());
on('patch', '/settings', async (req) => {
  const patch = z.object({
    sendMode: z.enum(['simulated', 'live']).optional(),
    // Nurture v2 reply router (whatsapp-nurture-v2.md): off (default) | tasks | replies.
    replyRouter: z.enum(['off', 'tasks', 'replies']).optional(),
  }).strict().refine((p) => p.sendMode !== undefined || p.replyRouter !== undefined, 'Nothing to change').parse(req.body);
  const out = await admin.updateSettings(patch, actor(req));
  await audit(req, 'sales.settings.update', undefined, patch);
  return out;
});

// ---- board + leads ------------------------------------------------------------

on('get', '/board', (req) => pipeline.getBoard({ assignedToId: req.query.mine === '1' ? req.user!.id : null, showInternal: req.query.internal === 'show' }));
const LeadListQuery = z.object({
  q: z.string().max(100).optional(),
  stage: z.union([z.enum(STAGE_KEYS), z.literal('open'), z.literal('all')]).optional(),
  source: z.enum(SOURCES as [string, ...string[]]).optional(),
  channel: z.union([z.enum(CHANNELS as [string, ...string[]]), z.literal('unknown')]).optional(),
  temperature: z.enum(TEMPERATURES as [string, ...string[]]).optional(),
  assigned: z.union([z.string().uuid(), z.literal('me'), z.literal('none')]).optional(),
  followUp: z.enum(['overdue', 'today', 'due', 'none']).optional(),
  optIn: z.enum(['yes', 'no']).optional(),
  /** 'none': the "Leads nobody has contacted" rule (open, over 24 h old, never contacted by a person). */
  contact: z.literal('none').optional(),
  /** 'show': internal / test leads too (hidden by default). */
  internal: z.literal('show').optional(),
  sort: z.enum(['next', 'newest', 'oldest', 'followup', 'name', 'value']).optional(),
  page: z.coerce.number().int().min(1).max(1000).optional(),
  pageSize: z.coerce.number().int().min(1).max(200).optional(),
}).strip();
const MessageInput = z.object({ templateKey: z.string().max(60).nullish(), text: z.string().trim().max(1024).nullish() })
  .refine((v) => !!v.templateKey || !!v.text, 'Choose a template or write a message');

/** The leads list (/admin/sales/leads): filters, and "what to do next" first. */
on('get', '/lead-list', (req) => pipeline.listLeads(LeadListQuery.parse(req.query) as never, req.user!.id));
on('get', '/leads', (req) => pipeline.searchLeads(z.string().max(100).catch('').parse(req.query.q), Number(req.query.limit) || 50));
on('post', '/leads', async (req) => {
  const lead = await pipeline.createLead(LeadInput.parse(req.body) as never, req.user!.id);
  await audit(req, 'sales.lead.create', lead.id, { name: lead.name });
  return lead;
});
on('get', '/leads/:id', (req) => pipeline.leadDetail(idOf(req)));
on('patch', '/leads/:id', async (req) => {
  const patch = LeadPatch.parse(req.body);
  const lead = await pipeline.updateLead(idOf(req), patch as never, req.user!.id);
  await audit(req, 'sales.lead.update', lead.id, { fields: Object.keys(patch) });
  return lead;
});
/** Internal / test lead switch (admin accuracy): left out of every admin number. Audited lead.internal. */
on('patch', '/leads/:id/internal', (req) => {
  const b = z.object({ internal: z.boolean() }).strict().parse(req.body);
  return pipeline.setLeadInternal(idOf(req), b.internal, actor(req));
});
on('delete', '/leads/:id', async (req) => {
  const gone = await pipeline.deleteLead(idOf(req));
  // The lead row is gone: its name in the payload keeps the audit row readable.
  await audit(req, 'sales.lead.delete', idOf(req), { name: gone.name });
});
on('post', '/leads/:id/stage', async (req) => {
  const b = z.object({ stage: z.enum(STAGE_KEYS), lostReason: z.string().max(500).nullish(), dealValue: z.number().positive().nullish() }).strict().parse(req.body);
  const lead = await pipeline.moveStage({ leadId: idOf(req), to: b.stage, actorId: req.user!.id, lostReason: b.lostReason, dealValue: b.dealValue });
  await audit(req, 'sales.stage', lead.id, { stage: b.stage });
  return lead;
});
on('post', '/leads/:id/contact', async (req) => {
  const b = z.object({
    note: z.string().max(2000).default(''),
    outcome: z.enum(Object.keys(CALL_OUTCOMES) as [SalesCallOutcome, ...SalesCallOutcome[]]).optional(),
    nextFollowUpAt: z.string().datetime().nullish(),
  }).parse(req.body ?? {});
  const lead = await pipeline.logContact(idOf(req), b.note, req.user!.id, { outcome: b.outcome, nextFollowUpAt: b.nextFollowUpAt });
  // Review round 5: a logged call is audited too (target type lead, so the lead's name shows).
  await audit(req, 'sales.contact.log', lead.id, { outcome: b.outcome ?? 'spoke', name: lead.name });
  return lead;
});
/** A template or own words filled in for this lead, and whether Send now works (24-hour rule). */
on('post', '/leads/:id/preview', (req) => pipeline.previewMessage(idOf(req), MessageInput.parse(req.body)));
/** Sent from someone's own phone (Open in WhatsApp): logged, nothing is sent. */
on('post', '/leads/:id/sent-by-hand', async (req) => {
  const b = z.object({ body: z.string().trim().min(1).max(2000), templateKey: z.string().max(60).nullish() }).strict().parse(req.body);
  const lead = await pipeline.markSentByHand(idOf(req), b, req.user!.id);
  await audit(req, 'sales.message.send', idOf(req), { template: b.templateKey ?? null, byHand: true });
  return lead;
});
on('post', '/leads/:id/notes', async (req) => {
  await pipeline.addNote(idOf(req), z.object({ note: z.string().trim().min(1).max(2000) }).parse(req.body).note, req.user!.id);
});
on('post', '/leads/:id/messages', async (req) => {
  const b = MessageInput.parse(req.body);
  const out = await pipeline.sendManual(idOf(req), b, req.user!.id);
  await audit(req, 'sales.message.send', idOf(req), { template: b.templateKey ?? null });
  return out;
});
on('post', '/leads/:id/flows', async (req) => {
  const { flowId } = z.object({ flowId: z.string().uuid() }).parse(req.body);
  const out = await admin.startFlowFor(flowId, [idOf(req)], actor(req));
  await audit(req, 'sales.flow.start', flowId, { leads: 1, started: out.started });
  return out;
});

// ---- tasks, notifications, runs -------------------------------------------------

on('get', '/tasks', (req) => pipeline.listTasks({ assignedToId: req.query.mine === '1' ? req.user!.id : null, includeDone: req.query.done === '1' }));
on('patch', '/tasks/:id', async (req) => {
  await pipeline.setTaskDone(idOf(req), z.object({ done: z.boolean() }).strict().parse(req.body).done, req.user!.id);
});
on('get', '/notifications', (req) => admin.listNotifications(req.user!.id));
on('post', '/notifications/read', async (req) => {
  const b = z.object({ ids: z.union([z.array(z.string().uuid()).max(200), z.literal('all')]) }).parse(req.body);
  await admin.markNotificationsRead(req.user!.id, b.ids);
});
on('get', '/runs', (req) => pipeline.listRuns({ flowId: z.string().uuid().optional().catch(undefined).parse(req.query.flowId), limit: 200 }));
on('get', '/runs/:id/steps', (req) => admin.runSteps(idOf(req)));
on('post', '/runs/:id/stop', async (req) => {
  const ok = await stopRun(idOf(req), `Stopped by ${req.user!.email}`);
  await audit(req, 'sales.flow.stop', idOf(req));
  return { stopped: ok };
});

// ---- automations ------------------------------------------------------------------

on('get', '/automations', async () => { await seedDefaults(); return admin.listRules(); });
on('post', '/automations', async (req) => {
  const rule = await admin.createRule(z.record(z.unknown()).parse(req.body));
  await audit(req, 'sales.rule.create', rule.id, { name: rule.name });
  return rule;
});
on('get', '/automations/:id/reach', async (req) => ({ leads: await admin.ruleReach(idOf(req)) }));
on('patch', '/automations/:id', async (req) => {
  const patch = z.record(z.unknown()).parse(req.body);
  const rule = await admin.updateRule(idOf(req), patch);
  await audit(req, 'sales.rule.update', rule.id, { fields: Object.keys(patch), active: rule.active });
  return rule;
});
on('delete', '/automations/:id', async (req) => {
  await admin.deleteRule(idOf(req));
  await audit(req, 'sales.rule.delete', idOf(req));
});

// ---- templates --------------------------------------------------------------------

const TemplateButton = z.discriminatedUnion('type', [
  z.object({ type: z.literal('QUICK_REPLY'), text: z.string().trim().min(1).max(25) }).strict(),
  z.object({ type: z.literal('URL'), text: z.string().trim().min(1).max(25), url: z.string().trim().url().max(2000) }).strict(),
  z.object({ type: z.literal('PHONE_NUMBER'), text: z.string().trim().min(1).max(25), phone: z.string().trim().min(8).max(20) }).strict(),
]);
const TemplateInput = z.object({
  key: z.string().trim().min(1).max(60),
  name: z.string().trim().min(2).max(120),
  body: z.string().max(1024),
  wasiTemplate: z.string().trim().max(100).nullish(),
  active: z.boolean().optional(),
  // Nurture v2: what Meta needs to review it (validated again in admin.service).
  category: z.enum(['MARKETING', 'UTILITY']).nullish(),
  footer: z.string().max(60).nullish(),
  buttons: z.array(TemplateButton).max(10).optional(),
  samples: z.record(z.string().regex(/^\w{1,40}$/), z.string().max(200)).optional(),
}).strict();

on('get', '/templates', async () => { await seedDefaults(); return admin.listTemplates(); });
on('get', '/wasi-templates', () => admin.wasiTemplates());
on('post', '/templates', async (req) => {
  const t = await admin.createTemplate(TemplateInput.parse(req.body));
  await audit(req, 'sales.template.create', t.id, { key: t.key });
  return t;
});
on('patch', '/templates/:id', async (req) => {
  const patch = TemplateInput.omit({ key: true }).partial().strict().parse(req.body);
  const t = await admin.updateTemplate(idOf(req), patch);
  await audit(req, 'sales.template.update', t.id, { fields: Object.keys(patch) });
  return t;
});
on('delete', '/templates/:id', async (req) => {
  await admin.deleteTemplate(idOf(req));
  await audit(req, 'sales.template.delete', idOf(req));
});
on('post', '/templates/:id/submit-approval', async (req) => {
  const { force } = z.object({ force: z.boolean().default(false) }).strict().parse(req.body ?? {});
  const t = await admin.submitTemplateForApproval(idOf(req), { force });
  await audit(req, 'sales.template.submit', t.id, { key: t.key, wasiTemplate: t.wasiTemplate, status: t.wasiStatus, category: t.wasiCategory, force, linked: t.linked, warnings: t.warnings });
  return t;
});
on('get', '/templates/:id/approval-status', (req) => admin.refreshApprovalStatus(idOf(req)));
on('post', '/templates/:id/test', async (req) => {
  const b = z.object({ phone: Phone, asWasiTemplate: z.boolean().default(false) }).strict().parse(req.body);
  const out = await admin.testTemplate(idOf(req), b.phone, b.asWasiTemplate, actor(req));
  await audit(req, 'sales.template.test', idOf(req), { asWasiTemplate: b.asWasiTemplate });
  return out;
});

// ---- flows ------------------------------------------------------------------------

const FlowInput = z.object({
  name: z.string().trim().min(3).max(100),
  description: z.string().trim().max(300).nullish(),
  graph: z.unknown().optional(),
  // The engine's own schema (stopStages + the nurture v2 fields), so a bad value is a clean 400.
  settings: flowSettingsSchema.partial().optional(),
  active: z.boolean().optional(),
}).strict();

on('get', '/flows', async () => { await seedDefaults(); return admin.listFlows(); });
on('post', '/flows', async (req) => {
  const f = await admin.createFlow(FlowInput.parse(req.body) as never);
  await audit(req, 'sales.flow.create', f.id, { name: f.name });
  return f;
});
on('get', '/flows/:id', (req) => admin.getFlow(idOf(req)));
on('get', '/flows/:id/problems', async (req) => ({ problems: await admin.flowProblemsFor(idOf(req)) }));
on('patch', '/flows/:id', async (req) => {
  const patch = FlowInput.partial().parse(req.body);
  const f = await admin.updateFlow(idOf(req), patch as never);
  await audit(req, 'sales.flow.update', f.id, { fields: Object.keys(patch), active: f.active });
  return f;
});
on('delete', '/flows/:id', async (req) => {
  await admin.deleteFlow(idOf(req));
  await audit(req, 'sales.flow.delete', idOf(req));
});
// "Test on my phone": the whole flow on the admin's own number, now (services/sales/flow-test.ts).
const FlowTestInput = z.object({
  phone: Phone,
  // The admin confirms the number is theirs: their yes to tips is recorded for it.
  ownNumber: z.literal(true),
  facts: z.object({
    accountType: z.enum(['advocate', 'chambers', 'firm', 'student']).nullish(),
    channel: z.enum(CHANNELS as [string, ...string[]]).nullish(),
    topic: z.string().trim().max(40).nullish(),
    hasDemo: z.boolean().optional(),
    drafts: z.number().int().min(0).max(1000).optional(),
    draftsSincePaid: z.number().int().min(0).max(1000).optional(),
  }).strict().optional(),
  replyWaitSeconds: z.number().int().min(0).max(300).optional(),
}).strict();
on('post', '/flows/:id/test-run', async (req) => {
  const b = FlowTestInput.parse(req.body);
  const out = await startFlowTestInBackground(idOf(req), { phone: b.phone, facts: b.facts as never, replyWaitSeconds: b.replyWaitSeconds }, actor(req));
  await audit(req, 'sales.flow.test', idOf(req), { leadCode: out.leadCode, leadCreated: out.leadCreated, runId: out.runId });
  return out;
});
on('post', '/flows/:id/start', async (req) => {
  const { leadIds } = z.object({ leadIds: z.array(z.string().uuid()).min(1).max(500) }).parse(req.body);
  const out = await admin.startFlowFor(idOf(req), leadIds, actor(req));
  await audit(req, 'sales.flow.start', idOf(req), { leads: leadIds.length, started: out.started });
  return out;
});
