/**
 * Two-step login (TOTP) policy: who must use it, and what an admin route
 * says when they have not (review item 18, owner 2026-12-29).
 *
 *  - Required for admins: DifAi superadmins, and firm admins (the system
 *    Firm Admin role / legacy 'Firm Admin' or 'Managing Partner' role text,
 *    see firm-admin.ts, or a holder of admin.users / admin.roles /
 *    admin.billing through the permissions resolver).
 *  - Optional for everyone else: they are never asked unless they turned it
 *    on themselves.
 *  - Accounts listed in MFA_EXEMPT_EMAILS are never required to use it
 *    (e.g. the App Store review demo account).
 *  - An admin without two-step login gets 14 days from the first time the
 *    requirement is shown to them (users.mfa_required_since, migration 0153).
 *    During those days everything works; afterwards admin routes answer
 *    403 mfa_setup_required and everything else keeps working.
 *  - An admin WITH two-step login must have entered a code in this sign-in
 *    (token claim mfaVerifiedAt, not older than the current enrolment) before
 *    admin routes work; otherwise 403 mfa_verification_required.
 */

import type { Request } from 'express';
import type { FeatureKey } from '@lexdraft/types';
import { db } from '../db/client';
import { env } from '../env';
import { FIRM_ADMIN_PREDICATE } from './firm-admin';
import { resolveFeatures } from './permissions.service';

export const MFA_GRACE_DAYS = 14;
const GRACE_MS = MFA_GRACE_DAYS * 24 * 60 * 60 * 1000;

/** Features that make a firm user an admin for two-step login purposes. */
export const ADMIN_LEVEL_FEATURES: ReadonlyArray<FeatureKey> = ['admin.users', 'admin.roles', 'admin.billing'];

export type MfaState =
  /** Not an admin (or exempt): two-step login is optional. */
  | 'not_required'
  /** Admin with two-step login set up. */
  | 'enrolled'
  /** Admin without it, inside the 14 days. */
  | 'grace'
  /** Admin without it, after the 14 days: admin routes are refused. */
  | 'setup_required';

export interface MfaPolicy {
  admin: boolean;
  exempt: boolean;
  enrolled: boolean;
  /** admin && !exempt */
  required: boolean;
  enrolledAt: Date | null;
  requiredSince: Date | null;
  graceEndsAt: Date | null;
  state: MfaState;
}

interface PolicyRow {
  email: string;
  is_superadmin: boolean;
  /** Migration 0170: sales staff must use two-step login from day one. */
  sales_role: string | null;
  firm_admin: boolean;
  totp_secret: string | null;
  mfa_enrolled_at: Date | null;
  mfa_required_at: Date | null;
  mfa_required_since: Date | null;
}

export function isMfaExempt(email: string | null | undefined): boolean {
  if (!email) return false;
  const me = email.trim().toLowerCase();
  return (env.mfaExemptEmails ?? []).some((e) => e.trim().toLowerCase() === me);
}

async function holdsAdminFeature(userId: string): Promise<boolean> {
  const { features } = await resolveFeatures(userId);
  return ADMIN_LEVEL_FEATURES.some((k) => (features as string[]).includes(k));
}

/**
 * The two-step login policy for one user. When the user is an admin without
 * two-step login and the 14 days have not started, they start now (this is
 * "first seeing the requirement": sign-in, the status call behind the web
 * banner, or the first admin request). Returns null without a database.
 */
export async function mfaPolicyFor(userId: string): Promise<MfaPolicy | null> {
  const sql = db();
  if (!sql) return null;
  const [row] = await sql<PolicyRow[]>`
    select u.email, u.is_superadmin, u.sales_role, u.totp_secret, u.mfa_enrolled_at, u.mfa_required_at,
           u.mfa_required_since,
           ${sql.unsafe(FIRM_ADMIN_PREDICATE)} as firm_admin
      from users u left join roles r on r.id = u.role_id
     where u.id::text = ${userId}
     limit 1`;
  if (!row) return null;

  const enrolled = !!row.totp_secret && !!row.mfa_enrolled_at;
  const exempt = isMfaExempt(row.email);
  const sales = !!row.sales_role;
  const admin = row.is_superadmin || sales || !!row.firm_admin || !!row.mfa_required_at
    || await holdsAdminFeature(userId);
  const required = admin && !exempt;

  let requiredSince = row.mfa_required_since;
  if (required && !enrolled && !requiredSince) {
    const [started] = await sql<Array<{ mfa_required_since: Date }>>`
      update users set mfa_required_since = coalesce(mfa_required_since, now())
       where id::text = ${userId}
      returning mfa_required_since`;
    requiredSince = started?.mfa_required_since ?? new Date();
  }

  let state: MfaState = 'not_required';
  let graceEndsAt: Date | null = null;
  if (required) {
    if (enrolled) state = 'enrolled';
    else {
      // Sales staff get no 14 days (sales-team.md): /sales waits for the set-up.
      graceEndsAt = new Date(requiredSince!.getTime() + (sales ? 0 : GRACE_MS));
      state = Date.now() < graceEndsAt.getTime() ? 'grace' : 'setup_required';
    }
  }
  return {
    admin, exempt, enrolled, required,
    enrolledAt: row.mfa_enrolled_at,
    requiredSince: required ? requiredSince : null,
    graceEndsAt,
    state,
  };
}

export interface MfaGateRefusal {
  status: 403;
  body: { error: string; code: 'mfa_setup_required' | 'mfa_verification_required'; graceEndedAt?: string };
}

/** True when the token proved a code after the user's current enrolment. */
export function sessionVerifiedFor(user: Request['user'], enrolledAt: Date | null): boolean {
  if (!user || typeof user.mfaVerifiedAt !== 'number') return false;
  if (!enrolledAt) return true;
  return user.mfaVerifiedAt >= Math.floor(enrolledAt.getTime() / 1000);
}

/**
 * Decide whether an admin-level request may go ahead. null = go ahead.
 * Non-admins and exempt accounts always go ahead. Impersonation sessions
 * (actAs) go ahead too: only a superadmin who passed this gate on /admin can
 * start one, and they never reach /admin themselves.
 */
export async function adminMfaRefusal(user: Request['user']): Promise<MfaGateRefusal | null> {
  if (!user || user.actAs) return null;
  if (!env.hasDatabase) return null;
  const policy = await mfaPolicyFor(user.id);
  if (!policy || !policy.required) return null;
  if (policy.state === 'enrolled') {
    if (sessionVerifiedFor(user, policy.enrolledAt)) return null;
    return {
      status: 403,
      body: {
        error: 'Enter the code from your authenticator app to use admin features.',
        code: 'mfa_verification_required',
      },
    };
  }
  if (policy.state === 'grace') return null;
  return {
    status: 403,
    body: {
      error: 'Set up two-step login to use admin features. Your other work is not affected.',
      code: 'mfa_setup_required',
      ...(policy.graceEndsAt ? { graceEndedAt: policy.graceEndsAt.toISOString() } : {}),
    },
  };
}
