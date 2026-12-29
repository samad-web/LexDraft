import { salesHooks } from './sales/pipeline.service';
import { db } from '../db/client';
import { logger } from '../logger';
import { ConflictError, NotFoundError } from '../lib/errors';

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
}

const iso = (d: string | Date | null) => (d instanceof Date ? d.toISOString() : d);

function fromAdminRow(r: AdminRow): DemoRequestAdminRow {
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
  };
}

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
      select id, submitted_at, name, email, firm_name, phone,
             preferred_time, message, demo_type, status,
             scheduled_at, city, practice_size, is_advocate, phone_verified, meet_url
        from demo_requests
       order by submitted_at desc
       limit ${limit}
    `;
    return rows.map(fromAdminRow);
  },

  /** Sales moves a request along: new -> contacted -> demoed -> won | lost. */
  async setStatus(id: string, status: DemoStatus): Promise<DemoRequestAdminRow> {
    const sql = db();
    if (!sql) throw new Error('DATABASE_URL not configured');
    const rows = await sql<AdminRow[]>`
      update demo_requests set status = ${status}
       where id = ${id}::uuid
      returning id, submitted_at, name, email, firm_name, phone,
                preferred_time, message, demo_type, status,
                scheduled_at, city, practice_size, is_advocate, phone_verified, meet_url
    `.catch((err: { code?: string }) => {
      // Re-opening a 'lost' booking whose time someone else has since taken.
      if (err?.code === '23505') throw new ConflictError('Someone else has booked that time since. Leave this one as Lost.');
      throw err;
    });
    if (!rows[0]) throw new NotFoundError('Demo request not found');
    salesHooks.demoStatus(id, status); // Demo done / Contacted / Missed on the lead (sales-pipeline.md)
    return fromAdminRow(rows[0]);
  },
};
