/**
 * Free (complimentary) accounts given from the admin
 * (build-docs/features/complimentary-accounts.md). Replaces the root script
 * /root/make-comp-account.js and does exactly what it did, plus the parts
 * nobody did by hand: who gave it and why, an audit row, and follow-up tasks.
 *
 * A grant is ONE transaction: firm (new or existing) on a paid plan at ₹0
 * (plan_status active, free_plan false, mrr 0, credit_allowance, renews_at =
 * the end date or 10 years ahead), owner onboarded, a ₹0 'complimentary'
 * billing event, the audit row, the sales lead (linked or made) and the
 * follow-up tasks. Free accounts never count as paying (PAID_NOW).
 *
 * Passwords: a new account gets a random password nobody sees (never
 * returned, never logged). The person sets their own with "Forgot password"
 * on the sign-in page (code by email, or WhatsApp once their number is
 * verified): forgot-password-whatsapp.md.
 */
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import type {
  AdminComplimentaryAccount, AdminComplimentaryList, ComplimentaryGrantRequest, ComplimentaryGrantResponse,
  ComplimentaryPlan, ComplimentaryUpdateRequest,
} from '@lexdraft/types';
import { db } from '../db/client';
import { isFreeNow } from '../lib/paid-now';
import { internalFirm } from '../lib/internal-accounts';
import { firmLastActive, firmLastActiveDayOnly, lastActiveFields } from '../lib/last-active';
import { env } from '../env';
import { logger } from '../logger';
import { BadRequestError, ConflictError, HttpError, NotFoundError } from '../lib/errors';
import { PLANS } from '../lib/plans';
import { redactSecrets } from './audit.service';
import { creditService } from './credit.service';
import { emailService } from './email.service';
import { queueLegalPackEmail } from './legal-pack-email.service';
import { planName } from './firm360.service';
import { invalidatePermissionsCache } from './permissions.service';
import { invalidatePlanStatusCache } from './plan-status.service';
import { normalizePhone } from './phone-otp.service';
import { resolveSystemRoleId } from './auth.service';

type Actor = { id: string; email: string };
type Tx = <T>(strings: TemplateStringsArray, ...values: unknown[]) => Promise<T>;

const DAY = 86_400_000;
export const DEFAULT_COMP_CREDITS = 100_000;
/** "No end date" = renews 10 years ahead, as the script did. */
const NO_END_YEARS = 10;
const ENDING_SOON_DAYS = 14;

const PLAN_ACCOUNT_TYPE: Record<ComplimentaryPlan, { userAccountType: 'advocate' | 'firm'; leadAccountType: 'advocate' | 'chambers' | 'firm'; role: string }> = {
  advocate: { userAccountType: 'advocate', leadAccountType: 'advocate', role: 'Solo Advocate' },
  chambers: { userAccountType: 'firm', leadAccountType: 'chambers', role: 'Managing Partner' },
  law_firm: { userAccountType: 'firm', leadAccountType: 'firm', role: 'Managing Partner' },
};

/** Last day of free access (YYYY-MM-DD, India) → the moment access ends (end of that day IST). */
export function accessEnd(until: string | null, now = new Date()): Date {
  if (!until) {
    const d = new Date(now);
    d.setUTCFullYear(d.getUTCFullYear() + NO_END_YEARS);
    return d;
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(until)) throw new BadRequestError('The end date must be YYYY-MM-DD.', { code: 'invalid_dates' });
  const end = new Date(`${until}T23:59:59.999+05:30`);
  if (Number.isNaN(end.getTime())) throw new BadRequestError('The end date is not a date.', { code: 'invalid_dates' });
  if (end.getTime() <= now.getTime()) throw new BadRequestError('The end date has already passed.', { code: 'invalid_dates' });
  if (end.getTime() - now.getTime() > (NO_END_YEARS * 366) * DAY) throw new BadRequestError('Choose an end date within 10 years, or "no end date".', { code: 'invalid_dates' });
  return end;
}

const fmtDay = (d: Date) => d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });

export interface PlannedTask { title: string; dueAt: Date; priority: 'NORMAL' | 'HIGH'; refKey: string }

/**
 * The follow-up tasks a grant creates: welcome call tomorrow, usage check at
 * 7 days, review at 30 days (unless free access ends sooner), and a decision
 * 7 days before the end date (never earlier than tomorrow).
 */
export function followUpTasks(o: { firmId: string; key: string; name: string; until: Date | null; now?: Date }): PlannedTask[] {
  const now = o.now ?? new Date();
  const at = (days: number) => new Date(now.getTime() + days * DAY);
  const tasks: PlannedTask[] = [
    { title: `Free account · ${o.name}: welcome call, check they can sign in`, dueAt: at(1), priority: 'HIGH', refKey: `comp:${o.firmId}:${o.key}:welcome` },
    { title: `Free account · ${o.name}: check their usage after 7 days`, dueAt: at(7), priority: 'NORMAL', refKey: `comp:${o.firmId}:${o.key}:usage7` },
  ];
  if (!o.until || o.until.getTime() > at(30).getTime()) {
    tasks.push({ title: `Free account · ${o.name}: review the free account (30 days)`, dueAt: at(30), priority: 'NORMAL', refKey: `comp:${o.firmId}:${o.key}:review30` });
  }
  if (o.until) tasks.push(endTask(o.firmId, o.name, o.until, now));
  return tasks;
}

export function endTask(firmId: string, name: string, until: Date, now = new Date()): PlannedTask {
  const due = new Date(Math.max(until.getTime() - 7 * DAY, now.getTime() + DAY));
  return {
    title: `Free account · ${name}: ends ${fmtDay(until)}, extend it or move them to a paid plan`,
    dueAt: due > until ? until : due, priority: 'HIGH', refKey: `comp:${firmId}:end:${until.toISOString().slice(0, 10)}`,
  };
}

export function signInSteps(o: { email: string; created: boolean; base?: string }): string {
  const site = (o.base || env.webPublicBaseUrl || 'https://difai.in').replace(/\/$/, '');
  if (!o.created) {
    return `Your DifAi account (${o.email}) is now free, courtesy of DifAi. Sign in at ${site} or in the DifAi app as usual.`;
  }
  return [
    'DifAi has given you a free account. To sign in:',
    `1. Open ${site} (or the DifAi app on iPhone / Android).`,
    `2. Tap "Forgot password" and enter ${o.email}.`,
    '3. Enter the code we send you and choose your own password.',
    `Then sign in with ${o.email} and your new password.`,
  ].join('\n');
}

/** Audit row written inside the caller's transaction (secrets redacted like auditService.write). */
async function auditInTx(tx: Tx, actor: Actor, action: string, firmId: string, payload: unknown): Promise<void> {
  await tx`
    insert into audit_log (actor_user_id, actor_email, action, target_type, target_id, payload, retain_until)
    values (${actor.id}::uuid, ${actor.email}, ${action}, 'firm', ${firmId}, ${JSON.stringify(redactSecrets(payload))}::jsonb, now() + interval '7 years')`;
}

async function insertTasks(tx: Tx, tasks: PlannedTask[], o: { firmId: string; leadId: string | null; assignedTo: string }): Promise<string[]> {
  const ids: string[] = [];
  for (const t of tasks) {
    const [row] = await tx<{ id: string }[]>`
      insert into crm_tasks (lead_id, firm_id, assigned_to_id, title, due_at, priority, ref_key)
      values (${o.leadId}::uuid, ${o.firmId}::uuid, ${o.assignedTo}::uuid, ${t.title.slice(0, 300)}, ${t.dueAt}, ${t.priority}, ${t.refKey})
      on conflict (ref_key) where ref_key is not null do nothing
      returning id`;
    if (row) ids.push(row.id);
  }
  return ids;
}

/** The sales lead for this account: by user, then firm, then number; made (without automations) when there is a number. */
async function linkLead(tx: Tx, o: {
  userId: string; firmId: string; name: string; email: string | null; phone: string | null;
  source: 'MANUAL' | 'REFERRAL'; accountType: string; note: string; actorId: string;
}): Promise<string | null> {
  const [found] = await tx<{ id: string }[]>`
    select id from crm_leads
    where user_id = ${o.userId}::uuid or firm_id = ${o.firmId}::uuid or (${o.phone}::text is not null and phone = ${o.phone})
    order by (user_id = ${o.userId}::uuid) desc nulls last, (firm_id = ${o.firmId}::uuid) desc nulls last
    limit 1`;
  if (found) {
    // user_id is unique: only fill it when no other lead holds this user.
    await tx`
      update crm_leads set
        firm_id = coalesce(firm_id, ${o.firmId}::uuid),
        user_id = coalesce(user_id, case when exists (select 1 from crm_leads x where x.user_id = ${o.userId}::uuid) then null else ${o.userId}::uuid end)
      where id = ${found.id}::uuid`;
    return found.id;
  }
  if (!o.phone) return null;
  // No LEAD_CREATED trigger: the sign-up automations ask people to pay.
  const [row] = await tx<{ id: string }[]>`
    insert into crm_leads (name, phone, email, source, account_type, user_id, firm_id, note, assigned_to_id)
    values (${o.name}, ${o.phone}, ${o.email}, ${o.source}, ${o.accountType}, ${o.userId}::uuid, ${o.firmId}::uuid, ${o.note.slice(0, 2000)}, ${o.actorId}::uuid)
    on conflict (phone) do nothing
    returning id`;
  return row?.id ?? null;
}

async function addLeadActivity(tx: Tx, leadId: string | null, actorId: string, title: string, body: string | null): Promise<void> {
  if (!leadId) return;
  await tx`
    insert into crm_activities (lead_id, user_id, type, title, body)
    values (${leadId}::uuid, ${actorId}::uuid, 'SYSTEM', ${title.slice(0, 300)}, ${body?.slice(0, 2000) ?? null})`;
}

interface FirmLockRow {
  id: string; name: string; status: string; plan_status: string | null; free_plan: boolean | null; renews_at: Date | null;
  mrr_inr: number | null; complimentary: boolean; complimentary_until: Date | null; credit_allowance: string | number | null;
  selected_plan: string | null;
}

function noteText(i: { note: string; requestedBy?: string | null }): string {
  return [i.note.trim(), i.requestedBy?.trim() ? `asked by ${i.requestedBy.trim()}` : null].filter(Boolean).join(' · ');
}

export const complimentaryService = {
  async grant(input: ComplimentaryGrantRequest, actor: Actor, now = new Date()): Promise<ComplimentaryGrantResponse> {
    const sql = db();
    if (!sql) throw new HttpError(503, 'Database not configured');
    const plan = PLANS[input.plan];
    if (!plan) throw new BadRequestError('Pick Advocate, Chambers or Firm.', { code: 'invalid_plan' });
    const end = accessEnd(input.until, now);
    const until = input.until ? end : null;
    const ref = `comp:${input.key}`;
    const note = input.note.trim();
    const requestedBy = input.requestedBy?.trim() || null;
    const kind = PLAN_ACCOUNT_TYPE[input.plan];
    const isNew = input.mode === 'new';
    const email = isNew ? input.email.trim().toLowerCase() : null;
    const phone = isNew && input.phone?.trim() ? normalizePhone(input.phone) : null;
    const roleId = isNew ? await resolveSystemRoleId(kind.role) : null;
    // Random password nobody is told: the person sets their own via "Forgot password".
    const passwordHash = isNew ? await bcrypt.hash(crypto.randomBytes(32).toString('base64url'), 10) : null;

    const out = await sql.begin(async (txRaw) => {
      const tx = txRaw as unknown as Tx;
      // A double submit with the same form key waits here, then sees the first one.
      await tx`select pg_advisory_xact_lock(hashtext(${ref}))`;
      const [seen] = await tx<{ firm_id: string; user_id: string | null }[]>`
        select firm_id, user_id from billing_events where provider_ref = ${ref} limit 1`;
      if (seen) return { duplicate: true as const, firmId: seen.firm_id, userId: seen.user_id ?? '', created: false, leadId: null, taskIds: [] as string[], name: '', email: '' };

      let firmId: string;
      let userId: string;
      let name: string;
      let ownerEmail: string;
      let ownerPhone: string | null;
      if (input.mode === 'new') {
        const [taken] = await tx<{ id: string }[]>`select id from users where lower(email) = ${email} limit 1`;
        if (taken) {
          throw new ConflictError('An account with this email already exists. Choose "Existing account" and search for it.', { code: 'email_taken' });
        }
        name = input.name.trim();
        const practice = input.practiceName?.trim() || name;
        const [f] = await tx<{ id: string }[]>`
          insert into firms (name, plan_tier, seats, plan_status, trial_ends_at, is_demo, free_plan, selected_plan, renews_at,
                             mrr_inr, credit_allowance, complimentary, complimentary_granted_by, complimentary_granted_at,
                             complimentary_note, complimentary_requested_by, complimentary_until)
          values (${practice}, ${plan.tier}::firm_plan_tier, ${plan.seats}, 'active', null, false, false, ${input.plan}, ${end},
                  0, ${input.creditsPerMonth}, true, ${actor.id}::uuid, now(), ${note}, ${requestedBy}, ${until})
          returning id`;
        firmId = f!.id;
        const [u] = await tx<{ id: string }[]>`
          insert into users (firm_id, name, email, role, role_id, is_superadmin, password_hash, phone, account_type, onboarded_at, status)
          values (${firmId}::uuid, ${name}, ${email}, ${kind.role}, ${roleId}::uuid, false, ${passwordHash}, ${phone},
                  ${kind.userAccountType}, now(), 'active'::user_status)
          returning id`;
        userId = u!.id;
        ownerEmail = email!;
        ownerPhone = phone;
      } else {
        const [f] = await tx<FirmLockRow[]>`
          select id, name, status, plan_status, free_plan, renews_at, mrr_inr, complimentary, complimentary_until, credit_allowance, selected_plan
          from firms where id = ${input.firmId}::uuid for update`;
        if (!f) throw new NotFoundError('Firm not found');
        if (f.status !== 'active') throw new BadRequestError('Reactivate this firm before giving it a free account.', { code: 'firm_suspended' });
        if (f.complimentary) throw new BadRequestError('This firm already has a free account. Extend it or change its credits instead.', { code: 'already_free' });
        const paying = f.plan_status === 'active' && !f.free_plan && !!f.renews_at && new Date(f.renews_at) > now && Number(f.mrr_inr ?? 0) > 0;
        if (paying) {
          throw new BadRequestError(`This firm is paying now (until ${fmtDay(new Date(f.renews_at!))}). Use "Extend plan" on its page, or give the free account after the paid plan ends.`, { code: 'paying' });
        }
        const [o] = await tx<{ id: string; name: string; email: string; phone: string | null }[]>`
          select id, name, email, phone from users where firm_id = ${f.id}::uuid and status = 'active' order by created_at limit 1`;
        if (!o) throw new BadRequestError('This firm has no active user to own the account.', { code: 'no_owner' });
        firmId = f.id;
        userId = o.id;
        name = o.name;
        ownerEmail = o.email;
        ownerPhone = o.phone;
        await tx`
          update firms set
            plan_tier = ${plan.tier}::firm_plan_tier, plan_status = 'active', free_plan = false, trial_ends_at = null,
            selected_plan = ${input.plan}, custom_plan_name = null, renews_at = ${end}, mrr_inr = 0,
            credit_allowance = ${input.creditsPerMonth}, razorpay_subscription_id = null,
            complimentary = true, complimentary_granted_by = ${actor.id}::uuid, complimentary_granted_at = now(),
            complimentary_note = ${note}, complimentary_requested_by = ${requestedBy}, complimentary_until = ${until},
            complimentary_ended_at = null
          where id = ${firmId}::uuid`;
        // Seats on their own (the seat floor only reacts to a tier change); never fewer than the plan's.
        await tx`update firms set seats = greatest(coalesce(seats, 1), ${plan.seats}) where id = ${firmId}::uuid`;
        // Like a paid plan: nobody in the firm is sent to the plan / payment page.
        await tx`update users set onboarded_at = now() where firm_id = ${firmId}::uuid and onboarded_at is null`;
      }

      const text = noteText({ note, requestedBy });
      await tx`
        insert into billing_events (firm_id, user_id, kind, plan, cycle, amount_inr, amount_paise, provider, provider_ref, note)
        values (${firmId}::uuid, ${userId}::uuid, 'complimentary', ${input.plan}, null, 0, 0, 'manual', ${ref}, ${`complimentary · ${text}`.slice(0, 500)})`;
      await auditInTx(tx, actor, 'firm.complimentary.grant', firmId, {
        mode: input.mode, userId, plan: input.plan, creditsPerMonth: input.creditsPerMonth,
        until: input.until, note, requestedBy, ref, ...(isNew ? { email, phone } : {}),
      });
      const leadId = await linkLead(tx, {
        userId, firmId, name, email: ownerEmail, phone: ownerPhone ?? null,
        source: requestedBy ? 'REFERRAL' : 'MANUAL', accountType: kind.leadAccountType, note: text, actorId: actor.id,
      });
      await addLeadActivity(tx, leadId, actor.id, `Free ${planName(input.plan, null, false)} account given`,
        [text, `${input.creditsPerMonth} credits a month`, until ? `until ${fmtDay(until)}` : 'no end date'].join(' · '));
      const taskIds = await insertTasks(tx, followUpTasks({ firmId, key: input.key, name, until, now }), { firmId, leadId, assignedTo: actor.id });
      return { duplicate: false as const, firmId, userId, created: isNew, leadId, taskIds, name, email: ownerEmail };
    });

    if (out.duplicate) {
      return { firmId: out.firmId, userId: out.userId, created: false, duplicate: true, leadId: null, taskIds: [], welcomeEmailSent: false, signInSteps: '' };
    }
    invalidatePlanStatusCache();
    invalidatePermissionsCache();
    // Opens this month's plan credits at the new allowance right away.
    await creditService.balance(out.firmId).catch((err) => logger.warn({ err, firmId: out.firmId }, 'complimentary: credit grant not opened'));

    // The Terms + Privacy PDF by email (legal-pack-email.md), as a job: the grant never waits on it.
    await queueLegalPackEmail({ source: 'complimentary', userId: out.userId, firmId: out.firmId });

    const steps = signInSteps({ email: out.email, created: out.created });
    let welcomeEmailSent = false;
    if (out.created) {
      welcomeEmailSent = await emailService.send({
        to: out.email,
        subject: 'Your free DifAi account is ready',
        body: `Hello ${out.name},\n\n${steps}\n\nIf you need help, reply to this email.\n\nTeam DifAi`,
      });
    }
    return {
      firmId: out.firmId, userId: out.userId, created: out.created, duplicate: false, leadId: out.leadId, taskIds: out.taskIds,
      welcomeEmailSent, signInSteps: steps,
    };
  },

  /** Extend (or shorten) free access, or change the monthly credits. Audited. */
  async update(firmId: string, input: ComplimentaryUpdateRequest, actor: Actor, now = new Date()): Promise<{ until: string | null; creditsPerMonth: number | null }> {
    const sql = db();
    if (!sql) throw new HttpError(503, 'Database not configured');
    if (input.until === undefined && input.creditsPerMonth === undefined) throw new BadRequestError('Nothing to change.');
    const untilChanged = input.until !== undefined;
    const end = untilChanged ? accessEnd(input.until ?? null, now) : null;
    const out = await sql.begin(async (txRaw) => {
      const tx = txRaw as unknown as Tx;
      const [f] = await tx<FirmLockRow[]>`
        select id, name, status, plan_status, free_plan, renews_at, mrr_inr, complimentary, complimentary_until, credit_allowance, selected_plan
        from firms where id = ${firmId}::uuid for update`;
      if (!f) throw new NotFoundError('Firm not found');
      if (!f.complimentary) throw new BadRequestError('This firm is not on a free account.', { code: 'not_free' });
      const newUntil = untilChanged ? (input.until ? end : null) : f.complimentary_until;
      const credits = input.creditsPerMonth !== undefined ? input.creditsPerMonth : (f.credit_allowance == null ? null : Number(f.credit_allowance));
      await tx`
        update firms set
          complimentary_until = ${newUntil},
          renews_at = coalesce(${end}::timestamptz, renews_at),
          plan_status = 'active',
          credit_allowance = ${credits}
        where id = ${firmId}::uuid`;
      await auditInTx(tx, actor, 'firm.complimentary.update', firmId, {
        reason: input.reason.trim(),
        before: { until: f.complimentary_until ? new Date(f.complimentary_until).toISOString() : null, creditsPerMonth: f.credit_allowance == null ? null : Number(f.credit_allowance) },
        after: { until: newUntil ? new Date(newUntil).toISOString() : null, creditsPerMonth: credits },
      });
      const [lead] = await tx<{ id: string }[]>`select id from crm_leads where firm_id = ${firmId}::uuid limit 1`;
      if (untilChanged) {
        // The old "ends on" task no longer applies; a new end date gets its own.
        await tx`update crm_tasks set done = true, done_at = now()
                 where firm_id = ${firmId}::uuid and not done and ref_key like ${`comp:${firmId}:end:%`}`;
        if (newUntil) {
          const [o] = await tx<{ name: string }[]>`select name from users where firm_id = ${firmId}::uuid order by created_at limit 1`;
          await insertTasks(tx, [endTask(firmId, o?.name ?? f.name, new Date(newUntil), now)], { firmId, leadId: lead?.id ?? null, assignedTo: actor.id });
        }
      }
      await addLeadActivity(tx, lead?.id ?? null, actor.id, 'Free account changed',
        [untilChanged ? (newUntil ? `until ${fmtDay(new Date(newUntil))}` : 'no end date') : null,
          input.creditsPerMonth !== undefined ? `${credits} credits a month` : null, input.reason.trim()].filter(Boolean).join(' · '));
      return { until: newUntil, credits };
    });
    invalidatePlanStatusCache();
    invalidatePermissionsCache();
    await creditService.balance(firmId).catch((err) => logger.warn({ err, firmId }, 'complimentary: credit grant not refreshed'));
    return { until: out.until ? new Date(out.until).toISOString() : null, creditsPerMonth: out.credits };
  },

  /**
   * Ends free access now: the plan ends this moment (renews_at = now), so on
   * their next request the account is handled like any plan that ran out (an
   * older free-launch account goes back to the free launch plan; anyone else
   * is asked to pick a paid plan). Open free-account tasks are closed. Audited.
   */
  async end(firmId: string, reason: string, actor: Actor): Promise<{ endedAt: string }> {
    const sql = db();
    if (!sql) throw new HttpError(503, 'Database not configured');
    const endedAt = await sql.begin(async (txRaw) => {
      const tx = txRaw as unknown as Tx;
      const [f] = await tx<(FirmLockRow & { owner_id: string | null })[]>`
        select f.id, f.name, f.complimentary, f.selected_plan, f.complimentary_until, f.credit_allowance,
               (select u.id from users u where u.firm_id = f.id order by u.created_at limit 1) as owner_id
        from firms f where f.id = ${firmId}::uuid for update`;
      if (!f) throw new NotFoundError('Firm not found');
      if (!f.complimentary) throw new BadRequestError('This firm is not on a free account.', { code: 'not_free' });
      const [row] = await tx<{ at: Date }[]>`
        update firms set complimentary = false, complimentary_ended_at = now(), renews_at = now(), plan_status = 'active',
          mrr_inr = 0, credit_allowance = null
        where id = ${firmId}::uuid
        returning complimentary_ended_at as at`;
      await tx`
        insert into billing_events (firm_id, user_id, kind, plan, cycle, amount_inr, amount_paise, provider, provider_ref, note)
        values (${firmId}::uuid, ${f.owner_id}::uuid, 'complimentary_ended', ${f.selected_plan}, null, 0, 0, 'manual',
                ${`comp-end:${firmId}:${crypto.randomUUID()}`}, ${reason.trim().slice(0, 500)})`;
      await tx`update crm_tasks set done = true, done_at = now()
               where firm_id = ${firmId}::uuid and not done and ref_key like 'comp:%'`;
      await auditInTx(tx, actor, 'firm.complimentary.end', firmId, {
        reason: reason.trim(), plan: f.selected_plan, until: f.complimentary_until ? new Date(f.complimentary_until).toISOString() : null,
        creditsPerMonth: f.credit_allowance == null ? null : Number(f.credit_allowance),
      });
      const [lead] = await tx<{ id: string }[]>`select id from crm_leads where firm_id = ${firmId}::uuid limit 1`;
      await addLeadActivity(tx, lead?.id ?? null, actor.id, 'Free account ended', reason.trim());
      return row!.at;
    });
    invalidatePlanStatusCache();
    invalidatePermissionsCache();
    return { endedAt: new Date(endedAt).toISOString() };
  },

  /** Free accounts: current ones first (newest grant first), then ended ones. */
  async list(now = new Date()): Promise<AdminComplimentaryList> {
    const sql = db();
    const summary = { active: 0, endingSoon: 0, ended: 0, openTasks: 0, overdueTasks: 0 };
    if (!sql) return { items: [], summary };
    const rows = await sql<Array<{
      id: string; name: string; selected_plan: string | null; custom_plan_name: string | null; credit_allowance: string | number | null;
      complimentary: boolean; complimentary_granted_at: Date | null; complimentary_note: string | null; complimentary_requested_by: string | null;
      complimentary_until: Date | null; complimentary_ended_at: Date | null; granted_by: string | null;
      owner_id: string | null; owner_name: string | null; owner_email: string | null; owner_phone: string | null;
      last_active: Date | null; last_active_day_only: boolean; used: string | number; lead_id: string | null; status: string | null; internal: boolean;
    }>>`
      select f.id, f.name, f.selected_plan, f.custom_plan_name, f.credit_allowance, f.complimentary, f.status,
             ${internalFirm(sql, 'f')} as internal,
             f.complimentary_granted_at, f.complimentary_note, f.complimentary_requested_by, f.complimentary_until, f.complimentary_ended_at,
             coalesce(g.name, g.email) as granted_by,
             o.id as owner_id, o.name as owner_name, o.email as owner_email, o.phone as owner_phone,
             ${firmLastActive(sql, 'f')} as last_active, -- sign-in, AI use or active day (lib/last-active)
             ${firmLastActiveDayOnly(sql, 'f')} as last_active_day_only,
             coalesce((select sum(c.amount - c.remaining) from credit_grants c
                       where c.firm_id = f.id and c.source = 'plan' and c.expires_at > now()), 0) as used,
             (select l.id from crm_leads l where l.firm_id = f.id or (o.id is not null and l.user_id = o.id)
               order by (l.user_id = o.id) desc nulls last limit 1) as lead_id
      from firms f
      left join users g on g.id = f.complimentary_granted_by
      left join lateral (select id, name, email, phone from users where firm_id = f.id order by created_at limit 1) o on true
      where f.complimentary or f.complimentary_ended_at is not null
      order by f.complimentary desc, coalesce(f.complimentary_granted_at, f.created_at) desc
      limit 500`;
    const ids = rows.map((r) => r.id);
    const tasks = ids.length ? await sql<{ id: string; firm_id: string; title: string; due_at: Date; done: boolean }[]>`
      select id, firm_id, title, due_at, done from crm_tasks
      where firm_id = any(${ids}::uuid[]) and not done order by due_at` : [];
    const items: AdminComplimentaryAccount[] = rows.map((r) => {
      const until = r.complimentary_until ? new Date(r.complimentary_until) : null;
      const state: AdminComplimentaryAccount['state'] = !r.complimentary || (until && until <= now) ? 'ended'
        : until && until.getTime() - now.getTime() <= ENDING_SOON_DAYS * DAY ? 'ending_soon' : 'active';
      const open = tasks.filter((t) => t.firm_id === r.id).map((t) => ({
        id: t.id, title: t.title, dueAt: new Date(t.due_at).toISOString(), done: t.done, overdue: new Date(t.due_at) < now,
      }));
      // "Running now" is FREE_NOW (lib/paid-now) for real customers: the same
      // number as the Overview and Billing (internal / test firms not counted).
      if (state === 'ended') summary.ended += 1; else if (isFreeNow(r, now) && !r.internal) summary.active += 1;
      if (state === 'ending_soon') summary.endingSoon += 1;
      summary.openTasks += open.length;
      summary.overdueTasks += open.filter((t) => t.overdue).length;
      return {
        firmId: r.id, firmName: r.name, ownerId: r.owner_id, ownerName: r.owner_name, ownerEmail: r.owner_email, ownerPhone: r.owner_phone,
        plan: r.selected_plan, planLabel: planName(r.selected_plan, r.custom_plan_name, false),
        creditsPerMonth: r.credit_allowance == null ? null : Number(r.credit_allowance),
        creditsUsedThisMonth: Number(r.used ?? 0),
        ...lastActiveFields(r.last_active ? new Date(r.last_active) : null, r.last_active_day_only),
        grantedAt: r.complimentary_granted_at ? new Date(r.complimentary_granted_at).toISOString() : null, grantedBy: r.granted_by,
        note: r.complimentary_note, requestedBy: r.complimentary_requested_by,
        until: until?.toISOString() ?? null, endedAt: r.complimentary_ended_at ? new Date(r.complimentary_ended_at).toISOString() : null,
        state, leadId: r.lead_id, openTasks: open,
      };
    });
    return { items, summary };
  },
};
