import { Router, type Request } from 'express';
import { z } from 'zod';
import { rejectNonUuidParams } from '../middleware/validate';
import * as staff from '../services/sales-team/staff.service';

/**
 * Owner-only sales staff management (build-docs/features/sales-team.md):
 * add, invite, edit, pause, remove sales staff, and the team settings
 * (round-robin, accept minutes). Mounted at /api/admin/sales-team behind
 * requireAuth + requireSuperadmin (routes/index.ts).
 *
 *   GET    /staff[?all=1]           SalesStaffMember[] (removed people only with all=1)
 *   POST   /staff                   SalesStaffInput -> SalesStaffMember + invite; 409 email_in_use
 *   PATCH  /staff/:id               SalesStaffPatch
 *   POST   /staff/:id/invite        new link (older links stop working), email again
 *   POST   /staff/:id/pause | resume
 *   GET    /staff/:id/removal       where the open work would go (nothing changes)
 *   DELETE /staff/:id               SalesStaffRemoval
 *   GET|PUT /settings               SalesTeamSettings
 *
 * Contract: packages/types/src/sales-team.ts.
 */
export const adminSalesTeamRouter: Router = Router();
rejectNonUuidParams(adminSalesTeamRouter, 'id');

const actor = (req: Request): staff.StaffActor => ({ id: req.user!.id, email: req.user!.email });
const idOf = (req: Request) => String(req.params.id);

const Role = z.enum(['rep', 'manager']);
const Text = (max: number) => z.string().trim().max(max);
const Languages = z.array(z.string().trim().min(2).max(12)).max(10);
const StaffInput = z.object({
  name: Text(120).pipe(z.string().min(2, 'Enter the name')),
  email: z.string().trim().email('Enter a valid email').max(254),
  role: Role,
  phone: Text(24).nullish(),
  city: Text(80).nullish(),
  languages: Languages.optional(),
}).strict();
const StaffPatch = z.object({
  name: Text(120).pipe(z.string().min(2, 'Enter the name')).optional(),
  role: Role.optional(),
  phone: Text(24).nullish(),
  city: Text(80).nullish(),
  languages: Languages.optional(),
  available: z.boolean().optional(),
}).strict();
const Settings = z.object({
  roundRobin: z.boolean().optional(),
  acceptMinutes: z.number().int().min(5).max(60).optional(),
  matchCityLanguage: z.boolean().optional(),
  morningEmail: z.boolean().optional(),
}).strict();

type Handler = (req: Request) => Promise<unknown>;
function on(method: 'get' | 'post' | 'patch' | 'put' | 'delete', path: string, handler: Handler, status = 200) {
  adminSalesTeamRouter[method](path, async (req, res, next) => {
    try {
      res.status(status).json(await handler(req));
    } catch (err) { next(err); }
  });
}

on('get', '/staff', (req) => staff.listStaff({ all: req.query.all === '1' || req.query.all === 'true' }));
on('post', '/staff', (req) => staff.createStaff(StaffInput.parse(req.body), actor(req)), 201);
on('get', '/staff/:id', (req) => staff.getStaff(idOf(req)));
on('patch', '/staff/:id', (req) => staff.updateStaff(idOf(req), StaffPatch.parse(req.body), actor(req)));
on('post', '/staff/:id/invite', (req) => staff.resendInvite(idOf(req), actor(req)));
on('post', '/staff/:id/pause', (req) => staff.pauseStaff(idOf(req), actor(req)));
on('post', '/staff/:id/resume', (req) => staff.resumeStaff(idOf(req), actor(req)));
on('get', '/staff/:id/removal', (req) => staff.removalPreview(idOf(req)));
on('delete', '/staff/:id', (req) => staff.removeStaff(idOf(req), actor(req)));
on('get', '/settings', () => staff.readTeamSettings());
on('put', '/settings', (req) => staff.writeTeamSettings(Settings.parse(req.body), actor(req)));
