import { Router } from 'express';
import { z } from 'zod';
import { rejectNonUuidParams } from '../middleware/validate';
import { nurtureService } from '../services/nurture.service';

/**
 * WhatsApp nurture, superadmin only (build-docs/features/whatsapp-nurture.md).
 * Mounted at /admin/nurture behind requireAuth + requireSuperadmin in
 * routes/index.ts; this router adds no auth of its own.
 */
export const adminNurtureRouter: Router = Router();
rejectNonUuidParams(adminNurtureRouter, 'id');

const actor = (req: import('express').Request) => ({ id: req.user!.id, email: req.user!.email });

const Track = z.enum(['unpaid', 'paid', 'student']);
const Segment = z.enum(['all', 'solo', 'chambers', 'firm']);
const Day = z.number().int().min(0).max(7);
const Body = z.string().max(1024);
const Template = z.string().max(100).nullable().optional();

adminNurtureRouter.get('/overview', async (_req, res, next) => {
  try { res.json(await nurtureService.overview()); } catch (err) { next(err); }
});

adminNurtureRouter.get('/settings', async (_req, res, next) => {
  try { res.json(await nurtureService.settings()); } catch (err) { next(err); }
});

const SettingsPatch = z.object({
  autoEnroll: z.boolean().optional(),
  autoSend: z.boolean().optional(),
  autoSendNeedsOptIn: z.boolean().optional(),
  approvedForClients: z.boolean().optional(),
}).strict();
adminNurtureRouter.patch('/settings', async (req, res, next) => {
  try { res.json(await nurtureService.updateSettings(SettingsPatch.parse(req.body), actor(req))); } catch (err) { next(err); }
});

const TestBody = z.object({ messageId: z.string().uuid(), phone: z.string().min(8).max(24), channel: z.enum(['manual', 'auto']) }).strict();
adminNurtureRouter.post('/test', async (req, res, next) => {
  try {
    const b = TestBody.parse(req.body);
    res.json(await nurtureService.sendTest(b.messageId, b.phone, b.channel, actor(req)));
  } catch (err) { next(err); }
});

// ---- leads ------------------------------------------------------------------

adminNurtureRouter.get('/leads', async (req, res, next) => {
  try {
    const status = z.enum(['active', 'paused', 'ended', 'all']).catch('all').parse(req.query.status);
    res.json({ items: await nurtureService.listLeads(status) });
  } catch (err) { next(err); }
});

adminNurtureRouter.get('/candidates', async (_req, res, next) => {
  try { res.json({ items: await nurtureService.candidates() }); } catch (err) { next(err); }
});

adminNurtureRouter.post('/leads', async (req, res, next) => {
  try {
    const { userId } = z.object({ userId: z.string().uuid() }).strict().parse(req.body);
    res.status(201).json(await nurtureService.enroll(userId, actor(req)));
  } catch (err) { next(err); }
});

adminNurtureRouter.get('/leads/:id', async (req, res, next) => {
  try { res.json(await nurtureService.leadDetail(req.params.id!)); } catch (err) { next(err); }
});

const LeadPatch = z.object({
  action: z.enum(['pause', 'resume', 'stop', 'restart', 'opt_out', 'opt_in']).optional(),
  note: z.string().max(2000).optional(),
}).strict();
adminNurtureRouter.patch('/leads/:id', async (req, res, next) => {
  try {
    const body = LeadPatch.parse(req.body);
    if (body.action) {
      res.json(await nurtureService.changeStatus(req.params.id!, body.action, actor(req), body.note));
      return;
    }
    if (body.note !== undefined) await nurtureService.setNote(req.params.id!, body.note);
    res.json((await nurtureService.leadDetail(req.params.id!)).lead);
  } catch (err) { next(err); }
});

const SendBody = z.object({ day: Day, channel: z.enum(['manual', 'auto']), resend: z.boolean().optional() }).strict();
adminNurtureRouter.post('/leads/:id/send', async (req, res, next) => {
  try {
    const b = SendBody.parse(req.body);
    res.json(await nurtureService.send(req.params.id!, b.day, b.channel, actor(req), b.resend ?? false));
  } catch (err) { next(err); }
});

adminNurtureRouter.post('/leads/:id/skip', async (req, res, next) => {
  try {
    const { day } = z.object({ day: Day }).strict().parse(req.body);
    await nurtureService.skip(req.params.id!, day, actor(req));
    res.status(204).end();
  } catch (err) { next(err); }
});

// ---- messages ---------------------------------------------------------------

adminNurtureRouter.get('/messages', async (_req, res, next) => {
  try { res.json({ items: await nurtureService.listMessages() }); } catch (err) { next(err); }
});

const CreateMessage = z.object({ track: Track, segment: Segment, day: Day, body: Body, wasiTemplate: Template, active: z.boolean().optional() }).strict();
adminNurtureRouter.post('/messages', async (req, res, next) => {
  try { res.status(201).json(await nurtureService.createMessage(CreateMessage.parse(req.body), actor(req))); } catch (err) { next(err); }
});

const UpdateMessage = z.object({ body: Body.optional(), wasiTemplate: Template, active: z.boolean().optional() }).strict();
adminNurtureRouter.patch('/messages/:id', async (req, res, next) => {
  try { res.json(await nurtureService.updateMessage(req.params.id!, UpdateMessage.parse(req.body), actor(req))); } catch (err) { next(err); }
});

adminNurtureRouter.delete('/messages/:id', async (req, res, next) => {
  try { await nurtureService.deleteMessage(req.params.id!, actor(req)); res.status(204).end(); } catch (err) { next(err); }
});
