import { salesHooks } from './sales/pipeline.service';
import { db } from '../db/client';
import { logger } from '../logger';
import { ConflictError, NotFoundError } from '../lib/errors';
import { internalDemo, internalDemoReason } from '../lib/internal-accounts';
import { auditService } from './audit.service';
import { demoActionReason, type DemoActionReason } from '../lib/demo-action';

/**
 * demo-requests.service — public capture of "show me the product" submissions
 * from the landing page. Sibling of firm-enquiries.service: same shape, but
 * separates contact vs schedule intent so sales can route the queue.
 */

export type DemoType = 'contact' | 'schedule';
// 'missed': a booked call nobody answered (nurture v2: fires DEMO_MISSED, migration 0146 frees the slot).
export const DEMO_STATUSES = ['new', 'contacted', 'demoed', 'won', 'lost', 'missed'] as const;
export type DemoStatus = (typeof DEMO_STATUSES)[number];

/** One row of the admin "Demo requests" list. */
export interface DemoRequestAdminRow {
  id: string;
  submittedAt: string;
  name: string;
  email: string;
  firmName: string | null;
  phone: string | null;
  preferredTime: string | null;
  message: string | null;
  demoType: DemoType;
  status: DemoStatus;
  scheduledAt: string | null;
  city: string | null;
  practiceSize: string | null;
  isAdvocate: boolean | null;
  phoneVerified: boolean;
  meetUrl: string | null;
  /** Internal / test booking (lib/internal-accounts internalDemo): marked by hand or a company / test address. */
  internal: boolean;
  /** Marked by hand (demo_requests.internal); false when only the rule makes it internal. */
  internalMarked: boolean;
  /** 'marked' | 'company_email' | 'test_list' | 'account', null when not internal. */
  internalReason: string | null;
  /** Review round 5 (lib/demo-action): the time passed with no outcome, or not scheduled after 24 h.
   *  The Overview "Demos needing action" rule; null for internal rows. */
  needsAction: DemoActionReason | null;
}

interface AdminRow {
  id: string;
  submitted_at: string | Date;
  name: string;
  email: string;
  firm_name: string | null;
  phone: string | null;
  preferred_time: string | null;
  message: string | null;
  demo_type: DemoType;
  status: DemoStatus;
  scheduled_at: string | Date | null;
  city: string | null;
  practice_size: string | null;
  is_advocate: boolean | null;
  phone_verified: boolean;
  meet_url: string | null;
  internal?: boolean;
  internal_marked?: boolean;
  internal_reason?: string | null;
}

const iso = (d: string | Date | null) => (d instanceof Date ? d.toISOString() : d);

function fromAdminRow(r: AdminRow, now = new Date()): DemoRequestAdminRow {
  return {
    id: r.id,
    submittedAt: r.submitted_at instanceof Date ? r.submitted_at.toISOString() : r.submitted_at,
    name: r.name,
    email: r.email,
    firmName: r.firm_name,
    phone: r.phone,
    preferredTime: r.preferred_time,
    message: r.message,
    demoType: r.demo_type,
    status: r.status,
    scheduledAt: iso(r.scheduled_at),
    city: r.city,
    practiceSize: r.practice_size,
    isAdvocate: r.is_advocate,
    phoneVerified: r.phone_verified,
    meetUrl: r.meet_url,
    internal: !!r.internal,
    internalMarked: !!r.internal_marked,
    internalReason: r.internal_reason ?? null,
    needsAction: demoActionReason({ scheduledAt: r.scheduled_at, submittedAt: r.submitted_at, status: r.status, internal: !!r.internal }, now),
  };
}

/** The admin list columns, on `demo_requests d`. */
const adminColumns = (sql: NonNullable<ReturnType<typeof db>>) => sql`
  d.id, d.submitted_at, d.name, d.email, d.firm_name, d.phone,
  d.preferred_time, d.message, d.demo_type, d.status,
  d.scheduled_at, d.city, d.practice_size, d.is_advocate, d.phone_verified, d.meet_url,
  ${internalDemo(sql, 'd')} as internal, coalesce(d.internal, false) as internal_marked, ${internalDemoReason(sql, 'd')} as internal_reason`;

export interface DemoRequestInput {
  name: string;
  email: string;
  firmName?: string;
  phone?: string;
  preferredTime?: string;
  message?: string;
  demoType: DemoType;
  /** Booked call (DifAi's own demo form, 2026-12-27). */
  scheduledAt?: Date;
  city?: string;
  practiceSize?: string;
  isAdvocate?: boolean;
  phoneVerified?: boolean;
  meetUrl?: string | null;
}

export interface DemoRequestRecord {
  id: string;
  submittedAt: string;
  name: string;
  email: string;
  demoType: DemoType;
}

interface Row {
  id: string;
  submitted_at: string | Date;
  name: string;
  email: string;
  demo_type: DemoType;
}

function fromRow(r: Row): DemoRequestRecord {
  const t = r.submitted_at instanceof Date ? r.submitted_at.toISOString() : r.submitted_at;
  return {
    id: r.id,
    submittedAt: t,
    name: r.name,
    email: r.email,
    demoType: r.demo_type,
  };
}

export const demoRequestsService = {
  async create(
    input: DemoRequestInput,
    meta: { ipAddress?: string | null; userAgent?: string | null },
  ): Promise<DemoRequestRecord> {
    const sql = db();
    if (!sql) {
      // Same policy as firm-enquiries: never silently drop a public submission
      // — there is no second chance to capture the prospect.
      throw new Error(
        'Demo requests require a configured DATABASE_URL — refusing to drop the submission silently.',
      );
    }
    const rows = await sql<Row[]>`
      insert into demo_requests (
        ip_address, user_agent,
        name, email, firm_name, phone,
        preferred_time, message, demo_type,
        scheduled_at, city, practice_size, is_advocate, phone_verified, meet_url
      ) values (
        ${meta.ipAddress ?? null}::inet, ${meta.userAgent ?? null},
        ${input.name}, ${input.email.toLowerCase()},
        ${input.firmName ?? null}, ${input.phone ?? null},
        ${input.preferredTime ?? null}, ${input.message ?? null},
        ${input.demoType},
        ${input.scheduledAt ?? null}, ${input.city ?? null}, ${input.practiceSize ?? null},
        ${input.isAdvocate ?? null}, ${input.phoneVerified ?? false}, ${input.meetUrl ?? null}
      )
      returning id, submitted_at, name, email, demo_type
    `;
    const created = fromRow(rows[0]!);
    logger.info(
      { demoRequestId: created.id, demoType: created.demoType, email: created.email },
      'demo request captured',
    );
    return created;
  },

  /** Newest first, for the admin "Demo requests" page. */
  async list(limit = 200): Promise<DemoRequestAdminRow[]> {
    const sql = db();
    if (!sql) return [];
    const rows = await sql<AdminRow[]>`
      select ${adminColumns(sql)}
        from demo_requests d
       order by d.submitted_at desc
       limit ${limit}
    `;
    const now = new Date();
    return rows.map((r) => fromAdminRow(r, now));
  },

  /** Mark / unmark a booking "Internal / test": left out of every admin number.
   *  Superadmin only; audited demo.internal with the value before. */
  async setInternal(id: string, internal: boolean, actor: { id: string; email: string }): Promise<DemoRequestAdminRow> {
    const sql = db();
    if (!sql) throw new Error('DATABASE_URL not configured');
    const [before] = await sql<{ internal: boolean }[]>`select coalesce(internal, false) as internal from demo_requests where id = ${id}::uuid`;
    if (!before) throw new NotFoundError('Demo request not found');
    await sql`update demo_requests set internal = ${internal}, internal_marked_by = ${actor.id}::uuid, internal_marked_at = now() where id = ${id}::uuid`;
    await auditService.write({
      actorUserId: actor.id, actorEmail: actor.email, action: 'demo.internal', targetType: 'demo_request', targetId: id,
      payload: { internal, before: before.internal },
    });
    const [row] = await sql<AdminRow[]>`select ${adminColumns(sql)} from demo_requests d where d.id = ${id}::uuid`;
    return fromAdminRow(row!);
  },

  /** Sales moves a request along: new -> contacted -> demoed -> won | lost. `actor`: the person
   *  (audited `demo.status` with the status before; contacted / done / won by a person counts as
   *  contact on the linked lead, lib/sales/person-contact). */
  async setStatus(id: string, status: DemoStatus, actor: { id: string; email: string } | null = null): Promise<DemoRequestAdminRow> {
    const sql = db();
    if (!sql) throw new Error('DATABASE_URL not configured');
    const [before] = await sql<{ status: DemoStatus }[]>`select status from demo_requests where id = ${id}::uuid`;
    const rows = await sql<AdminRow[]>`
      with u as (update demo_requests set status = ${status} where id = ${id}::uuid returning *)
      select ${adminColumns(sql)} from u d
    `.catch((err: { code?: string }) => {
      // Re-opening a 'lost' booking whose time someone else has since taken.
      if (err?.code === '23505') throw new ConflictError('Someone else has booked that time since. Leave this one as Lost.');
      throw err;
    });
    if (!rows[0]) throw new NotFoundError('Demo request not found');
    if (actor) {
      await auditService.write({
        actorUserId: actor.id, actorEmail: actor.email, action: 'demo.status', targetType: 'demo_request', targetId: id,
        payload: { status, before: before?.status ?? null, name: rows[0].name },
      });
    }
    salesHooks.demoStatus(id, status, actor?.id ?? null); // Demo done / Contacted / Missed on the lead (sales-pipeline.md)
    return fromAdminRow(rows[0]);
  },
};
