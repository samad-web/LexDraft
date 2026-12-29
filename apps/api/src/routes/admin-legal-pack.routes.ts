/**
 * Terms + Privacy PDF emails (build-docs/features/legal-pack-email.md).
 * Superadmin only. Mounted at /admin/legal-pack behind requireAuth +
 * requireSuperadmin in routes/index.ts; the router checks again itself so it
 * can never be mounted open by mistake.
 *
 *   GET  /sends[?firmId=]   latest 200 sends (one firm's, with its owner)
 *   POST /resend {userId}   send it again now (audited; outside once-per-version)
 */
import { Router } from 'express';
import { z } from 'zod';
import type { AdminLegalPackResendResponse, AdminLegalPackSend, AdminLegalPackSends } from '@lexdraft/types';
import { NotFoundError } from '../lib/errors';
import { TERMS_VERSION } from '../lib/legal';
import { requireSuperadmin } from '../middleware/auth';
import { auditService } from '../services/audit.service';
import { legalPackEmailService, loadLegalDocument, type LegalPackSendRow } from '../services/legal-pack-email.service';

export const adminLegalPackRouter: Router = Router();
adminLegalPackRouter.use(requireSuperadmin);

const SendsQuery = z.object({ firmId: z.string().uuid().optional() }).strict();
const ResendBody = z.object({ userId: z.string().uuid() }).strict();

const iso = (d: Date | null) => (d ? new Date(d).toISOString() : null);
const toDto = (r: LegalPackSendRow): AdminLegalPackSend => ({
  id: r.id, userId: r.user_id, firmId: r.firm_id, firmName: r.firm_name, email: r.email, version: r.legal_version,
  reason: r.reason, status: r.status, error: r.error, createdAt: iso(r.created_at)!, sentAt: iso(r.sent_at),
});

adminLegalPackRouter.get('/sends', async (req, res, next) => {
  try {
    const q = SendsQuery.parse(req.query);
    const [items, doc, owner] = await Promise.all([
      legalPackEmailService.list({ firmId: q.firmId ?? null, limit: 200 }),
      loadLegalDocument(),
      q.firmId ? legalPackEmailService.owner(q.firmId) : Promise.resolve(null),
    ]);
    const body: AdminLegalPackSends = {
      currentVersion: TERMS_VERSION,
      document: doc.ok
        ? { ready: true, version: doc.version, effective: doc.effective, error: null }
        : { ready: false, version: doc.version, effective: null, error: doc.error },
      owner: owner ? { userId: owner.user_id, email: owner.email, name: owner.name } : null,
      items: items.map(toDto),
    };
    res.set('Cache-Control', 'no-store');
    res.json(body);
  } catch (err) { next(err); }
});

adminLegalPackRouter.post('/resend', async (req, res, next) => {
  try {
    const { userId } = ResendBody.parse(req.body);
    const out = await legalPackEmailService.resend(userId);
    if (!out) throw new NotFoundError('User not found');
    const status = out.status === 'sent' || out.status === 'failed' || out.status === 'skipped' ? out.status : 'skipped';
    const row = out.id ? await legalPackEmailService.get(out.id) : null;
    await auditService.write({
      actorUserId: req.user!.id, actorEmail: req.user!.email, action: 'legal_pack.resend', targetType: 'user', targetId: userId,
      payload: { status, error: out.error, version: TERMS_VERSION, firmId: row?.firm_id ?? null, email: row?.email ?? null, sendId: out.id },
    });
    const body: AdminLegalPackResendResponse = { status, error: out.error, send: row ? toDto(row) : null };
    res.json(body);
  } catch (err) { next(err); }
});
