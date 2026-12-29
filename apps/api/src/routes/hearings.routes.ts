import { Router } from 'express';
import { z } from 'zod';
import { hearingsService } from '../services/hearings.service';
import { assignmentsService } from '../services/assignments.service';
import { firmIdForUser } from '../services/tenant';
import { validate } from '../middleware/validate';
import { withAudit } from '../middleware/audit';
import { requireFeature } from '../services/permissions.service';

// Same YYYY-MM-DD constraint as DayParams.iso below - keeps malformed date
// strings from ever reaching the `::date` cast in hearings.service.ts, which
// Postgres rejects with an unhandled 500 rather than a 400.
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Expected date in YYYY-MM-DD format').optional();

// Local-date "today", not `.toISOString().slice(0,10)` - that UTC-shifts
// across midnight on Asia/Kolkata (+5:30), the exact bug already fixed in
// hearings.service.ts's week()/month() (see isoOfLocal there). Duplicated
// here rather than exported/shared, since it's three lines and this is the
// only other call site.
function todayIsoLocal(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// Cross-checks `status` against `date` so a hearing can't be saved in a
// self-contradictory state (e.g. status='today' with a date 2 months out) -
// that value then flows unchecked into the calendar UI's status badge and
// the .ics export's "Status:" line. `date` is optional (a hearing can be
// created without one yet), so the check only fires once both fields are
// present; it is not a replacement for deriving status from date entirely,
// just a guard against an obvious mismatch.
function checkStatusDate(
  val: { status: 'today' | 'upcoming' | 'past'; date?: string },
  ctx: z.RefinementCtx,
): void {
  if (!val.date) return;
  const today = todayIsoLocal();
  const isConsistent =
    (val.status === 'today' && val.date === today) ||
    (val.status === 'past' && val.date < today) ||
    (val.status === 'upcoming' && val.date >= today);
  if (!isConsistent) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['status'],
      message: `status '${val.status}' is inconsistent with date ${val.date} (today is ${today})`,
    });
  }
}

const Input = z.object({
  case: z.string().min(1),
  time: z.string().min(1),
  court: z.string().min(1),
  purpose: z.string().min(1),
  status: z.enum(['today', 'upcoming', 'past']).default('upcoming'),
  date: isoDate,
  judge: z.string().optional(),
  caseId: z.string().uuid().optional(),
}).superRefine(checkStatusDate);

// Edit form: same shape as Input. caseId pins the hearing to an exact case
// row (e.g. when editing from a case detail page) - without it, the server
// falls back to a title-match lookup that can silently reattach the hearing
// to the wrong case when two matters share the same title (newest wins).
// All fields required so the row is fully replaced.
const UpdateInput = z.object({
  case: z.string().min(1),
  time: z.string().min(1),
  court: z.string().min(1),
  purpose: z.string().min(1),
  status: z.enum(['today', 'upcoming', 'past']),
  date: isoDate,
  judge: z.string().optional(),
  caseId: z.string().uuid().optional(),
}).superRefine(checkStatusDate);

const WeekQuery = z.object({ start: z.string().optional() });
const MonthQuery = z.object({
  year:  z.coerce.number().int().min(1970).max(2100),
  month: z.coerce.number().int().min(1).max(12),
});
const DayParams = z.object({ iso: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) });
const IdParams = z.object({ id: z.string().uuid() });

export const hearingsRouter: Router = Router();

// Hearings live under the matter feature domain - re-uses matter.view/create
// rather than introducing dedicated hearings.* keys.

hearingsRouter.get('/today', requireFeature('matter.view'), async (req, res, next) => {
  try {
    const firmId = await firmIdForUser(req.user?.id);
    res.json({ items: await hearingsService.listToday(firmId) });
  } catch (err) {
    next(err);
  }
});

hearingsRouter.post(
  '/',
  requireFeature('matter.create'),
  validate({ body: Input }),
  withAudit({ action: 'hearing.create', targetType: 'hearing' }),
  async (req, res, next) => {
    try {
      const firmId = await firmIdForUser(req.user?.id);
      const created = await hearingsService.create(req.body, firmId);
      res.status(201).json(created);
    } catch (err) {
      next(err);
    }
  },
);

hearingsRouter.get('/week', requireFeature('matter.view'), validate({ query: WeekQuery }), async (req, res, next) => {
  try {
    const firmId = await firmIdForUser(req.user?.id);
    const start = typeof req.query['start'] === 'string' ? req.query['start'] as string : undefined;
    res.json(await hearingsService.week(firmId, start));
  } catch (err) {
    next(err);
  }
});

hearingsRouter.get('/month', requireFeature('matter.view'), validate({ query: MonthQuery }), async (req, res, next) => {
  try {
    const firmId = await firmIdForUser(req.user?.id);
    const year = Number(req.query['year']);
    const month = Number(req.query['month']);
    res.json(await hearingsService.month(firmId, year, month));
  } catch (err) {
    next(err);
  }
});

hearingsRouter.get('/day/:iso', requireFeature('matter.view'), validate({ params: DayParams }), async (req, res, next) => {
  try {
    const firmId = await firmIdForUser(req.user?.id);
    const iso = typeof req.params['iso'] === 'string' ? (req.params['iso'] as string) : '';
    res.json({ items: await hearingsService.listForDay(firmId, iso) });
  } catch (err) {
    next(err);
  }
});

// GET /hearings/range?from=YYYY-MM-DD&to=YYYY-MM-DD - the Cause List's
// Today / Upcoming / Past views (max one year).
const RangeQuery = z.object({
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
}).refine((q) => q.from <= q.to && (Date.parse(q.to) - Date.parse(q.from)) <= 366 * 86_400_000, { message: 'Range must be at most a year' });

hearingsRouter.get('/range', requireFeature('matter.view'), validate({ query: RangeQuery }), async (req, res, next) => {
  try {
    const firmId = await firmIdForUser(req.user?.id);
    const { from, to } = req.query as { from: string; to: string };
    res.json({ items: await hearingsService.listRange(firmId, from, to) });
  } catch (err) {
    next(err);
  }
});

hearingsRouter.get('/', requireFeature('matter.view'), async (req, res, next) => {
  try {
    const firmId = await firmIdForUser(req.user?.id);
    res.json({ items: await hearingsService.listUpcoming(firmId) });
  } catch (err) {
    next(err);
  }
});

hearingsRouter.patch(
  '/:id',
  requireFeature('matter.create'),
  validate({ params: IdParams, body: UpdateInput }),
  withAudit({ action: 'hearing.update', targetType: 'hearing' }),
  async (req, res, next) => {
    try {
      const firmId = await firmIdForUser(req.user?.id);
      const id = String(req.params['id']);
      const updated = await hearingsService.update(id, req.body, firmId);
      res.json(updated);
    } catch (err) {
      next(err);
    }
  },
);

// "Adjourned to <date>": marks this hearing adjourned, adds the hearing on the
// new date, moves the case's next date and logs a diary entry on the case.
const AdjournInput = z.object({
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Expected date in YYYY-MM-DD format'),
  reason: z.string().max(500).optional(),
  time: z.string().regex(/^\d{2}:\d{2}$/).optional(),
});

hearingsRouter.post(
  '/:id/adjourn',
  requireFeature('matter.create'),
  validate({ params: IdParams, body: AdjournInput }),
  withAudit({ action: 'hearing.update', targetType: 'hearing' }),
  async (req, res, next) => {
    try {
      const firmId = await firmIdForUser(req.user?.id);
      res.json(await hearingsService.adjourn(String(req.params['id']), req.body, firmId));
    } catch (err) {
      next(err);
    }
  },
);

// Court Mode's "Next date" (code review item 2): records the day's hearing as
// adjourned to the next date, like "Adjourned to" above. Sent by the phone's
// outbox with an Idempotency-Key, possibly days after it was written, so a
// passed next date is still accepted and a repeat changes nothing.
const NextDateInput = z.object({
  caseId: z.string().uuid(),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Expected date in YYYY-MM-DD format'),
  heardOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Expected date in YYYY-MM-DD format'),
  hearingId: z.string().uuid().optional(),
  time: z.string().regex(/^\d{1,2}:\d{2}$/).optional(),
  court: z.string().max(200).optional(),
  purpose: z.string().max(200).optional(),
  note: z.string().max(5000).optional(),
});

hearingsRouter.post(
  '/next-date',
  requireFeature('matter.create'),
  validate({ body: NextDateInput }),
  withAudit({
    action: 'hearing.update',
    targetType: 'hearing',
    targetId: (_req, body) => (body as { hearing?: { id?: string } | null } | undefined)?.hearing?.id
      ?? (body as { next?: { id?: string } | null } | undefined)?.next?.id ?? null,
  }),
  async (req, res, next) => {
    try {
      const firmId = await firmIdForUser(req.user?.id);
      const { caseId, ...input } = req.body as z.infer<typeof NextDateInput>;
      res.json(await hearingsService.recordNextDate(caseId, input, firmId));
    } catch (err) {
      next(err);
    }
  },
);

// Hand a single hearing to a colleague (or clear with userId=null). The
// service enforces who may reassign (firm head, the matter lead, or the
// current assignee), so the route only needs the matter feature gate.
const AssigneeInput = z.object({ userId: z.string().uuid().nullable() });

hearingsRouter.get(
  '/:id/assignee',
  requireFeature('matter.view'),
  validate({ params: IdParams }),
  async (req, res, next) => {
    try {
      const firmId = await firmIdForUser(req.user?.id);
      const id = String(req.params['id']);
      // 0144: a hearing on a case hidden from the user (or no such hearing) is 404.
      if (!(await hearingsService.visibleCaseIdOf(id, firmId))) {
        res.status(404).json({ error: 'Hearing not found' });
        return;
      }
      const assignee = await assignmentsService.getHearingAssignee(id, firmId);
      res.json({ assignee });
    } catch (err) {
      next(err);
    }
  },
);

hearingsRouter.put(
  '/:id/assignee',
  requireFeature('matter.view'),
  validate({ params: IdParams, body: AssigneeInput }),
  withAudit({ action: 'hearing.update', targetType: 'hearing' }),
  async (req, res, next) => {
    try {
      const firmId = await firmIdForUser(req.user?.id);
      const id = String(req.params['id']);
      const actor = { id: req.user!.id, role: req.user!.role, isSuperadmin: req.user!.isSuperadmin };
      const assignee = await assignmentsService.assignHearing({
        hearingId: id, firmId, targetUserId: req.body.userId, actor,
      });
      res.json({ assignee });
    } catch (err) {
      next(err);
    }
  },
);

hearingsRouter.delete(
  '/:id',
  requireFeature('matter.create'),
  validate({ params: IdParams }),
  withAudit({ action: 'hearing.delete', targetType: 'hearing' }),
  async (req, res, next) => {
    try {
      const firmId = await firmIdForUser(req.user?.id);
      const id = String(req.params['id']);
      await hearingsService.remove(id, firmId);
      res.status(204).end();
    } catch (err) {
      next(err);
    }
  },
);
