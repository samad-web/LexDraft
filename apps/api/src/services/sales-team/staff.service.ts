/**
 * Sales staff management, owner only (build-docs/features/sales-team.md):
 * add a person (invite by email), edit, pause / resume, remove (their open
 * work moves to a manager), and the team settings. Routes:
 * routes/admin-sales-team.routes.ts (behind requireSuperadmin).
 *
 * Staff accounts: users row with firm_id NULL, is_superadmin false, role
 * 'Sales', role_id NULL, sales_role 'rep' | 'manager' (the 0170 check
 * constraint enforces the first two), plus a sales_staff row. The password
 * starts random and unusable; the person sets their own from the invite link
 * (POST /api/auth/sales/set-password), one use, 48 hours.
 */
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import type {
  SalesRole, SalesStaffInput, SalesStaffMember, SalesStaffPatch, SalesStaffRemoval, SalesTeamSettings,
} from '@lexdraft/types';
import { db } from '../../db/client';
import { env } from '../../env';
import { logger } from '../../logger';
import { BadRequestError, ConflictError, NotFoundError } from '../../lib/errors';
import { CLOSED_STAGES } from '../../lib/sales/stages';
import { auditService } from '../audit.service';
import { emailService } from '../email.service';
import { dropLiveUserCache } from '../live-user.service';
import { invalidateTenantCache } from '../tenant';
import { alertSales } from './alerts';

type Sql = NonNullable<ReturnType<typeof db>>;
export interface StaffActor { id: string; email: string; name?: string | null }

function sqlOrThrow(): Sql {
  const sql = db();
  if (!sql) throw new Error('DATABASE_URL not configured');
  return sql;
}

const base = () => env.webPublicBaseUrl.replace(/\/$/, '');

// ---- invite links -----------------------------------------------------------

/** Own secret, so an invite link can never be used as a session token (and back). */
const INVITE_SECRET = () => `${env.JWT_SECRET}:sales-invite`;
const INVITE_PURPOSE = 'sales-invite';
export const INVITE_TTL = '48h';

export function issueInviteToken(userId: string, nonce: string): string {
  return jwt.sign({ purpose: INVITE_PURPOSE, sub: userId, nonce }, INVITE_SECRET(), { expiresIn: INVITE_TTL });
}

export const inviteLink = (token: string) => `${base()}/sales/set-password?token=${encodeURIComponent(token)}`;

/** Checked claims of an invite link; throws invite_expired / invite_invalid. */
function readInviteToken(token: string): { sub: string; nonce: string } {
  try {
    const c = jwt.verify(token, INVITE_SECRET()) as { purpose?: string; sub?: string; nonce?: string };
    if (c.purpose !== INVITE_PURPOSE || !c.sub || !c.nonce) throw new Error('wrong purpose');
    return { sub: c.sub, nonce: c.nonce };
  } catch (err) {
    if (err instanceof jwt.TokenExpiredError) {
      throw new BadRequestError('This invite link has expired. Ask your manager to send a new one.', { code: 'invite_expired' });
    }
    throw new BadRequestError('This invite link is not valid. Ask your manager to send a new one.', { code: 'invite_invalid' });
  }
}

const sameNonce = (a: string | null, b: string) => {
  if (!a) return false;
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};

const ROLE_WORD: Record<SalesRole, string> = { rep: 'sales representative', manager: 'sales manager' };

/** Sends the invite. Without SMTP the link is handed back so the owner can share it another way. */
async function sendInvite(member: { id: string; name: string; email: string; role: SalesRole }, nonce: string, inviter: string): Promise<{ emailed: boolean; link: string | null }> {
  const link = inviteLink(issueInviteToken(member.id, nonce));
  const body = [
    `Hello ${member.name},`,
    '',
    `${inviter} has added you to the DifAi sales team as a ${ROLE_WORD[member.role]}.`,
    '',
    'Set your password (this link works once, for 48 hours):',
    link,
    '',
    `Then sign in at ${base()}/sales/login with this email. At the first sign-in you will set up two-step login with an authenticator app (Google Authenticator or Microsoft Authenticator).`,
    '',
    'The leads and customer details you see in DifAi Sales are confidential. Use them only for DifAi work.',
    '',
    'DifAi',
  ].join('\n');
  let emailed = false;
  if (env.hasSmtp) {
    emailed = await emailService.send({ to: member.email, subject: 'Your DifAi Sales account', body }).catch(() => false);
  }
  return { emailed, link: emailed ? null : link };
}

// ---- reading ----------------------------------------------------------------

interface StaffRow {
  id: string; name: string; email: string; sales_role: SalesRole; user_status: string;
  phone: string | null; city: string | null; languages: string[] | null; available: boolean;
  invited_at: Date; password_set_at: Date | null; removed_at: Date | null;
  mfa_enrolled: boolean; last_seen_at: Date | null;
  open_leads: number; pending_accept: number; meetings_today: number;
}

const iso = (d: Date | null) => (d ? d.toISOString() : null);

function toMember(r: StaffRow): SalesStaffMember {
  const status: SalesStaffMember['status'] = r.removed_at ? 'removed'
    : r.user_status !== 'active' ? 'paused'
      : r.password_set_at ? 'active' : 'invited';
  return {
    id: r.id, name: r.name, email: r.email, role: r.sales_role,
    phone: r.phone, city: r.city, languages: r.languages ?? [], available: r.available,
    status, invitedAt: r.invited_at.toISOString(), passwordSetAt: iso(r.password_set_at),
    mfaEnrolled: r.mfa_enrolled, lastSeenAt: iso(r.last_seen_at),
    openLeads: r.open_leads, pendingAccept: r.pending_accept, meetingsToday: r.meetings_today,
  };
}

async function staffRows(sql: Sql, opts: { all?: boolean; id?: string }): Promise<StaffRow[]> {
  const closed = CLOSED_STAGES as string[];
  return sql<StaffRow[]>`
    select u.id, u.name, u.email, u.sales_role, u.status::text as user_status,
           s.phone, s.city, s.languages, s.available, s.invited_at, s.password_set_at, s.removed_at,
           (u.totp_secret is not null and u.mfa_enrolled_at is not null) as mfa_enrolled, u.last_seen_at,
           (select count(*)::int from crm_leads l
             where l.assigned_to_id = u.id and l.stage <> all(${closed}::text[])) as open_leads,
           (select count(*)::int from crm_leads l
             where l.assigned_to_id = u.id and l.stage <> all(${closed}::text[])
               and l.accepted_at is null and l.accept_due_at is not null) as pending_accept,
           (select count(*)::int from crm_meetings m
             where m.assigned_to_id = u.id and m.status = 'SCHEDULED'
               and (m.starts_at at time zone 'Asia/Kolkata')::date = (now() at time zone 'Asia/Kolkata')::date) as meetings_today
      from users u join sales_staff s on s.user_id = u.id
     where u.sales_role is not null
       ${opts.id ? sql`and u.id = ${opts.id}::uuid` : sql``}
       ${opts.all || opts.id ? sql`` : sql`and s.removed_at is null`}
     order by (s.removed_at is not null), u.sales_role desc, u.name`;
}

export async function listStaff(opts: { all?: boolean } = {}): Promise<SalesStaffMember[]> {
  return (await staffRows(sqlOrThrow(), opts)).map(toMember);
}

export async function getStaff(id: string): Promise<SalesStaffMember> {
  const [r] = await staffRows(sqlOrThrow(), { id });
  if (!r) throw new NotFoundError('No such person on the sales team');
  return toMember(r);
}

/** A sales staff row that may be changed: exists, is staff (never a superadmin), not removed. */
async function editable(sql: Sql, id: string): Promise<{ id: string; name: string; email: string; sales_role: SalesRole; status: string; removed: boolean }> {
  const [r] = await sql<{ id: string; name: string; email: string; sales_role: SalesRole; status: string; removed: boolean }[]>`
    select u.id, u.name, u.email, u.sales_role, u.status::text as status, (s.removed_at is not null) as removed
      from users u join sales_staff s on s.user_id = u.id
     where u.id = ${id}::uuid and u.sales_role is not null and not u.is_superadmin`;
  if (!r) throw new NotFoundError('No such person on the sales team');
  if (r.removed) throw new ConflictError('This person was removed from the sales team', { code: 'staff_removed' });
  return r;
}

const audit = (actor: StaffActor, action: 'sales.staff.create' | 'sales.staff.update' | 'sales.staff.invite' | 'sales.staff.pause' | 'sales.staff.resume' | 'sales.staff.remove' | 'sales.settings.update', targetId: string | null, payload?: object) =>
  auditService.write({ actorUserId: actor.id, actorEmail: actor.email, action, targetType: targetId ? 'user' : 'platform', targetId, payload })
    .catch((err) => logger.warn({ err, action }, 'sales staff: audit write failed'));

/** The account's live status and role apply at once (requireAuth / requireSalesAccess). */
function dropCaches(userId: string): void {
  dropLiveUserCache(userId);
  invalidateTenantCache(userId);
}

async function inviterName(actor: StaffActor): Promise<string> {
  if (actor.name) return actor.name;
  const sql = db();
  const [r] = sql ? await sql<{ name: string }[]>`select name from users where id = ${actor.id}::uuid` : [];
  return r?.name || 'DifAi';
}

const cleanLanguages = (l: string[] | undefined) => [...new Set((l ?? []).map((x) => x.trim().toLowerCase()).filter(Boolean))].slice(0, 10);
const blankToNull = (v: string | null | undefined) => (v && v.trim() ? v.trim() : null);

// ---- changes ----------------------------------------------------------------

export type StaffWithInvite = SalesStaffMember & { invite: { emailed: boolean; link: string | null } };

export async function createStaff(input: SalesStaffInput, actor: StaffActor): Promise<StaffWithInvite> {
  const sql = sqlOrThrow();
  const email = input.email.trim().toLowerCase();
  const name = input.name.trim();
  const [taken] = await sql`select 1 from users where lower(email) = ${email}`;
  if (taken) throw new ConflictError('This email is already used by a DifAi account. Use another email.', { code: 'email_in_use' });
  const nonce = crypto.randomBytes(18).toString('base64url');
  // Nobody knows this password: the person sets their own from the invite link.
  const hash = await bcrypt.hash(crypto.randomBytes(32).toString('base64url'), 10);
  let id: string;
  try {
    id = await sql.begin(async (tx) => {
      const [u] = await tx<{ id: string }[]>`
        insert into users (firm_id, name, email, role, role_id, is_superadmin, password_hash, status, sales_role)
        values (null, ${name}, ${email}, 'Sales', null, false, ${hash}, 'active'::user_status, ${input.role})
        returning id`;
      await tx`
        insert into sales_staff (user_id, phone, city, languages, invited_by_id, invite_nonce)
        values (${u!.id}::uuid, ${blankToNull(input.phone)}, ${blankToNull(input.city)},
                ${cleanLanguages(input.languages)}::text[], ${actor.id}::uuid, ${nonce})`;
      return u!.id;
    });
  } catch (err) {
    if ((err as { code?: string }).code === '23505') {
      throw new ConflictError('This email is already used by a DifAi account. Use another email.', { code: 'email_in_use' });
    }
    throw err;
  }
  const invite = await sendInvite({ id, name, email, role: input.role }, nonce, await inviterName(actor));
  await audit(actor, 'sales.staff.create', id, { role: input.role, emailed: invite.emailed });
  return { ...(await getStaff(id)), invite };
}

export async function resendInvite(id: string, actor: StaffActor): Promise<StaffWithInvite> {
  const sql = sqlOrThrow();
  const row = await editable(sql, id);
  // A new nonce: every older link stops working.
  const nonce = crypto.randomBytes(18).toString('base64url');
  await sql`update sales_staff set invite_nonce = ${nonce}, invited_at = now() where user_id = ${id}::uuid`;
  const invite = await sendInvite({ id, name: row.name, email: row.email, role: row.sales_role }, nonce, await inviterName(actor));
  await audit(actor, 'sales.staff.invite', id, { emailed: invite.emailed });
  return { ...(await getStaff(id)), invite };
}

export async function updateStaff(id: string, patch: SalesStaffPatch, actor: StaffActor): Promise<SalesStaffMember> {
  const sql = sqlOrThrow();
  const before = await editable(sql, id);
  const has = (k: keyof SalesStaffPatch) => Object.prototype.hasOwnProperty.call(patch, k) && patch[k] !== undefined;
  await sql.begin(async (tx) => {
    if (has('name') || has('role')) {
      await tx`
        update users set
          name = ${has('name') ? patch.name!.trim() : before.name},
          sales_role = ${has('role') ? patch.role! : before.sales_role}
        where id = ${id}::uuid`;
    }
    if (has('phone') || has('city') || has('languages') || has('available')) {
      await tx`
        update sales_staff set
          phone = ${has('phone') ? blankToNull(patch.phone) : tx`phone`},
          city = ${has('city') ? blankToNull(patch.city) : tx`city`},
          languages = ${has('languages') ? tx`${cleanLanguages(patch.languages)}::text[]` : tx`languages`},
          available = ${has('available') ? !!patch.available : tx`available`}
        where user_id = ${id}::uuid`;
    }
  });
  if (has('role') && patch.role !== before.sales_role) dropCaches(id);
  await audit(actor, 'sales.staff.update', id, {
    changed: Object.keys(patch).filter((k) => has(k as keyof SalesStaffPatch)),
    ...(has('role') && patch.role !== before.sales_role ? { role: { from: before.sales_role, to: patch.role } } : {}),
  });
  return getStaff(id);
}

export async function pauseStaff(id: string, actor: StaffActor): Promise<SalesStaffMember> {
  const sql = sqlOrThrow();
  await editable(sql, id);
  await sql`update users set status = 'suspended'::user_status where id = ${id}::uuid and status = 'active'`;
  dropCaches(id);
  await audit(actor, 'sales.staff.pause', id);
  return getStaff(id);
}

export async function resumeStaff(id: string, actor: StaffActor): Promise<SalesStaffMember> {
  const sql = sqlOrThrow();
  await editable(sql, id);
  await sql`update users set status = 'active'::user_status where id = ${id}::uuid and status = 'suspended'`;
  dropCaches(id);
  await audit(actor, 'sales.staff.resume', id);
  return getStaff(id);
}

/** Who the open work of `leaving` goes to: the first active sales manager (not them), else nobody. */
async function takeOverTarget(sql: Sql, leaving: string): Promise<{ id: string; name: string } | null> {
  const [m] = await sql<{ id: string; name: string }[]>`
    select u.id, u.name from users u join sales_staff s on s.user_id = u.id
     where u.sales_role = 'manager' and u.status = 'active' and s.removed_at is null and u.id <> ${leaving}::uuid
     order by u.created_at limit 1`;
  return m ?? null;
}

/** Where the open work would go, for the confirm dialog (nothing changes). */
export async function removalPreview(id: string): Promise<SalesStaffRemoval & { movedToName: string | null }> {
  const sql = sqlOrThrow();
  await editable(sql, id);
  const to = await takeOverTarget(sql, id);
  const [c] = await sql<{ leads: number; tasks: number; meetings: number }[]>`
    select (select count(*)::int from crm_leads where assigned_to_id = ${id}::uuid and stage <> all(${CLOSED_STAGES as string[]}::text[])) as leads,
           (select count(*)::int from crm_tasks where assigned_to_id = ${id}::uuid and not done) as tasks,
           (select count(*)::int from crm_meetings where assigned_to_id = ${id}::uuid and status = 'SCHEDULED') as meetings`;
  return { leadsMoved: c!.leads, tasksMoved: c!.tasks, meetingsMoved: c!.meetings, movedToId: to?.id ?? null, movedToName: to?.name ?? null };
}

/**
 * Remove a person: the account is deactivated at once, their open leads
 * (not WON / LOST / DISQUALIFIED), open tasks and SCHEDULED meetings go to the
 * first active sales manager, else Unassigned, each lead with an assignment
 * row ('staff_removed') and an activity. Closed leads keep their name, so
 * won deals stay credited. One transaction.
 */
export async function removeStaff(id: string, actor: StaffActor): Promise<SalesStaffRemoval> {
  const sql = sqlOrThrow();
  const result = await sql.begin(async (tx) => {
    const [who] = await tx<{ name: string }[]>`
      select u.name from users u join sales_staff s on s.user_id = u.id
       where u.id = ${id}::uuid and u.sales_role is not null and not u.is_superadmin and s.removed_at is null
       for update of u, s`;
    if (!who) throw new NotFoundError('No such person on the sales team');
    const to = await takeOverTarget(tx as unknown as Sql, id);
    const toId = to?.id ?? null;

    const leads = await tx<{ id: string }[]>`
      update crm_leads set
        assigned_to_id = ${toId},
        assigned_at = ${toId ? tx`now()` : null},
        -- A manager takes them as their own; nothing waits for an accept.
        accepted_at = ${toId ? tx`now()` : null},
        accept_due_at = null
      where assigned_to_id = ${id}::uuid and stage <> all(${CLOSED_STAGES as string[]}::text[])
      returning id`;
    if (leads.length) {
      const leadIds = leads.map((l) => l.id);
      // No Accept pop-up stays behind for leads that are not theirs now.
      await tx`
        update crm_notifications set acked_at = now(), read = true
        where user_id = ${id}::uuid and lead_id = any(${leadIds}::uuid[]) and kind = 'assigned' and acked_at is null`;
      const note = `${who.name} left the sales team`;
      await tx`
        insert into crm_lead_assignments (lead_id, from_user_id, to_user_id, by_user_id, reason, note)
        select l, ${id}::uuid, ${toId}, ${actor.id}::uuid, 'staff_removed', ${note} from unnest(${leadIds}::uuid[]) as l`;
      const title = to ? `Moved to ${to.name}: ${who.name} left the sales team` : `Back to Unassigned: ${who.name} left the sales team`;
      await tx`
        insert into crm_activities (lead_id, user_id, type, title)
        select l, ${actor.id}::uuid, 'SYSTEM', ${title.slice(0, 300)} from unnest(${leadIds}::uuid[]) as l`;
    }
    const tasks = await tx`
      update crm_tasks set assigned_to_id = ${toId} where assigned_to_id = ${id}::uuid and not done returning id`;
    // One meeting per rep per start time: a clash with the manager's own meeting goes to nobody.
    const meetings = await tx`
      update crm_meetings m set assigned_to_id = case
          when ${toId}::uuid is not null and not exists (
            select 1 from crm_meetings o where o.assigned_to_id = ${toId}::uuid and o.status = 'SCHEDULED' and o.starts_at = m.starts_at)
          then ${toId}::uuid else null end
      where m.assigned_to_id = ${id}::uuid and m.status = 'SCHEDULED'
      returning m.id`;
    await tx`update users set status = 'deactivated'::user_status where id = ${id}::uuid`;
    await tx`update sales_staff set removed_at = now(), available = false, invite_nonce = null where user_id = ${id}::uuid`;
    return { leadsMoved: leads.length, tasksMoved: tasks.length, meetingsMoved: meetings.length, movedToId: toId, name: who.name };
  });
  dropCaches(id);
  const { name, ...removal } = result;
  await audit(actor, 'sales.staff.remove', id, removal);
  if (removal.movedToId && (removal.leadsMoved || removal.tasksMoved || removal.meetingsMoved)) {
    await alertSales([removal.movedToId], {
      kind: 'info',
      title: `${name}'s open work is now yours`,
      body: `${removal.leadsMoved} leads, ${removal.tasksMoved} tasks and ${removal.meetingsMoved} meetings moved to you.`,
    });
  }
  return removal;
}

// ---- set password from the invite (POST /api/auth/sales/set-password) -------

export async function setPasswordFromInvite(token: string, password: string): Promise<{ ok: true; email: string }> {
  const { sub, nonce } = readInviteToken(token);
  const sql = sqlOrThrow();
  const hash = await bcrypt.hash(password, 10);
  const email = await sql.begin(async (tx) => {
    const [r] = await tx<{ email: string; status: string; invite_nonce: string | null; removed: boolean }[]>`
      select u.email, u.status::text as status, s.invite_nonce, (s.removed_at is not null) as removed
        from users u join sales_staff s on s.user_id = u.id
       where u.id = ${sub}::uuid and u.sales_role is not null
       for update of s`;
    if (!r || r.removed || r.status !== 'active' || !sameNonce(r.invite_nonce, nonce)) {
      throw new BadRequestError('This invite link is not valid any more. Ask your manager to send a new one.', { code: 'invite_invalid' });
    }
    await tx`update users set password_hash = ${hash} where id = ${sub}::uuid`;
    // One use: the nonce goes, so the same link cannot set the password again.
    await tx`update sales_staff set password_set_at = now(), invite_nonce = null where user_id = ${sub}::uuid`;
    return r.email;
  });
  dropLiveUserCache(sub);
  return { ok: true, email };
}

// ---- team settings ----------------------------------------------------------

const SETTINGS_KEY = 'sales_team';
export const TEAM_DEFAULTS: SalesTeamSettings = { roundRobin: false, acceptMinutes: 10, matchCityLanguage: true, morningEmail: true };

export async function readTeamSettings(): Promise<SalesTeamSettings> {
  const sql = db();
  if (!sql) return { ...TEAM_DEFAULTS };
  const [r] = await sql<{ value: Partial<SalesTeamSettings> }[]>`select value from platform_settings where key = ${SETTINGS_KEY}`;
  const v = r?.value ?? {};
  const minutes = Number(v.acceptMinutes);
  return {
    roundRobin: v.roundRobin === true,
    acceptMinutes: Number.isInteger(minutes) && minutes >= 5 && minutes <= 60 ? minutes : TEAM_DEFAULTS.acceptMinutes,
    matchCityLanguage: v.matchCityLanguage !== false,
    morningEmail: v.morningEmail !== false,
  };
}

/** Fields left out keep their current value (the Phase 1 admin page sends only the first two). */
export async function writeTeamSettings(patch: Partial<SalesTeamSettings>, actor: StaffActor): Promise<SalesTeamSettings> {
  const sql = sqlOrThrow();
  const before = await readTeamSettings();
  const next = { ...before, ...patch };
  const value: SalesTeamSettings = {
    roundRobin: !!next.roundRobin, acceptMinutes: Math.round(next.acceptMinutes),
    matchCityLanguage: next.matchCityLanguage !== false, morningEmail: next.morningEmail !== false,
  };
  if (value.acceptMinutes < 5 || value.acceptMinutes > 60) throw new BadRequestError('Accept time must be 5 to 60 minutes');
  await sql`
    insert into platform_settings (key, value, updated_at, updated_by)
    values (${SETTINGS_KEY}, ${sql.json(value as never)}, now(), ${actor.id}::uuid)
    on conflict (key) do update set value = excluded.value, updated_at = now(), updated_by = excluded.updated_by`;
  await audit(actor, 'sales.settings.update', null, { key: SETTINGS_KEY, from: before, to: value });
  return readTeamSettings();
}
