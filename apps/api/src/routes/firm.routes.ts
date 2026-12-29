import { Router } from 'express';
import { z } from 'zod';
import { firmService } from '../services/firm.service';
import { firmAdminService } from '../services/firm-admin.service';
import { assignmentsService } from '../services/assignments.service';
import { auditService } from '../services/audit.service';
import { firmIdForUser } from '../services/tenant';
import { requireFeature, userCan } from '../services/permissions.service';
import { caseVisibilitySettings } from '../services/case-people.service';
import { withAudit } from '../middleware/audit';
import { firmStageAdmin } from '../services/case-pipeline.service';
import { validate, idParam } from '../middleware/validate';
import { requireMemberAdmin } from '../middleware/requireMemberAdmin';
import { db } from '../db/client';
import { NotFoundError } from '../lib/errors';
import { MUNSHI_ROLES } from '../lib/plans';
import { teamWorkload } from '../services/team-work.service';

export const firmRouter: Router = Router();

// Firm overview surface: gated on `firm.dashboard.view`. Per the dashboard
// spec (WORKFLOW_DASHBOARDS.md §3) only Firm-plan users land here; Practice-
// plan Group Leads can also see it; Solo never.
firmRouter.get('/dashboard', requireFeature('firm.dashboard.view'), async (req, res, next) => {
  try {
    res.json(await firmService.dashboard(req.user?.id));
  } catch (err) {
    next(err);
  }
});

// ---- /firm/teammates ------------------------------------------------------
// Lightweight roster of active firm members, for assignment / handover
// pickers. Unlike /firm/users (admin-gated) this is open to any active-plan
// member, since an ordinary advocate needs it to hand off their own matter or
// hearing to a colleague. Returns minimal fields only (id, name, email, role).
firmRouter.get('/teammates', async (req, res, next) => {
  try {
    const firmId = await firmIdForUser(req.user?.id);
    res.json({ items: await assignmentsService.listTeammates(firmId) });
  } catch (err) {
    next(err);
  }
});

// ---- /firm/case-visibility (migration 0144) -------------------------------
// "Advocates see only their own cases". Anyone in the firm can read it (the
// web app explains why a case list is short); only admins change it.
const CaseVisibilityInput = z.object({ ownCasesOnly: z.boolean() });

firmRouter.get('/case-visibility', async (req, res, next) => {
  try {
    const firmId = await firmIdForUser(req.user?.id);
    const [setting, canManage] = await Promise.all([
      caseVisibilitySettings.get(firmId),
      userCan(req.user!.id, 'matter.private'),
    ]);
    res.json({ ...setting, canManage });
  } catch (err) {
    next(err);
  }
});

firmRouter.put(
  '/case-visibility',
  requireFeature('matter.private'),
  validate({ body: CaseVisibilityInput }),
  withAudit({ action: 'firm.case_visibility.set', targetType: 'firm', targetId: () => null }),
  async (req, res, next) => {
    try {
      const firmId = await firmIdForUser(req.user?.id);
      res.json({ ...(await caseVisibilitySettings.set(firmId, req.body.ownCasesOnly)), canManage: true });
    } catch (err) {
      next(err);
    }
  },
);

// ---- /firm/team (team-work.md) -------------------------------------------
// Each active member's live workload for the Team page: lead cases, hearings
// this week, open and overdue tasks. Anyone who can see the member list.
firmRouter.get('/team', requireFeature('firm.members.view'), async (req, res, next) => {
  try {
    const firmId = await firmIdForUser(req.user?.id);
    res.json({ items: firmId ? await teamWorkload(firmId) : [] });
  } catch (err) {
    next(err);
  }
});

// ---- /firm/users (spec §9, §7.2) -----------------------------------------
// Gated on the `admin.users` feature, which the resolver only grants when the
// caller's plan and role both include it (Firm Admin role + Practice/Firm plan).

firmRouter.get('/users', requireFeature('admin.users'), async (req, res, next) => {
  try {
    res.json({ items: await firmAdminService.listUsers(req.user!.id) });
  } catch (err) { next(err); }
});

// POST /firm/users (direct account creation) removed 2026-11-18 (team-join.md):
// those accounts had a hidden random password and Google was refused, so the
// member could never sign in. Members join through an invitation.

const FirmUpdateUser = z.object({
  roleId: z.string().uuid().optional(),
  practiceGroupId: z.string().uuid().nullable().optional(),
  status: z.enum(['active', 'suspended', 'deactivated']).optional(),
});

firmRouter.patch('/users/:id', requireFeature('admin.users'), async (req, res, next) => {
  try {
    const body = FirmUpdateUser.parse(req.body);
    const targetId = String(req.params.id ?? '');
    const result = await firmAdminService.updateUser(
      req.user!.id,
      targetId,
      body,
      { id: req.user!.id, email: req.user!.email },
    );
    res.json(result);
  } catch (err) { next(err); }
});

// ---- /firm/munshi ---------------------------------------------------------
// Munshi (clerk) members: list, remove, re-activate. Open to member admins and
// to a Solo-plan owner (features/solo-munshi.md). Re-activation is seat-checked
// in firmAdminService.updateUser.
firmRouter.get('/munshi', requireMemberAdmin, async (req, res, next) => {
  try {
    const sql = db();
    const firmId = await firmIdForUser(req.user?.id);
    if (!sql || !firmId) { res.json({ items: [] }); return; }
    const items = await sql<Array<{ id: string; name: string; email: string; status: string }>>`
      select id, name, email, status from users
      where firm_id = ${firmId}::uuid and role = any(${MUNSHI_ROLES as string[]}) and status <> 'deactivated'
      order by created_at`;
    res.json({ items });
  } catch (err) { next(err); }
});

const MunshiStatus = z.object({ status: z.enum(['active', 'deactivated']) }).strict();

firmRouter.patch('/munshi/:id', requireMemberAdmin, async (req, res, next) => {
  try {
    const body = MunshiStatus.parse(req.body);
    const sql = db();
    const firmId = await firmIdForUser(req.user?.id);
    const targetId = String(req.params.id ?? '');
    if (!/^[0-9a-f-]{36}$/i.test(targetId)) throw new NotFoundError('Munshi not found');
    const [t] = sql && firmId
      ? await sql<{ role: string | null }[]>`select role from users where id = ${targetId}::uuid and firm_id = ${firmId}::uuid limit 1`
      : [];
    if (!t || !MUNSHI_ROLES.includes(t.role ?? '')) throw new NotFoundError('Munshi not found');
    const result = await firmAdminService.updateUser(req.user!.id, targetId, { status: body.status }, { id: req.user!.id, email: req.user!.email });
    res.json(result);
  } catch (err) { next(err); }
});

// ---- /firm/roles --------------------------------------------------------
// Read-only in Phase 1 - surfaces the seeded system roles + counts.
firmRouter.get('/roles', requireFeature('admin.users'), async (req, res, next) => {
  try {
    res.json({ items: await firmAdminService.listAvailableRoles(req.user!.id) });
  } catch (err) { next(err); }
});

// ---- /firm/practice-groups ----------------------------------------------
// Read-only in Phase 1.
firmRouter.get('/practice-groups', requireFeature('admin.users'), async (req, res, next) => {
  try {
    res.json({ items: await firmAdminService.listPracticeGroups(req.user!.id) });
  } catch (err) { next(err); }
});

// ---- /firm/case-stages --------------------------------------------------
// Per-firm custom case-pipeline stages. Folded into the snapshot returned by
// GET /api/cases/:id so the matter-detail stepper renders them inline. Lives
// on the firm router because management is a firm-admin concern, not a
// per-matter action.
const PipelineKindEnum = z.enum(['civil', 'criminal', 'consumer', 'writ', 'default', 'all']);
const CreateStageBody = z.object({
  kind: PipelineKindEnum,
  stageName: z.string().min(1).max(60),
  position: z.number().int().min(0).max(10000).optional(),
});

firmRouter.get('/case-stages', requireFeature('matter.view'), async (req, res, next) => {
  try {
    const firmId = await firmIdForUser(req.user?.id);
    if (!firmId) { res.json({ items: [] }); return; }
    res.json({ items: await firmStageAdmin.list(firmId) });
  } catch (err) { next(err); }
});

firmRouter.post(
  '/case-stages',
  requireFeature('admin.users'),
  validate({ body: CreateStageBody }),
  async (req, res, next) => {
    try {
      const firmId = await firmIdForUser(req.user?.id);
      if (!firmId) { res.status(422).json({ error: 'No firm attached' }); return; }
      const body = req.body as z.infer<typeof CreateStageBody>;
      const created = await firmStageAdmin.create({
        firmId,
        kind: body.kind,
        stageName: body.stageName,
        ...(body.position !== undefined ? { position: body.position } : {}),
        createdBy: req.user?.id ?? null,
      });
      res.status(201).json(created);
    } catch (err) { next(err); }
  },
);

firmRouter.delete(
  '/case-stages/:id',
  requireFeature('admin.users'),
  validate({ params: idParam }),
  async (req, res, next) => {
    try {
      const firmId = await firmIdForUser(req.user?.id);
      if (!firmId) { res.status(422).json({ error: 'No firm attached' }); return; }
      const removed = await firmStageAdmin.remove(firmId, String(req.params.id ?? ''));
      if (!removed) { res.status(404).json({ error: 'Stage not found' }); return; }
      res.status(204).end();
    } catch (err) { next(err); }
  },
);

// ---- /firm/audit --------------------------------------------------------
// Tenant-scoped slice of the platform audit log. Filters to entries authored
// by users in the caller's firm + entries whose direct target is the firm.
firmRouter.get('/audit', requireFeature('admin.audit'), async (req, res, next) => {
  try {
    const firmId = await firmIdForUser(req.user?.id);
    if (!firmId) { res.json({ items: [] }); return; }
    const limit = req.query.limit ? Number(req.query.limit) : 100;
    const items = await auditService.listForFirm(firmId, { limit });
    res.json({ items });
  } catch (err) { next(err); }
});
