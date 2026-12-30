import { randomBytes } from 'node:crypto';
import jwt from 'jsonwebtoken';
import type {
  AuthResponse,
  CreateInvitationRequest,
  CustomRoleAccess,
  Invitation,
  InvitationPublic,
  InvitationStatus,
  User,
} from '@lexdraft/types';
import { env } from '../env';
import { db } from '../db/client';
import { jobs } from './jobs.service';
import { logger } from '../logger';
import bcrypt from 'bcryptjs';
import { resolveSystemRoleId, systemRoleNameFor } from './auth.service';
import { invalidatePermissionsCache } from './permissions.service';
import { invalidatePlanStatusCache } from './plan-status.service';
import { MUNSHI_ROLES } from '../lib/plans';
import { HttpError } from '../lib/errors';

const INVITATION_TTL_DAYS = 7;
// Dev/demo fallback when an inviter has no firm attached. Must NOT be used to
// scope reads/writes - those always derive firmId from the caller.
const FALLBACK_FIRM_ID = '00000000-0000-0000-0000-000000000001';

interface Inviter {
  id: string;
  name: string;
  email: string;
  firm?: string;
}

interface InvitationRow {
  id: string;
  firm_id: string | null;
  email: string;
  role: string;
  firm_name: string;
  invited_by_id: string | null;
  invited_by_name: string;
  status: InvitationStatus;
  token: string;
  expires_at: string | Date;
  accepted_at: string | Date | null;
  message: string | null;
  created_at: string | Date;
}

/** Internal carrier - firmId is not part of the public Invitation type. */
interface InvitationWithFirm {
  inv: Invitation;
  firmId: string | null;
}

// Exported for co-counsel.service.ts, which inserts its own `invitations`
// rows (kind='co_counsel_handover') rather than going through
// invitationsService.create - that path is email-only and firm-member-role
// specific. Pure/stateless, safe to share.
export function generateToken(): string {
  return randomBytes(24).toString('base64url');
}
export function generateId(): string {
  return `inv_${randomBytes(8).toString('hex')}`;
}
export function isoPlusDays(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString();
}
function toIso(v: string | Date | null | undefined): string {
  if (!v) return '';
  return v instanceof Date ? v.toISOString() : new Date(v).toISOString();
}

function fromRow(r: InvitationRow): Invitation {
  return {
    id: r.id,
    email: r.email,
    role: r.role,
    firm: r.firm_name,
    invitedBy: { id: r.invited_by_id ?? '', name: r.invited_by_name },
    status: r.status,
    token: r.token,
    expiresAt: toIso(r.expires_at),
    createdAt: toIso(r.created_at),
    acceptedAt: r.accepted_at ? toIso(r.accepted_at) : undefined,
    message: r.message ?? undefined,
  };
}

function toPublic(inv: Invitation): InvitationPublic {
  return {
    email: inv.email,
    role: inv.role,
    firm: inv.firm,
    invitedBy: inv.invitedBy.name,
    expiresAt: inv.expiresAt,
    message: inv.message,
  };
}

// In-memory fallback (used only when DATABASE_URL is blank). The companion
// firmId map keeps tenant scoping in dev demos that span multiple firms.
const memInvites = new Map<string, Invitation>();
const memInviteFirm = new Map<string, string | null>();
const memByToken = new Map<string, string>();

const INVITATION_SELECT = `
  select id, firm_id, email, role, firm_name, invited_by_id, invited_by_name, status,
         token, expires_at, accepted_at, message, created_at
  from invitations
`;

interface SeatRow { seats: number; munshi_seats: number | null; used: number; munshi_used: number }

/**
 * Members join only a set-up firm on an active paid plan (signup-hardening.md,
 * F2): owner onboarded, plan_status active, not the free plan, not past its
 * paid-until day. Otherwise 402 plan_required. Checked when an invitation is
 * made and again when it is accepted (an old invite from an unpaid firm).
 */
export async function assertFirmPaidForMembers(firmId: string | null): Promise<void> {
  const sql = db();
  if (!sql || !firmId) return;
  const [f] = await sql<{ ok: boolean }[]>`
    select (f.plan_status = 'active' and not coalesce(f.free_plan, false)
            and (f.renews_at is null or f.renews_at >= date_trunc('day', now()))
            and not exists (select 1 from users o where o.firm_id = f.id and o.onboarded_at is null
                              and o.role in ('Solo Advocate', 'Managing Partner'))) as ok
    from firms f where f.id = ${firmId}::uuid`;
  if (!f?.ok) {
    throw new HttpError(402, 'Members can join once the practice is set up and its plan is paid. Finish paying in Plan & Billing.', { code: 'plan_required' });
  }
}

/**
 * Reject when adding one person with `role` would not fit the seats paid for
 * (pricing v4): advocates fit in advocate seats (firms.seats); a Munshi
 * (Paralegal / Legal Secretary) fits in a Munshi seat or a spare advocate seat.
 * Counts active users + pending invites. Checked at invite time so admins get
 * clean feedback before sending the email, and again at accept() time (then
 * without the invite being accepted, which is already counted as pending).
 *
 * Returns silently when firmId is null (dev fallback firm or unauthenticated
 * paths). Returns silently when DATABASE_URL is unset (demo mode).
 * `excludeUserId`: a member whose role or status is being changed, so they
 * are not counted twice (firm-admin updateUser).
 */
export async function assertSeatCapNotExceeded(firmId: string | null, role: string, acceptingInviteId?: string, excludeUserId?: string): Promise<void> {
  if (!firmId) return;
  const sql = db();
  if (!sql) return;
  const skip = acceptingInviteId ?? null;
  const ex = excludeUserId ?? null;
  const munshiRoles = MUNSHI_ROLES as string[];
  const [row] = await sql<SeatRow[]>`
    select
      f.seats, f.munshi_seats,
      ((select count(*)::int from users
        where firm_id = ${firmId}::uuid and status = 'active'
          and (${ex}::uuid is null or id <> ${ex}::uuid))
       + (select count(*)::int from invitations
          where firm_id = ${firmId}::uuid and status = 'pending' and kind = 'firm_member'
            and (${skip}::text is null or id::text <> ${skip}::text))) as used,
      ((select count(*)::int from users
        where firm_id = ${firmId}::uuid and status = 'active' and role = any(${munshiRoles})
          and (${ex}::uuid is null or id <> ${ex}::uuid))
       + (select count(*)::int from invitations
          where firm_id = ${firmId}::uuid and status = 'pending' and kind = 'firm_member' and role = any(${munshiRoles})
            and (${skip}::text is null or id::text <> ${skip}::text))) as munshi_used
    from firms f
    where f.id = ${firmId}::uuid
    limit 1
  `;
  if (!row) return;
  const munshiSeats = row.munshi_seats ?? 0;
  const isMunshi = MUNSHI_ROLES.includes(role);
  const advocates = row.used - row.munshi_used + (isMunshi ? 0 : 1);
  if (advocates > row.seats || row.used + 1 > row.seats + munshiSeats) {
    const cap = row.seats + munshiSeats;
    throw Object.assign(
      new Error(
        isMunshi
          ? `No Munshi seat left (${row.used} of ${cap} seats used). Add a Munshi seat in Plan & Billing to invite more staff.`
          : `Seat cap reached (${row.used - row.munshi_used} of ${row.seats} advocate seats). Upgrade your plan to invite more advocates.`,
      ),
      { status: 402, code: 'seat_cap_exceeded', cap, used: row.used },
    );
  }
}

const PRESET_ROLES = new Set([
  'Managing Partner', 'Senior Associate', 'Associate', 'Junior Associate', 'Of Counsel', 'Paralegal', 'Munshi',
]);

/**
 * "Other" invites: the inviter names the role (e.g. "Office Manager") and picks
 * the access level it inherits. Stored as a firm-scoped custom role whose
 * base_role_id points at that system role; the permission resolver follows
 * base_role_id. Reuses an existing firm role of the same name (case-insensitive)
 * so inviting a second "Office Manager" doesn't fork the role.
 */
async function ensureCustomRole(firmId: string, name: string, access: CustomRoleAccess): Promise<string> {
  const clean = name.replace(/\s+/g, ' ').trim();
  if (clean.length < 2 || clean.length > 60) {
    throw Object.assign(new Error('Role name must be 2 to 60 characters'), { status: 400 });
  }
  if (PRESET_ROLES.has(clean) || systemRoleNameFor(clean)) {
    // A preset name typed into "Other" should just be that preset.
    return clean;
  }
  const sql = db();
  if (!sql) return clean;
  const [system] = await sql<Array<{ id: string; name: string }>>`
    select id, name from roles where firm_id is null and is_system = true and name = ${access} limit 1
  `;
  if (!system) throw Object.assign(new Error('Unknown access level'), { status: 400 });
  const [clash] = await sql<Array<{ id: string }>>`
    select id from roles where firm_id is null and is_system = true and lower(name) = lower(${clean}) limit 1
  `;
  if (clash) throw Object.assign(new Error(`"${clean}" is a built-in role name. Pick it from the list instead.`), { status: 400 });
  await sql`
    insert into roles (firm_id, name, description, is_system, base_role_id)
    values (${firmId}::uuid, ${clean}, ${`Custom role with ${system.name} access`}, false, ${system.id}::uuid)
    on conflict (firm_id, lower(name)) where firm_id is not null do nothing
  `;
  return clean;
}

/** Email the acceptance link. Returns false when SMTP isn't configured (the
 *  mail would only be logged), so the UI can tell the inviter to share the
 *  link themselves. Never throws - the invitation already exists. */
async function sendInvitationEmail(inv: Invitation, replyTo?: string | null): Promise<boolean> {
  if (!env.hasSmtp) return false;
  const link = `${env.webPublicBaseUrl.replace(/\/+$/, '')}/invite/${inv.token}`;
  try {
    await jobs.enqueue('email.send', {
      to: inv.email,
      // Reads as coming from the inviter; replies reach their sign-in email.
      fromName: `${inv.invitedBy.name} (via DifAi)`,
      ...(replyTo ? { replyTo } : {}),
      subject: `${inv.invitedBy.name} invited you to join ${inv.firm} on DifAi`,
      body: [
        `Hello,`,
        ``,
        `${inv.invitedBy.name} has invited you to join ${inv.firm} on DifAi as ${inv.role}.`,
        ...(inv.message ? [``, `"${inv.message}"`] : []),
        ``,
        `Accept the invitation and set your password here:`,
        link,
        ``,
        `This link expires on ${new Date(inv.expiresAt).toDateString()}.`,
      ].join('\n'),
    });
    return true;
  } catch (err) {
    logger.warn({ err, invitationId: inv.id }, 'invitation email enqueue failed');
    return false;
  }
}

export const invitationsService = {
  async list(firmId: string | null): Promise<Invitation[]> {
    if (!firmId) return [];
    const sql = db();
    if (sql) {
      await sql`update invitations set status = 'expired' where status = 'pending' and expires_at < now() and firm_id = ${firmId}::uuid and kind = 'firm_member'`;
      const rows = await sql<InvitationRow[]>`
        ${sql.unsafe(INVITATION_SELECT)}
        where firm_id = ${firmId}::uuid and kind = 'firm_member'
        order by created_at desc
      `;
      return rows.map(fromRow);
    }
    const now = Date.now();
    const out: Invitation[] = [];
    for (const inv of memInvites.values()) {
      if (memInviteFirm.get(inv.id) !== firmId) continue;
      if (inv.status === 'pending' && new Date(inv.expiresAt).getTime() < now) {
        memInvites.set(inv.id, { ...inv, status: 'expired' });
      }
      out.push(memInvites.get(inv.id)!);
    }
    return out.sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
  },

  async create(
    input: CreateInvitationRequest,
    inviter: Inviter,
    firmId: string | null,
  ): Promise<Invitation> {
    // Enforce seat cap before allocating the invite. Failing here keeps the
    // pending-invites table free of unfillable entries and gives the admin
    // an actionable 402 with the current usage in the error payload.
    await assertFirmPaidForMembers(firmId);
    await assertSeatCapNotExceeded(firmId, input.role);

    let role: string = input.role;
    if (input.role === 'Other') {
      if (!input.customRoleName?.trim() || !input.accessLevel) {
        throw Object.assign(new Error('Name the role and choose its access level'), { status: 400 });
      }
      if (!firmId) throw Object.assign(new Error('No firm attached'), { status: 422 });
      role = await ensureCustomRole(firmId, input.customRoleName, input.accessLevel);
    }

    const email = input.email.toLowerCase().trim();
    const id = generateId();
    const token = generateToken();
    const expiresAt = isoPlusDays(INVITATION_TTL_DAYS);
    const firm = inviter.firm ?? 'Sharma & Associates';
    const inviterUuid = /^[0-9a-f-]{36}$/i.test(inviter.id) ? inviter.id : null;
    const persistedFirmId = firmId ?? FALLBACK_FIRM_ID;

    const sql = db();
    if (sql) {
      // Duplicate-pending check is firm-scoped - different firms can each
      // invite the same email address independently.
      const dup = await sql<{ id: string }[]>`
        select id from invitations
        where lower(email) = ${email}
          and status = 'pending'
          and firm_id = ${persistedFirmId}::uuid
        limit 1
      `;
      if (dup.length > 0) {
        throw Object.assign(new Error('An invitation is already pending for this email'), { status: 409 });
      }
      const rows = await sql<InvitationRow[]>`
        insert into invitations (
          id, firm_id, email, role, firm_name, invited_by_id, invited_by_name,
          status, token, expires_at, message
        ) values (
          ${id}, ${persistedFirmId}, ${email}, ${role}, ${firm},
          ${inviterUuid}, ${inviter.name},
          'pending', ${token}, ${expiresAt}, ${input.message?.trim() || null}
        )
        returning id, firm_id, email, role, firm_name, invited_by_id, invited_by_name,
                  status, token, expires_at, accepted_at, message, created_at
      `;
      const created = fromRow(rows[0]!);
      return { ...created, emailSent: await sendInvitationEmail(created, inviter.email) };
    }

    for (const existing of memInvites.values()) {
      if (
        existing.email === email &&
        existing.status === 'pending' &&
        memInviteFirm.get(existing.id) === persistedFirmId
      ) {
        throw Object.assign(new Error('An invitation is already pending for this email'), { status: 409 });
      }
    }
    const inv: Invitation = {
      id,
      email,
      role,
      firm,
      invitedBy: { id: inviter.id, name: inviter.name },
      status: 'pending',
      token,
      expiresAt,
      createdAt: new Date().toISOString(),
      message: input.message?.trim() || undefined,
    };
    memInvites.set(inv.id, inv);
    memInviteFirm.set(inv.id, persistedFirmId);
    memByToken.set(inv.token, inv.id);
    return inv;
  },

  async cancel(id: string, firmId: string | null): Promise<boolean> {
    if (!firmId) return false;
    const sql = db();
    if (sql) {
      const rows = await sql`
        update invitations set status = 'cancelled'
        where id = ${id}
          and status = 'pending'
          and firm_id = ${firmId}::uuid
          and kind = 'firm_member'
        returning id
      `;
      return rows.length > 0;
    }
    const inv = memInvites.get(id);
    if (!inv || inv.status !== 'pending') return false;
    if (memInviteFirm.get(id) !== firmId) return false;
    memInvites.set(id, { ...inv, status: 'cancelled' });
    memByToken.delete(inv.token);
    return true;
  },

  async resend(id: string, firmId: string | null): Promise<Invitation | undefined> {
    if (!firmId) return undefined;
    const sql = db();
    // Keep the token: links the inviter already shared (WhatsApp etc.) must
    // keep working. Only the expiry is extended. To kill a leaked link,
    // cancel the invitation and invite again.
    const newExpires = isoPlusDays(INVITATION_TTL_DAYS);
    if (sql) {
      const rows = await sql<InvitationRow[]>`
        update invitations set expires_at = ${newExpires}
        where id = ${id}
          and status = 'pending'
          and firm_id = ${firmId}::uuid
          and kind = 'firm_member'
        returning id, firm_id, email, role, firm_name, invited_by_id, invited_by_name,
                  status, token, expires_at, accepted_at, message, created_at
      `;
      const row = rows[0];
      if (!row) return undefined;
      const refreshed = fromRow(row);
      const [inviter] = row.invited_by_id
        ? await sql<Array<{ email: string }>>`select email from users where id = ${row.invited_by_id}::uuid limit 1`
        : [];
      return { ...refreshed, emailSent: await sendInvitationEmail(refreshed, inviter?.email) };
    }
    const inv = memInvites.get(id);
    if (!inv || inv.status !== 'pending') return undefined;
    if (memInviteFirm.get(id) !== firmId) return undefined;
    const refreshed: Invitation = { ...inv, expiresAt: newExpires };
    memInvites.set(id, refreshed);
    return { ...refreshed, emailSent: false };
  },

  async lookupByToken(token: string): Promise<InvitationPublic> {
    const sql = db();
    if (sql) {
      await sql`
        update invitations set status = 'expired'
        where token = ${token} and status = 'pending' and expires_at < now() and kind = 'firm_member'
      `;
      const rows = await sql<InvitationRow[]>`
        ${sql.unsafe(INVITATION_SELECT)}
        where token = ${token} and kind = 'firm_member' limit 1
      `;
      const row = rows[0];
      if (!row) throw Object.assign(new Error('Invitation not found'), { status: 404 });
      const inv = fromRow(row);
      if (inv.status === 'expired') throw Object.assign(new Error('This invitation has expired'), { status: 410 });
      if (inv.status !== 'pending') throw Object.assign(new Error(`This invitation is ${inv.status}`), { status: 409 });
      return toPublic(inv);
    }

    const id = memByToken.get(token);
    if (!id) throw Object.assign(new Error('Invitation not found'), { status: 404 });
    const inv = memInvites.get(id);
    if (!inv) throw Object.assign(new Error('Invitation not found'), { status: 404 });
    if (inv.status === 'pending' && new Date(inv.expiresAt).getTime() < Date.now()) {
      memInvites.set(id, { ...inv, status: 'expired' });
      throw Object.assign(new Error('This invitation has expired'), { status: 410 });
    }
    if (inv.status !== 'pending') throw Object.assign(new Error(`This invitation is ${inv.status}`), { status: 409 });
    return toPublic(inv);
  },

  /** `body.google` / `body.phone` come from authService.verifiedSignup - the
   *  invitee signed in with Google and proved a WhatsApp number. */
  async accept(
    token: string,
    body: { name: string; email: string; googleSub?: string; phone: string; phoneVerified?: boolean; password: string },
    registerUser: (
      u: User & { passwordHash: string; googleSub?: string; phone?: string; phoneVerified?: boolean },
      firmId: string | null,
    ) => Promise<void>,
  ): Promise<AuthResponse> {
    const sql = db();
    let bundle: InvitationWithFirm;
    if (sql) {
      const rows = await sql<InvitationRow[]>`
        ${sql.unsafe(INVITATION_SELECT)}
        where token = ${token} and kind = 'firm_member' limit 1
      `;
      const row = rows[0];
      if (!row) throw Object.assign(new Error('Invitation not found'), { status: 404 });
      bundle = { inv: fromRow(row), firmId: row.firm_id };
    } else {
      const id = memByToken.get(token);
      if (!id) throw Object.assign(new Error('Invitation not found'), { status: 404 });
      const inv = memInvites.get(id)!;
      bundle = { inv, firmId: memInviteFirm.get(id) ?? null };
    }

    const { inv, firmId } = bundle;
    if (inv.status !== 'pending') {
      throw Object.assign(new Error(`This invitation is ${inv.status}`), { status: 409 });
    }
    if (new Date(inv.expiresAt).getTime() < Date.now()) {
      throw Object.assign(new Error('This invitation has expired'), { status: 410 });
    }
    // Re-check the seat cap at acceptance time. The create() check counted
    // this invite while it was pending, but if seats were reduced or another
    // invite was accepted in the meantime, we want a clean 402 rather than a
    // silently overpopulated firm.
    await assertFirmPaidForMembers(firmId);
    await assertSeatCapNotExceeded(firmId, inv.role, inv.id);

    // The invite is addressed to one email: Google must prove it; the email
    // path is started from the invite itself, so it can only carry inv.email.
    if (body.email.toLowerCase() !== inv.email.toLowerCase()) {
      throw Object.assign(
        new Error(`This invitation was sent to ${inv.email}. Continue with the Google account for that email.`),
        { status: 403 },
      );
    }

    const passwordHash = await bcrypt.hash(body.password, 10);
    const provisionalId = randomBytes(8).toString('hex');
    const user: User = {
      id: provisionalId,
      name: body.name.trim(),
      email: inv.email,
      role: inv.role,
      firm: inv.firm,
      isSuperadmin: false,
    };

    await registerUser({ ...user, passwordHash, ...(body.googleSub ? { googleSub: body.googleSub } : {}), phone: body.phone, phoneVerified: body.phoneVerified }, firmId);

    if (sql) {
      const rows = await sql<{ id: string }[]>`
        select id from users where lower(email) = ${inv.email} limit 1
      `;
      if (rows[0]?.id) user.id = rows[0].id;
      await sql`update invitations set status = 'accepted', accepted_at = now() where id = ${inv.id}`;
    } else {
      const memInv = memInvites.get(inv.id);
      if (memInv) memInvites.set(inv.id, { ...memInv, status: 'accepted', acceptedAt: new Date().toISOString() });
      memByToken.delete(inv.token);
    }

    const tokenJwt = jwt.sign(
      { sub: user.id, email: user.email, role: user.role, isSuperadmin: false },
      env.JWT_SECRET,
      { expiresIn: env.JWT_EXPIRES_IN as jwt.SignOptions['expiresIn'] },
    );
    return { user, token: tokenJwt };
  },
  /** Email the invite was sent to, if it can still be accepted (email path start). */
  async pendingEmail(token: string): Promise<string> {
    return (await invitationsService.lookupByToken(token)).email;
  },

  /**
   * An existing DifAi user joins the inviting firm (team-join.md). Only the
   * account moves: its old workspace (matters, drafts, clients) stays in the
   * old firm, untouched and not visible to the new one.
   */
  async join(token: string, userId: string): Promise<void> {
    const sql = db();
    if (!sql) throw Object.assign(new Error('Database not configured'), { status: 503 });
    const [row] = await sql<InvitationRow[]>`${sql.unsafe(INVITATION_SELECT)} where token = ${token} and kind = 'firm_member' limit 1`;
    if (!row) throw Object.assign(new Error('Invitation not found'), { status: 404 });
    const inv = fromRow(row);
    const firmId = row.firm_id;
    if (inv.status !== 'pending') throw Object.assign(new Error(`This invitation is ${inv.status}`), { status: 409 });
    if (new Date(inv.expiresAt).getTime() < Date.now()) throw Object.assign(new Error('This invitation has expired'), { status: 410 });

    const [u] = await sql<{ email: string; firm_id: string; is_superadmin: boolean; status: string; is_admin: boolean }[]>`
      select u.email, u.firm_id, u.is_superadmin, u.status,
             coalesce(r.name = 'Firm Admin' and r.is_system, false) as is_admin
      from users u left join roles r on r.id = u.role_id
      where u.id = ${userId}::uuid limit 1`;
    if (!u || u.status !== 'active') throw Object.assign(new Error('Your account is not active'), { status: 403 });
    if (u.email.toLowerCase() !== inv.email.toLowerCase()) {
      throw Object.assign(new Error(`This invitation was sent to ${inv.email}. Sign in with that email to join.`), { status: 403 });
    }
    if (u.is_superadmin) throw Object.assign(new Error('A platform admin account cannot join a firm.'), { status: 403 });
    if (u.firm_id === firmId) throw Object.assign(new Error(`You are already in ${inv.firm}.`), { status: 409 });
    if (u.is_admin) {
      // Leaving must not strand a team without an admin (same rule as role changes).
      const [left] = await sql<{ members: number; admins: number }[]>`
        select count(*)::int as members,
               count(*) filter (where r.name = 'Firm Admin' and r.is_system)::int as admins
        from users x left join roles r on r.id = x.role_id
        where x.firm_id = ${u.firm_id}::uuid and x.id <> ${userId}::uuid and x.status = 'active'`;
      if (left && left.members > 0 && left.admins === 0) {
        throw Object.assign(new Error('You are the only admin of your current firm. Make another member admin there first.'), { status: 409 });
      }
    }
    await assertFirmPaidForMembers(firmId);
    await assertSeatCapNotExceeded(firmId, inv.role, inv.id);
    const roleId = await resolveSystemRoleId(inv.role, firmId);

    await sql.begin(async (tx) => {
      const claimed = await tx`
        update invitations set status = 'accepted', accepted_at = now()
        where id = ${inv.id} and status = 'pending' returning id`;
      if (claimed.length === 0) throw Object.assign(new Error('This invitation was already used'), { status: 409 });
      // practice group and per-user credit cap belonged to the old firm.
      await tx`
        update users set firm_id = ${firmId}::uuid, role = ${inv.role}, role_id = ${roleId}::uuid,
                         practice_group_id = null, credit_cap_month = null
        where id = ${userId}::uuid`;
    });
    invalidatePermissionsCache(userId);
    invalidatePlanStatusCache(userId);
  },
};
