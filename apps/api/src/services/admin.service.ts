import bcrypt from 'bcryptjs';
import { passwordProblem, PASSWORD_RULE, randomStrongPassword } from '../lib/password';
import type {
  AdminCreateFirmRequest,
  BillingPlanId,
  CameFrom,
  AdminCreateFirmResponse,
  AdminUpdateBrandingRequest,
  AdminUpdateFirmRequest,
  AdminUpdateFlagsRequest,
  AdminUpdatePlanRequest,
  AdminUpdateUserRequest,
  AdminUserSummary,
  FeatureFlag,
  FeatureModule,
  FirmBranding,
  FirmCustomerSummary,
  FirmDetail,
  FirmPlan,
  FirmStatus,
  FirmSummary,
  BillingStatus,
  FirmPlanTier,
  FreePlanSwitchState,
  PlatformStats,
  UserStatus,
} from '@lexdraft/types';
import { db } from '../db/client';
import { istLastDays } from '../lib/signups';
import { storedCameFrom } from '../lib/came-from';
import { NotFoundError } from '../lib/errors';
import { auditService } from './audit.service';
import { aiUsageReportService } from './ai-usage-report.service';
import { PAID_NOW, planName } from './firm360.service';
import { invalidatePermissionsCache } from './permissions.service';
import { invalidatePlanStatusCache } from './plan-status.service';
import { invalidateTenantCache } from './tenant';
import { assertSuperadminRemovable, dropSuperadminCache } from './superadmin.service';
import { loadFreePlanSwitches } from './permissions.service';
import { storageUsageService } from './storage-usage.service';
import { storage } from './storage.service';
import { FREE_PLAN_ENDS_AT, FREE_PLAN_SWITCHES, FREE_STORAGE_LIMIT_BYTES, type FreePlanSwitch } from '../lib/free-plan';
import { internalFirm, internalFirmReason, internalLists, internalUser, internalUserReason, realInvoice, realMoney } from '../lib/internal-accounts';
import { firmLastActive, firmLastActiveDayOnly, lastActiveFields, userLastActive, userLastActiveDayOnly } from '../lib/last-active';
import { auditNamesService } from './audit-names.service';
import { dateOnly } from '../lib/date-only';
import { cameFromText, channelOfCameFrom } from '../lib/traffic-channel';
import { firmCustomerStatus, firmHasUsers, firmOwnerJoin, firmStatusColumns } from '../lib/firm-status';

/** my-notes: uploaded files of notes on no case, deleted with the account
 *  (the rows go in SQL, so their files are removed here). Best effort. */
async function removeNoteFiles(keys: Array<string | null>): Promise<void> {
  for (const k of keys) if (k) await storage().delete(k).catch(() => undefined);
}

/** HTTP-aware error for guard-rail failures. The Express error middleware
 *  reads `.status` and forwards it to the client. */
function badRequest(message: string, status = 422): Error {
  return Object.assign(new Error(message), { status });
}

/** Minimal interface satisfied by both the postgres-js root client and a
 *  transaction handle - we only call the tagged-template form here. */
type SqlExecutor = <T>(strings: TemplateStringsArray, ...values: unknown[]) => Promise<T>;

/** Spec §10: every firm must keep at least one active Firm Admin at all
 *  times. Throws when the supplied mutation would zero them out. Pass
 *  `excludingUserId` for the user being changed/deleted so they don't
 *  count themselves.
 *
 *  Accepts an optional executor (`sql` or a `tx`) so callers can run the
 *  check inside their own transaction - without that the check + the
 *  mutation that follows is a TOCTOU race (two concurrent demotions of
 *  different admins could both pass the check and leave a firm
 *  admin-less).
 */
async function assertNotLastFirmAdmin(
  opts: { userId: string; excludingUserId?: string },
  exec?: unknown,
): Promise<void> {
  const sqlExec = (exec ?? db()) as SqlExecutor | null;
  if (!sqlExec) return;
  const rows = await sqlExec<Array<{ firm_id: string | null; is_admin: boolean }>>`
    select u.firm_id,
           (r.name = 'Firm Admin' and r.is_system = true) as is_admin
    from users u
    left join roles r on r.id = u.role_id
    where u.id = ${opts.userId}::uuid
    limit 1
  `;
  const row = rows[0];
  if (!row || !row.is_admin || !row.firm_id) return;

  // Lock the firm's admin rows for the duration of the surrounding tx so a
  // concurrent demotion can't pass its own check before we commit ours.
  // Postgres refuses FOR UPDATE next to count(), so lock in a subquery.
  const counts = await sqlExec<Array<{ c: string | number }>>`
    select count(*)::int as c from (
      select u.id
      from users u
      join roles r on r.id = u.role_id
      where u.firm_id = ${row.firm_id}::uuid
        and r.name = 'Firm Admin' and r.is_system = true
        and u.status = 'active'
        and u.id <> ${opts.excludingUserId ?? opts.userId}::uuid
      for update of u
    ) admins
  `;
  if (Number(counts[0]?.c ?? 0) === 0) {
    throw badRequest(
      'This user is the last active Firm Admin for the firm. Promote another admin before changing or deleting them.',
    );
  }
}

// ---------- shared row shapes -----------------------------------------------

interface FirmRow {
  id: string;
  name: string;
  seats: number;
  status: FirmStatus;
  plan_tier: FirmPlan['tier'];
  plan_status: FirmPlan['status'];
  mrr_inr: number;
  renews_at: Date | null;
  credit_allowance: number | string | null;
  created_at: Date;
  ai_paused: boolean | null;
  selected_plan: string | null; custom_plan_name: string | null; free_plan: boolean | null; credits_left: string | number;
  land_records: 'on' | 'off' | null;
  case_count: number;
  seats_used: number;
  // Admin accuracy (0162): paying now (PAID_NOW) and the internal / test rule.
  paying_now?: boolean;
  internal?: boolean;
  internal_marked?: boolean;
  internal_reason?: string | null;
  internal_marked_at?: Date | null;
  internal_marked_by_name?: string | null;
  // One honest status (lib/firm-status): firmStatusColumns + firmOwnerJoin.
  trial_ends_at?: Date | null;
  complimentary?: boolean | null;
  complimentary_until?: Date | null;
  complimentary_ended_at?: Date | null;
  complimentary_note?: string | null;
  user_count?: number;
  owner_id?: string | null;
  owner_name?: string | null;
  owner_email?: string | null;
  owner_phone?: string | null;
  owner_onboarded_at?: Date | null;
  payment_problem?: boolean;
  payment_not_applied?: boolean;
}

interface BrandingRow {
  firm_id: string;
  display_name: string;
  logo_url: string | null;
  accent_color: string | null;
}

interface FlagRow {
  module: string;
  enabled: boolean;
  updated_at: Date;
}

interface UserRow {
  id: string;
  /** listUsers only. */
  mfa_enrolled?: boolean;
  name: string;
  email: string;
  role: string;
  is_superadmin: boolean;
  firm_id: string | null;
  firm_name: string | null;
  status: UserStatus;
  created_at: Date;
  last_seen_at: Date | null;
  /** Migration 0094. */
  phone: string | null;
  phone_verified_at: Date | null;
  google_sub: string | null;
  /** Migration 0095. */
  account_type?: 'advocate' | 'student' | 'firm' | null;
  enrolment?: string | null;
  primary_court?: string | null;
  practice_areas?: string | null;
  city?: string | null;
  state?: string | null;
  college?: string | null;
  study_year?: string | null;
  team_size?: string | null;
  plan_tier?: FirmPlanTier | null;
  plan_status?: BillingStatus | null;
  free_plan?: boolean;
  trial_ends_at?: Date | null;
  renews_at?: Date | null;
  billing_cycle?: 'monthly' | 'annual' | null;
  selected_plan?: BillingPlanId | null;
  /** Migration 0131. */
  came_from?: CameFrom | null;
  /** DifAi sales staff (migration 0170), listUsers only. */
  sales_role?: 'rep' | 'manager' | null;
  id_document_type?: string | null;
  id_document_number?: string | null;
  has_id_document?: boolean | null;
  /** Migration 0102. */
  bar_council?: string | null;
  bar_verification_status?: string | null;
  gstin?: string | null;
  address_line?: string | null;
  pincode?: string | null;
}

const ALL_MODULES: FeatureModule[] = [
  'drafting', 'cases', 'contracts', 'billing', 'research',
  'limitation', 'ecourts', 'analytics', 'firm_dashboard',
];

function rowToFirmSummary(r: FirmRow): FirmSummary {
  return {
    id: r.id,
    name: r.name,
    seats: r.seats,
    seatsUsed: Number(r.seats_used ?? 0),
    caseCount: Number(r.case_count ?? 0),
    status: r.status,
    plan: {
      tier: r.plan_tier,
      status: r.plan_status,
      mrrInr: Number(r.mrr_inr ?? 0),
      renewsAt: r.renews_at ? r.renews_at.toISOString().slice(0, 10) : null,
      creditAllowance: r.credit_allowance == null ? null : Number(r.credit_allowance),
    },
    aiPaused: r.ai_paused === true,
    planName: planName(r.selected_plan, r.custom_plan_name, r.free_plan),
    creditsLeft: Number(r.credits_left ?? 0),
    landRecords: r.land_records ?? null,
    createdAt: r.created_at.toISOString(),
    payingNow: !!r.paying_now,
    internal: !!r.internal,
    internalMarked: !!r.internal_marked,
    internalMarkedBy: r.internal_marked ? r.internal_marked_by_name ?? null : null,
    internalMarkedAt: r.internal_marked && r.internal_marked_at ? r.internal_marked_at.toISOString() : null,
    internalReason: (r.internal_reason ?? null) as FirmSummary['internalReason'],
    ...customerStatusOf(r),
  };
}

/** Status, owner and member count for the Firms list and the firm page (lib/firm-status). */
function customerStatusOf(r: FirmRow): Partial<FirmSummary> {
  if (r.user_count === undefined) return {};
  const st = firmCustomerStatus({
    internal: !!r.internal, user_count: r.user_count, status: r.status, plan_status: r.plan_status,
    free_plan: r.free_plan, complimentary: r.complimentary ?? null, complimentary_until: r.complimentary_until ?? null,
    complimentary_ended_at: r.complimentary_ended_at ?? null, complimentary_note: r.complimentary_note ?? null,
    renews_at: r.renews_at, mrr_inr: r.mrr_inr, trial_ends_at: r.trial_ends_at ?? null,
    owner_onboarded_at: r.owner_onboarded_at ?? null, created_at: r.created_at, payment_problem: r.payment_problem ?? false,
    payment_not_applied: r.payment_not_applied ?? false,
  });
  return {
    customerStatus: st.status, customerStatusLabel: st.label, customerStatusUntil: st.until,
    userCount: r.user_count, ownerName: r.owner_name ?? null, ownerEmail: r.owner_email ?? null, ownerPhone: r.owner_phone ?? null,
  };
}

/** Firm list / detail columns: paying now, internal (lib/internal-accounts), live matters. */
function firmExtras(sql: NonNullable<ReturnType<typeof db>>) {
  const l = internalLists();
  return sql`(${sql.unsafe(PAID_NOW)}) as paying_now, ${internalFirm(sql, 'f', l)} as internal,
    coalesce(f.internal, false) as internal_marked, ${internalFirmReason(sql, 'f', l)} as internal_reason,
    f.internal_marked_at, (select coalesce(nullif(imb.name, ''), imb.email) from users imb where imb.id = f.internal_marked_by) as internal_marked_by_name`;
}

function rowToBranding(r: BrandingRow | undefined, fallbackName: string): FirmBranding {
  return {
    displayName: r?.display_name ?? fallbackName,
    logoUrl: r?.logo_url ?? null,
    accentColor: r?.accent_color ?? null,
  };
}

/** listUsers only: internal, last activity and the firm status inputs (lib/firm-status). */
interface ListUserExtras {
  internal: boolean; internal_reason: string | null; last_active_at: Date | null; last_active_day_only?: boolean | null;
  firm_status: string | null; mrr_inr: number | null; custom_plan_name: string | null; firm_internal: boolean;
  complimentary: boolean | null; complimentary_until: Date | null; complimentary_ended_at: Date | null; complimentary_note: string | null;
  user_count: number | null; owner_onboarded_at: Date | null; payment_problem: boolean | null; payment_not_applied?: boolean | null; firm_created_at?: Date | null;
}

function rowToUserSummary(r: UserRow): AdminUserSummary {
  return {
    id: r.id,
    name: r.name,
    email: r.email,
    role: r.role,
    firmId: r.firm_id,
    firmName: r.firm_name,
    isSuperadmin: r.is_superadmin,
    status: r.status,
    createdAt: r.created_at.toISOString(),
    lastSeenAt: r.last_seen_at ? r.last_seen_at.toISOString() : null,
    phone: r.phone ?? null,
    phoneVerifiedAt: r.phone_verified_at ? r.phone_verified_at.toISOString() : null,
    signInMethod: r.google_sub ? 'google' : 'password',
    accountType: r.account_type ?? null,
    enrolment: r.enrolment ?? null,
    primaryCourt: r.primary_court ?? null,
    practiceAreas: r.practice_areas ?? null,
    city: r.city ?? null,
    state: r.state ?? null,
    college: r.college ?? null,
    studyYear: r.study_year ?? null,
    teamSize: r.team_size ?? null,
    planTier: r.plan_tier ?? null,
    planStatus: r.plan_status ?? null,
    freePlan: !!r.free_plan,
    trialEndsAt: r.trial_ends_at ? r.trial_ends_at.toISOString() : null,
    renewsAt: dateOnly(r.renews_at), // a date column: the day only
    billingCycle: r.billing_cycle ?? null,
    selectedPlan: r.selected_plan ?? null,
    // Tolerates the double-encoded rows from before migration 0142.
    cameFrom: storedCameFrom(r.came_from),
    cameFromChannel: channelOfCameFrom(storedCameFrom(r.came_from)),
    salesRole: r.sales_role ?? null,
    idDocumentType: r.id_document_type ?? null,
    idDocumentNumber: r.id_document_number ?? null,
    hasIdDocument: !!r.has_id_document,
    barCouncil: r.bar_council ?? null,
    barVerificationStatus: r.bar_verification_status ?? null,
    gstin: r.gstin ?? null,
    addressLine: r.address_line ?? null,
    pincode: r.pincode ?? null,
  };
}

function withDefaults(rows: FlagRow[]): FeatureFlag[] {
  const present = new Map(rows.map((r) => [r.module, r]));
  return ALL_MODULES.map<FeatureFlag>((module) => {
    const r = present.get(module);
    return {
      module,
      enabled: r?.enabled ?? true,
      updatedAt: r?.updated_at?.toISOString() ?? new Date(0).toISOString(),
    };
  });
}

/** The "Customer" card at the top of a firm's page: where the owner came from,
 *  money paid (GST invoices, before GST), drafts, last activity and the lead. */
async function customerSummary(sql: NonNullable<ReturnType<typeof db>>, f: FirmRow): Promise<FirmCustomerSummary> {
  const [row] = await sql<{ came_from: CameFrom | null; last_active: Date | null; last_active_day_only: boolean; paid_paise: string | number;
    invoices: number; uninvoiced: number; drafts: number; lead_id: string | null; test_n: number; test_paise: string | number }[]>`
    select (select u.came_from from users u where u.id = ${f.owner_id ?? null}::uuid) as came_from,
           -- Latest sign-in, AI use or active day of any member (lib/last-active: tracking started 29 Dec 2026).
           (select ${firmLastActive(sql, 'lf')} from firms lf where lf.id = ${f.id}::uuid) as last_active,
           (select ${firmLastActiveDayOnly(sql, 'lf')} from firms lf where lf.id = ${f.id}::uuid) as last_active_day_only,
           -- Real money only (lib/internal-accounts realInvoice): a ₹1 test invoice or a simulated payment's is left out.
           (select coalesce(sum(i.taxable_paise), 0) from subscription_invoices i where i.firm_id = ${f.id}::uuid and ${realInvoice(sql, 'i')}) as paid_paise,
           (select count(*) from subscription_invoices i where i.firm_id = ${f.id}::uuid and ${realInvoice(sql, 'i')})::int as invoices,
           -- Test payments left out (incl. GST): test invoices, and test payment rows with no invoice.
           ((select count(*) from subscription_invoices i where i.firm_id = ${f.id}::uuid and not ${realInvoice(sql, 'i')})
            + (select count(*) from billing_events e where e.firm_id = ${f.id}::uuid
                 and e.kind in ('subscription_active', 'renewed', 'plan_changed', 'pack_bought') and not ${realMoney(sql, 'e')}
                 and coalesce(e.amount_paise, e.amount_inr * 100, 0) > 0
                 and not exists (select 1 from subscription_invoices ti where ti.razorpay_payment_id = e.provider_ref)))::int as test_n,
           ((select coalesce(sum(i.total_paise), 0) from subscription_invoices i where i.firm_id = ${f.id}::uuid and not ${realInvoice(sql, 'i')})
            + (select coalesce(sum(coalesce(e.amount_paise, e.amount_inr * 100)), 0) from billing_events e where e.firm_id = ${f.id}::uuid
                 and e.kind in ('subscription_active', 'renewed', 'plan_changed', 'pack_bought') and not ${realMoney(sql, 'e')}
                 and not exists (select 1 from subscription_invoices ti where ti.razorpay_payment_id = e.provider_ref))) as test_paise,
           -- Real payments (not test, more than ₹1) with no GST invoice for their payment id, so "Paid in total"
           -- never reads "Nothing yet" next to a paid row in Payments & invoices.
           (select count(*) from billing_events e where e.firm_id = ${f.id}::uuid
              and e.kind in ('subscription_active', 'renewed', 'plan_changed', 'pack_bought') and ${realMoney(sql, 'e')}
              and not exists (select 1 from subscription_invoices ui where ui.razorpay_payment_id = e.provider_ref))::int as uninvoiced,
           -- AI drafts: AI drafting requests (ai_token_usage feature 'drafting', one row a request; no request id is
           -- stored), or saved drafts when there are more of those (the weekly funnel's "first draft" reads both).
           greatest((select count(*) from drafts d where d.firm_id = ${f.id}::uuid and d.deleted_at is null),
                    (select count(*) from ai_token_usage t where t.firm_id = ${f.id}::uuid and t.feature = 'drafting'))::int as drafts,
           (select l.id from crm_leads l where l.firm_id = ${f.id}::uuid or (${f.owner_id ?? null}::uuid is not null and l.user_id = ${f.owner_id ?? null}::uuid)
             order by l.created_at desc limit 1) as lead_id`;
  const came = cameFromText(storedCameFrom(row?.came_from ?? null));
  const paying = !!f.paying_now;
  return {
    ownerId: f.owner_id ?? null,
    cameFromLabel: came.label,
    cameFromRaw: came.raw,
    signedUpAt: f.created_at.toISOString(),
    ...lastActiveFields(row?.last_active, row?.last_active_day_only),
    paidTotalExGstInr: Math.round(Number(row?.paid_paise ?? 0)) / 100,
    testPaymentsLeftOut: { count: row?.test_n ?? 0, totalInr: Math.round(Number(row?.test_paise ?? 0)) / 100 },
    invoices: row?.invoices ?? 0,
    paymentsWithoutInvoice: row?.uninvoiced ?? 0,
    nextRenewal: paying ? dateOnly(f.renews_at) : null,
    aiDrafts: row?.drafts ?? 0,
    leadId: row?.lead_id ?? null,
    complimentaryNote: f.complimentary_note ?? null,
  };
}

// ---------- public API ------------------------------------------------------

export const adminService = {
  // ---- firms --------------------------------------------------------------

  async listFirms(): Promise<FirmSummary[]> {
    const sql = db();
    if (!sql) return [];
    const rows = await sql<FirmRow[]>`
      select f.id, f.name, f.seats, f.status, f.plan_tier, f.plan_status,
             f.mrr_inr, f.renews_at, f.credit_allowance, f.created_at, f.ai_paused,
             f.selected_plan, f.custom_plan_name, f.free_plan, f.land_records,
             coalesce((select sum(g.remaining) from credit_grants g where g.firm_id = f.id and g.expires_at > now()), 0) as credits_left,
             coalesce((select count(*) from cases c where c.firm_id = f.id and c.deleted_at is null), 0)::int as case_count,
             coalesce((select count(*) from users u where u.firm_id = f.id and u.status = 'active'), 0)::int as seats_used,
             ${firmExtras(sql)}, ${firmStatusColumns(sql)}
      from firms f ${firmOwnerJoin(sql)}
      order by f.created_at desc
    `;
    return rows.map(rowToFirmSummary);
  },

  async getFirm(id: string): Promise<FirmDetail | null> {
    const sql = db();
    if (!sql) return null;
    const firmRows = await sql<FirmRow[]>`
      select f.id, f.name, f.seats, f.status, f.plan_tier, f.plan_status,
             f.mrr_inr, f.renews_at, f.credit_allowance, f.created_at, f.ai_paused,
             f.selected_plan, f.custom_plan_name, f.free_plan, f.land_records,
             coalesce((select sum(g.remaining) from credit_grants g where g.firm_id = f.id and g.expires_at > now()), 0) as credits_left,
             coalesce((select count(*) from cases c where c.firm_id = f.id and c.deleted_at is null), 0)::int as case_count,
             coalesce((select count(*) from users u where u.firm_id = f.id and u.status = 'active'), 0)::int as seats_used,
             ${firmExtras(sql)}, ${firmStatusColumns(sql)}
      from firms f ${firmOwnerJoin(sql)} where f.id = ${id}::uuid limit 1
    `;
    const firm = firmRows[0];
    if (!firm) return null;

    const [brandingRows, flagRows, memberRows, recentAudit, customer] = await Promise.all([
      sql<BrandingRow[]>`select firm_id, display_name, logo_url, accent_color from firm_branding where firm_id = ${id}::uuid limit 1`,
      sql<FlagRow[]>`select module, enabled, updated_at from feature_flags where firm_id = ${id}::uuid`,
      sql<UserRow[]>`
        select u.id, u.name, u.email, u.role, u.is_superadmin, u.firm_id,
               f.name as firm_name, u.status, u.created_at, u.last_seen_at,
             u.phone, u.phone_verified_at, u.google_sub,
             u.account_type, u.enrolment, u.primary_court, u.practice_areas,
             u.city, u.state, u.college, u.study_year, u.team_size, u.came_from,
             f.plan_tier, f.plan_status, coalesce(f.free_plan, false) as free_plan, f.trial_ends_at,
             f.renews_at, f.billing_cycle, f.selected_plan,
             u.id_document_type, u.id_document_number, (u.id_document_key is not null) as has_id_document,
             u.bar_council, u.bar_verification_status,
             u.gstin, u.address_line, u.pincode
        from users u left join firms f on f.id = u.firm_id
        where u.firm_id = ${id}::uuid
        order by u.created_at asc
      `,
      auditService.recentForFirm(id, 20).then((e) => auditNamesService.decorate(e)),
      customerSummary(sql, firm),
    ]);

    return {
      ...rowToFirmSummary(firm),
      customer,
      branding: rowToBranding(brandingRows[0], firm.name),
      flags: withDefaults(flagRows),
      members: memberRows.map(rowToUserSummary),
      recentAudit,
    };
  },

  async createFirm(input: AdminCreateFirmRequest, actor: { id: string; email: string }): Promise<AdminCreateFirmResponse> {
    const sql = db();
    if (!sql) throw new Error('Database not configured');

    // ---- bootstrap-admin pre-flight ---------------------------------------
    // Per spec §3.1 every firm is born with an active Firm Admin. Validate
    // the email + uniqueness BEFORE we touch the firms table - failing late
    // would orphan a half-provisioned tenant.
    const adminEmail = input.adminEmail.trim().toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(adminEmail)) {
      throw Object.assign(new Error('Invalid admin email'), { status: 422 });
    }
    const [existing] = await sql<Array<{ id: string }>>`
      select id from users where lower(email) = ${adminEmail} limit 1
    `;
    if (existing) {
      throw Object.assign(
        new Error(`A user with email "${adminEmail}" already exists. Pick a different admin email or attach the existing user via the Users tab.`),
        { status: 409 },
      );
    }

    // System Firm Admin role (seeded by 0009_rbac.sql).
    const [adminRoleRow] = await sql<Array<{ id: string }>>`
      select id from roles where firm_id is null and is_system = true and name = 'Firm Admin' limit 1
    `;
    if (!adminRoleRow) {
      throw new Error('Firm Admin system role missing - did 0009_rbac.sql run?');
    }

    // Admin name, falling back to a name derived from the email's local part when adminName is omitted.
    const adminName = (input.adminName?.trim()
      || (adminEmail.split('@')[0] ?? '')
        .split(/[._-]+/)
        .filter(Boolean)
        .map((s) => s.charAt(0).toUpperCase() + s.slice(1))
        .join(' '))
      || adminEmail;

    // No password supplied: random strong temp password, shown to the operator once.
    let plaintextPassword = input.adminPassword?.trim();
    let generated = false;
    if (!plaintextPassword) {
      plaintextPassword = randomStrongPassword();
      generated = true;
    } else if (passwordProblem(plaintextPassword)) {
      throw Object.assign(new Error(PASSWORD_RULE), { status: 422 });
    }
    const passwordHash = await bcrypt.hash(plaintextPassword, 10);

    // ---- transaction: firm + branding + flags + admin --------------------
    // postgres-js exposes `sql.begin` for atomic multi-statement work. If any
    // step throws (e.g. unique-violation race on email) the firm row is
    // rolled back too - no orphaned tenants.
    const { firmId, adminId } = await sql.begin(async (tx) => {
      const [firmRow] = await tx<{ id: string }[]>`
        insert into firms (name, seats, plan_tier)
        values (${input.name}, ${input.seats}, ${input.plan})
        returning id
      `;
      const newFirmId = firmRow!.id;

      await tx`
        insert into firm_branding (firm_id, display_name)
        values (${newFirmId}::uuid, ${input.name})
      `;
      await tx`
        insert into feature_flags (firm_id, module, enabled)
        select ${newFirmId}::uuid, m, true
        from unnest(${ALL_MODULES as unknown as string[]}::text[]) as m
      `;

      const [userRow] = await tx<{ id: string }[]>`
        insert into users (firm_id, name, email, role, role_id, is_superadmin, password_hash, status)
        values (
          ${newFirmId}::uuid,
          ${adminName},
          ${adminEmail},
          ${'Firm Admin'},
          ${adminRoleRow.id}::uuid,
          ${false},
          ${passwordHash},
          ${'active'}::user_status
        )
        returning id
      `;
      return { firmId: newFirmId, adminId: userRow!.id };
    });

    // Audit trail - write outside the firm tx so a failed audit doesn't
    // roll back tenant creation.
    await auditService.write({
      actorUserId: actor.id, actorEmail: actor.email,
      action: 'firm.create', targetType: 'firm', targetId: firmId,
      payload: {
        name: input.name, seats: input.seats, plan: input.plan,
        adminEmail, adminId, passwordSource: generated ? 'generated' : 'supplied',
      },
    });

    const detail = await this.getFirm(firmId);
    if (!detail) throw new Error('Firm vanished after create');
    return {
      firm: detail,
      admin: {
        id: adminId,
        email: adminEmail,
        name: adminName,
        ...(generated ? { tempPassword: plaintextPassword } : {}),
      },
    };
  },

  async updateFirm(id: string, patch: AdminUpdateFirmRequest, actor: { id: string; email: string }): Promise<FirmSummary> {
    const sql = db();
    if (!sql) throw new Error('Database not configured');
    await sql`
      update firms set
        name   = coalesce(${patch.name ?? null}, name),
        seats  = coalesce(${patch.seats ?? null}, seats),
        status = coalesce(${patch.status ?? null}::firm_status, status),
        suspended_at = case
          when ${patch.status ?? null}::firm_status = 'suspended' then now()
          when ${patch.status ?? null}::firm_status = 'active'    then null
          else suspended_at
        end
      where id = ${id}::uuid
    `;
    await auditService.write({
      actorUserId: actor.id, actorEmail: actor.email,
      action: patch.status === 'suspended' ? 'firm.suspend'
            : patch.status === 'active'    ? 'firm.reactivate'
            : 'firm.update',
      targetType: 'firm', targetId: id, payload: patch,
    });
    const detail = await this.getFirm(id);
    if (!detail) throw new Error('Firm not found after update');
    return detail;
  },

  /** Mark / unmark a firm "Internal / test account": left out of every admin
   *  number (lib/internal-accounts). Audited as firm.internal. */
  async setInternal(id: string, internal: boolean, actor: { id: string; email: string }): Promise<FirmSummary> {
    const sql = db();
    if (!sql) throw new Error('Database not configured');
    const [before] = await sql<{ internal: boolean }[]>`select coalesce(internal, false) as internal from firms where id = ${id}::uuid`;
    if (!before) throw new NotFoundError('Firm not found');
    await sql`
      update firms set internal = ${internal},
        internal_marked_by = ${actor.id}::uuid, internal_marked_at = now()
      where id = ${id}::uuid`;
    await auditService.write({
      actorUserId: actor.id, actorEmail: actor.email,
      action: 'firm.internal', targetType: 'firm', targetId: id, payload: { internal, before: before.internal },
    });
    const detail = await this.getFirm(id);
    if (!detail) throw new NotFoundError('Firm not found');
    return detail;
  },

  async deleteFirm(id: string, actor: { id: string; email: string }): Promise<void> {
    const sql = db();
    if (!sql) throw new Error('Database not configured');
    await sql`delete from firms where id = ${id}::uuid`;
    await auditService.write({
      actorUserId: actor.id, actorEmail: actor.email,
      action: 'firm.delete', targetType: 'firm', targetId: id, payload: null,
    });
  },

  // ---- plan ---------------------------------------------------------------

  /** Update a firm's plan. Plan changes shift the Layer-1 (`plan_features`)
   *  set every user in that firm sees, so we drop the entire permissions
   *  cache. Per-firm invalidation isn't supported by the cache today; on a
   *  multi-tenant deployment a per-firm-keyed cache or pub/sub would be a
   *  worthwhile refinement. */
  async updatePlan(id: string, patch: AdminUpdatePlanRequest, actor: { id: string; email: string }): Promise<FirmPlan> {
    const sql = db();
    if (!sql) throw new Error('Database not configured');
    // "Make free" (H47): free_plan alone left a firm whose trial had ended on
    // plan_status 'trial' with trial_ends_at in the past, so the plan gate
    // still said trial_expired. Making a firm free now also opens its free
    // launch clock (trial to FREE_PLAN_ENDS_AT, like sign-up) and marks it as
    // promised the free plan (free_launch), unless a status is set explicitly.
    const makeFree = patch.freePlan === true && patch.status === undefined;
    await sql`
      update firms set
        plan_tier   = coalesce(${patch.tier ?? null}::firm_plan_tier, plan_tier),
        plan_status = case when ${makeFree} then 'trial'::billing_status
                           else coalesce(${patch.status ?? null}::billing_status, plan_status) end,
        trial_ends_at = case when ${makeFree} then greatest(coalesce(trial_ends_at, '-infinity'), ${FREE_PLAN_ENDS_AT}::timestamptz)
                             else trial_ends_at end,
        free_launch = case when ${makeFree} then true else free_launch end,
        mrr_inr     = coalesce(${patch.mrrInr ?? null}, mrr_inr),
        free_plan   = coalesce(${patch.freePlan ?? null}::boolean, free_plan),
        -- A date (YYYY-MM-DD) from the admin form: the same day as stored keeps
        -- the stored value untouched; another day is saved as the end of that
        -- day in India. (firms.renews_at is a date column today, 0003; this
        -- stays right if it ever becomes a timestamptz.)
        renews_at   = case when ${patch.renewsAt === undefined ? 1 : 0}::int = 1 then renews_at
                           when ${patch.renewsAt ?? null}::date is null then null
                           when renews_at is not null and (renews_at at time zone 'UTC')::date = ${patch.renewsAt ?? null}::date then renews_at
                           else ((${patch.renewsAt ?? null}::date + 1)::timestamp at time zone 'Asia/Kolkata') - interval '1 second' end,
        credit_allowance = case when ${patch.creditAllowance === undefined ? 1 : 0}::int = 1
                           then credit_allowance
                           else ${patch.creditAllowance ?? null}::numeric end
      where id = ${id}::uuid
    `;
    // Plan tier change → every user in the firm has a different feature set.
    // The cache is process-local and doesn't support per-firm keys yet, so
    // the safe move is a full clear.
    if (patch.tier !== undefined || patch.freePlan !== undefined) {
      invalidatePermissionsCache();
    }
    // Any plan-state change (status / renews_at / tier) invalidates the
    // requireActivePlan cache so the 402 gate takes effect on the next
    // request rather than waiting up to 60s for the TTL to expire. Same
    // process-local + no-per-firm-key constraint, so we clear globally.
    if (
      patch.status !== undefined ||
      patch.renewsAt !== undefined ||
      patch.tier !== undefined ||
      patch.freePlan !== undefined
    ) {
      invalidatePlanStatusCache();
    }
    await auditService.write({
      actorUserId: actor.id, actorEmail: actor.email,
      action: 'firm.plan.update', targetType: 'firm', targetId: id, payload: patch,
    });
    const rows = await sql<Array<Pick<FirmRow, 'plan_tier' | 'plan_status' | 'mrr_inr' | 'renews_at' | 'credit_allowance'>>>`
      select plan_tier, plan_status, mrr_inr, renews_at, credit_allowance from firms where id = ${id}::uuid limit 1
    `;
    const r = rows[0];
    if (!r) throw new Error('Firm not found');
    return {
      tier: r.plan_tier,
      status: r.plan_status,
      mrrInr: Number(r.mrr_inr ?? 0),
      renewsAt: r.renews_at ? r.renews_at.toISOString().slice(0, 10) : null,
      creditAllowance: r.credit_allowance == null ? null : Number(r.credit_allowance),
    };
  },

  // ---- flags --------------------------------------------------------------

  async updateFlags(id: string, patch: AdminUpdateFlagsRequest, actor: { id: string; email: string }): Promise<FeatureFlag[]> {
    const sql = db();
    if (!sql) throw new Error('Database not configured');
    await sql.begin(async (tx) => {
      for (const f of patch.flags) {
        await tx`
          insert into feature_flags (firm_id, module, enabled)
          values (${id}::uuid, ${f.module}, ${f.enabled})
          on conflict (firm_id, module) do update set enabled = excluded.enabled, updated_at = now()
        `;
      }
    });
    await auditService.write({
      actorUserId: actor.id, actorEmail: actor.email,
      action: 'firm.flags.update', targetType: 'firm', targetId: id, payload: { flags: patch.flags },
    });
    const rows = await sql<FlagRow[]>`select module, enabled, updated_at from feature_flags where firm_id = ${id}::uuid`;
    return withDefaults(rows);
  },

  // ---- branding -----------------------------------------------------------

  async updateBranding(id: string, patch: AdminUpdateBrandingRequest, actor: { id: string; email: string }): Promise<FirmBranding> {
    const sql = db();
    if (!sql) throw new Error('Database not configured');
    await sql`
      insert into firm_branding (firm_id, display_name, logo_url, accent_color)
      values (
        ${id}::uuid,
        ${patch.displayName ?? ''},
        ${patch.logoUrl ?? null},
        ${patch.accentColor ?? null}
      )
      on conflict (firm_id) do update set
        display_name = coalesce(nullif(${patch.displayName ?? null}, ''), firm_branding.display_name),
        logo_url     = case when ${patch.logoUrl === undefined ? 1 : 0}::int = 1 then firm_branding.logo_url     else ${patch.logoUrl ?? null} end,
        accent_color = case when ${patch.accentColor === undefined ? 1 : 0}::int = 1 then firm_branding.accent_color else ${patch.accentColor ?? null} end,
        updated_at   = now()
    `;
    await auditService.write({
      actorUserId: actor.id, actorEmail: actor.email,
      action: 'firm.branding.update', targetType: 'firm', targetId: id, payload: patch,
    });
    const rows = await sql<BrandingRow[]>`
      select firm_id, display_name, logo_url, accent_color from firm_branding where firm_id = ${id}::uuid limit 1
    `;
    const fname = await sql<{ name: string }[]>`select name from firms where id = ${id}::uuid limit 1`;
    return rowToBranding(rows[0], fname[0]?.name ?? '');
  },

  // ---- users (cross-firm) -------------------------------------------------

  async listUsers(filter: { firmId?: string | null; status?: UserStatus; q?: string } = {}): Promise<AdminUserSummary[]> {
    const sql = db();
    if (!sql) return [];
    const lists = internalLists();
    const rows = await sql<(UserRow & ListUserExtras)[]>`
      select u.id, u.name, u.email, u.role, u.is_superadmin, u.firm_id,
             f.name as firm_name, u.status, u.created_at, u.last_seen_at,
             u.phone, u.phone_verified_at, u.google_sub,
             u.account_type, u.enrolment, u.primary_court, u.practice_areas,
             u.city, u.state, u.college, u.study_year, u.team_size, u.came_from,
             f.plan_tier, f.plan_status, coalesce(f.free_plan, false) as free_plan, f.trial_ends_at,
             f.renews_at, f.billing_cycle, f.selected_plan,
             u.id_document_type, u.id_document_number, (u.id_document_key is not null) as has_id_document,
             u.bar_council, u.bar_verification_status,
             u.gstin, u.address_line, u.pincode,
             (u.totp_secret is not null) as mfa_enrolled, u.sales_role,
             ${internalUser(sql, 'u', lists)} as internal, ${internalUserReason(sql, 'u', lists)} as internal_reason,
             ${userLastActive(sql, 'u')} as last_active_at, ${userLastActiveDayOnly(sql, 'u')} as last_active_day_only,
             -- The firm's one status (lib/firm-status), for the Plan column.
             f.status as firm_status, f.created_at as firm_created_at, f.mrr_inr, f.custom_plan_name, ${internalFirm(sql, 'f', lists)} as firm_internal,
             ${firmStatusColumns(sql)}
      from users u
      left join firms f on f.id = u.firm_id
      ${firmOwnerJoin(sql)}
      where (${filter.firmId ?? null}::uuid is null or u.firm_id = ${filter.firmId ?? null}::uuid)
        and (${filter.status ?? null}::user_status is null or u.status = ${filter.status ?? null}::user_status)
        and (
          ${filter.q ?? null}::text is null
          or lower(u.name) like '%' || lower(${filter.q ?? null}) || '%'
          or lower(u.email) like '%' || lower(${filter.q ?? null}) || '%'
          or u.phone like '%' || ${filter.q ?? null} || '%'
        )
      order by u.created_at desc
      limit 500
    `;
    const storage = await storageUsageService.bytesByFirm();
    return rows.map((r) => {
      const st = r.firm_id ? firmCustomerStatus({
        internal: !!r.firm_internal, user_count: r.user_count ?? 0, status: r.firm_status ?? null, plan_status: r.plan_status ?? null,
        free_plan: r.free_plan ?? null, complimentary: r.complimentary ?? null, complimentary_until: r.complimentary_until ?? null,
        complimentary_ended_at: r.complimentary_ended_at ?? null, complimentary_note: r.complimentary_note ?? null,
        renews_at: r.renews_at ?? null, mrr_inr: r.mrr_inr ?? null, trial_ends_at: r.trial_ends_at ?? null,
        owner_onboarded_at: r.owner_onboarded_at ?? null, created_at: r.firm_created_at ?? r.created_at, payment_problem: r.payment_problem ?? false,
        payment_not_applied: r.payment_not_applied ?? false,
      }) : null;
      return {
        ...rowToUserSummary(r),
        storageBytes: r.firm_id ? storage.get(r.firm_id) ?? 0 : 0,
        storageLimitBytes: r.free_plan ? FREE_STORAGE_LIMIT_BYTES : null,
        mfaEnrolled: r.mfa_enrolled === true,
        internal: !!r.internal,
        internalReason: (r.internal_reason ?? null) as AdminUserSummary['internalReason'],
        ...lastActiveFields(r.last_active_at, r.last_active_day_only),
        firmStatus: st?.status ?? null,
        firmStatusLabel: st?.label ?? null,
        planName: r.firm_id ? planName(r.selected_plan ?? null, r.custom_plan_name ?? null, r.free_plan ?? null) : null,
      };
    });
  },

  // ---- free launch plan switches -------------------------------------------

  async freePlanSwitches(): Promise<FreePlanSwitchState[]> {
    const sql = db();
    const enabled = await loadFreePlanSwitches();
    const updated = new Map<string, Date>();
    if (sql) {
      const rows = await sql<{ switch_key: string; updated_at: Date }[]>`select switch_key, updated_at from free_plan_switches`;
      for (const r of rows) updated.set(r.switch_key, r.updated_at);
    }
    return FREE_PLAN_SWITCHES.map((s) => ({
      ...s,
      enabled: enabled[s.key],
      updatedAt: updated.get(s.key)?.toISOString() ?? null,
    }));
  },

  async setFreePlanSwitch(key: FreePlanSwitch, enabled: boolean, actor: { id: string; email: string }): Promise<FreePlanSwitchState[]> {
    const sql = db();
    if (!sql) throw new Error('Database not configured');
    await sql`
      insert into free_plan_switches (switch_key, enabled, updated_at, updated_by)
      values (${key}, ${enabled}, now(), ${actor.id}::uuid)
      on conflict (switch_key) do update
        set enabled = excluded.enabled, updated_at = now(), updated_by = excluded.updated_by
    `;
    // Every free account's feature set changes at once.
    invalidatePermissionsCache();
    await auditService.write({
      actorUserId: actor.id, actorEmail: actor.email,
      action: 'free_plan.switch.update', targetType: 'platform', targetId: null, payload: { key, enabled },
    });
    return this.freePlanSwitches();
  },

  async updateUser(id: string, patch: AdminUpdateUserRequest, actor: { id: string; email: string }): Promise<AdminUserSummary> {
    const sql = db();
    if (!sql) throw new Error('Database not configured');

    // Last-admin protection (spec §10): block any change that would leave
    // the firm without an active Firm Admin. The check and the update run
    // inside the same transaction with `for update` row locks so two
    // concurrent demotions can't both pass.
    const becomingNonAdmin = patch.role !== undefined && patch.role !== 'Firm Admin';
    const becomingInactive = patch.status === 'suspended' || patch.status === 'deactivated';
    const movingFirms      = patch.firmId !== undefined;

    await sql.begin(async (tx) => {
      if (becomingNonAdmin || becomingInactive || movingFirms) {
        await assertNotLastFirmAdmin({ userId: id }, tx);
      }
      if (patch.isSuperadmin === false || becomingInactive) {
        await assertSuperadminRemovable(tx, id, actor.id);
      }
      await tx`
        update users set
          role          = coalesce(${patch.role ?? null}, role),
          status        = coalesce(${patch.status ?? null}::user_status, status),
          is_superadmin = coalesce(${patch.isSuperadmin ?? null}, is_superadmin),
          firm_id       = case when ${patch.firmId === undefined ? 1 : 0}::int = 1
                               then firm_id
                               else ${patch.firmId ?? null}::uuid end,
          suspended_at  = case
            when ${patch.status ?? null}::user_status = 'suspended' then now()
            when ${patch.status ?? null}::user_status = 'active'    then null
            else suspended_at
          end
        where id = ${id}::uuid
      `;
    });
    invalidatePermissionsCache(id);
    invalidateTenantCache(id);
    dropSuperadminCache(id);
    await auditService.write({
      actorUserId: actor.id, actorEmail: actor.email,
      action: patch.status === 'suspended' ? 'user.suspend'
            : patch.status === 'active'    ? 'user.reactivate'
            : 'user.update',
      targetType: 'user', targetId: id, payload: patch,
    });
    const rows = await sql<UserRow[]>`
      select u.id, u.name, u.email, u.role, u.is_superadmin, u.firm_id,
             f.name as firm_name, u.status, u.created_at, u.last_seen_at,
             u.phone, u.phone_verified_at, u.google_sub,
             u.account_type, u.enrolment, u.primary_court, u.practice_areas,
             u.city, u.state, u.college, u.study_year, u.team_size, u.came_from,
             f.plan_tier, f.plan_status, coalesce(f.free_plan, false) as free_plan, f.trial_ends_at,
             f.renews_at, f.billing_cycle, f.selected_plan,
             u.id_document_type, u.id_document_number, (u.id_document_key is not null) as has_id_document,
             u.bar_council, u.bar_verification_status,
             u.gstin, u.address_line, u.pincode
      from users u left join firms f on f.id = u.firm_id
      where u.id = ${id}::uuid limit 1
    `;
    const r = rows[0];
    if (!r) throw new Error('User not found');
    return rowToUserSummary(r);
  },

  /** Deletes the user. The only member of a firm (every self sign-up has its
   *  own firm) takes the firm with them, since users.firm_id is ON DELETE
   *  RESTRICT and an empty firm has no one left to own it. A firm with
   *  invoices is kept (tax records). */
  async deleteUser(id: string, actor: { id: string; email: string }): Promise<void> {
    const sql = db();
    if (!sql) throw new Error('Database not configured');
    let deletedFirmId: string | null = null;
    let noteFiles: Array<string | null> = [];
    try {
      await sql.begin(async (tx) => {
        const [u] = await tx<Array<{ firm_id: string | null; is_superadmin: boolean; others: number; invoices: number }>>`
          select u.firm_id, u.is_superadmin,
                 (select count(*)::int from users o where o.firm_id = u.firm_id and o.id <> u.id) as others,
                 (select count(*)::int from subscription_invoices i where i.firm_id = u.firm_id) as invoices
          from users u where u.id = ${id}::uuid
        `;
        if (!u) return;
        const soleMember = !!u.firm_id && u.others === 0 && !u.is_superadmin;
        if (soleMember && u.invoices > 0) {
          throw badRequest('This account has invoices, which must be kept for tax records. Suspend it instead of deleting.');
        }
        if (!soleMember) await assertNotLastFirmAdmin({ userId: id }, tx);
        await assertSuperadminRemovable(tx, id, actor.id);
        // my-notes: this person's notes on no case go with them only from a
        // firm nobody else is in (their own firm as sole member, or an
        // earlier firm now empty). In a firm with others they stay with the
        // firm (owner 2026-12-30), so, like notes on a case, they keep the
        // account: suspend or deactivate it instead, and firm admins can add
        // them to a case.
        noteFiles = (await tx<Array<{ storage_key: string | null }>>`
          delete from case_notes n
          where n.author_user_id = ${id}::uuid and n.case_id is null
            and not exists (select 1 from users o where o.firm_id = n.firm_id and o.id <> ${id}::uuid)
          returning n.storage_key`).map((r) => r.storage_key);
        await tx`delete from users where id = ${id}::uuid`;
        if (soleMember) {
          // The firm's other note files (former members', notes on cases)
          // go with it; the rows go by the firm's cascade.
          for (const r of await tx<Array<{ storage_key: string }>>`select storage_key from case_notes where firm_id = ${u.firm_id}::uuid and storage_key is not null`) noteFiles.push(r.storage_key);
          await tx`delete from firms where id = ${u.firm_id}::uuid`;
          deletedFirmId = u.firm_id;
        }
      });
    } catch (err) {
      // 23503: a row that must be kept still points at the user or firm
      // (case notes, uploads, reports). P0001: a table that refuses changes.
      const code = (err as { code?: string }).code;
      if (code === '23503' || code === 'P0001') {
        throw badRequest('This account still has records that must be kept (for example case notes, uploads or reports). Deactivate it instead of deleting (suspend it only if the person is coming back): the notes of a deactivated member stay with the firm.');
      }
      throw err;
    }
    await removeNoteFiles(noteFiles);
    invalidatePermissionsCache(id);
    invalidateTenantCache(id);
    dropSuperadminCache(id);
    await auditService.write({
      actorUserId: actor.id, actorEmail: actor.email,
      action: 'user.delete', targetType: 'user', targetId: id,
      payload: deletedFirmId ? { firmDeleted: deletedFirmId } : null,
    });
  },

  /** Generate a random temp password, hash it, store it, and return the
   *  plaintext to the admin so they can communicate it out-of-band. In real
   *  prod this would email a reset link instead. */
  async resetUserPassword(id: string, actor: { id: string; email: string }): Promise<{ tempPassword: string }> {
    const sql = db();
    if (!sql) throw new Error('Database not configured');
    const tempPassword = randomStrongPassword();
    const hash = await bcrypt.hash(tempPassword, 10);
    await sql`update users set password_hash = ${hash} where id = ${id}::uuid`;
    await auditService.write({
      actorUserId: actor.id, actorEmail: actor.email,
      action: 'user.password_reset', targetType: 'user', targetId: id, payload: null,
    });
    return { tempPassword };
  },

  // ---- platform stats -----------------------------------------------------

  async platformStats(): Promise<PlatformStats> {
    const sql = db();
    if (!sql) {
      return {
        firms: { total: 0, active: 0, suspended: 0 },
        users: { total: 0, active: 0, superadmins: 0 },
        mrrInr: 0, caseCount: 0, recentAudit: [],
      };
    }
    // Last-30-day AI usage summary for the dashboard cards. Window is computed
    // here (Date.now is fine server-side) and handed to the report service.
    // The last 30 India calendar days (today and the 29 before), like the AI usage page's "30 days".
    const { start: aiStart, end: aiEnd } = istLastDays(30);

    // Real customers only: internal / test firms and users (lib/internal-accounts)
    // are left out; the superadmin count stays as it is.
    const l = internalLists();
    // Firms with no users at all are left out of the firm totals (counted apart).
    const [firmCounts, userCounts, mrr, cases, recentAudit, aiUsage] = await Promise.all([
      sql<Array<{ total: number; active: number; suspended: number; no_users: number; internal: number }>>`
        select (count(*) filter (where ${firmHasUsers(sql)}))::int as total,
               count(*) filter (where f.status = 'active' and ${firmHasUsers(sql)})::int as active,
               count(*) filter (where f.status = 'suspended' and ${firmHasUsers(sql)})::int as suspended,
               (count(*) filter (where not ${firmHasUsers(sql)}))::int as no_users,
               (select count(*) from firms fi where ${internalFirm(sql, 'fi', l)})::int as internal
        from firms f where not ${internalFirm(sql, 'f', l)}
      `,
      sql<Array<{ total: number; active: number; superadmins: number }>>`
        select (count(*) filter (where not ${internalUser(sql, 'u', l)}))::int as total,
               (count(*) filter (where u.status = 'active' and not ${internalUser(sql, 'u', l)}))::int as active,
               count(*) filter (where u.is_superadmin)::int as superadmins
        from users u
      `,
      // Plans paid for and still running (not expired, free-launch or ₹0), real customers.
      sql<Array<{ mrr: number }>>`select coalesce(sum(f.mrr_inr), 0)::int as mrr from firms f
        where ${sql.unsafe(PAID_NOW)} and not ${internalFirm(sql, 'f', l)}`,
      // Matters that are not deleted, in real customers' firms.
      sql<Array<{ cases: number }>>`select count(*)::int as cases from cases c join firms f on f.id = c.firm_id
        where c.deleted_at is null and not ${internalFirm(sql, 'f', l)}`,
      // With names (firm / user / template), like the Audit log page.
      auditService.list({ limit: 10 }).then((e) => auditNamesService.decorate(e)),
      aiUsageReportService.summary(aiStart, aiEnd),
    ]);
    return {
      firms: { total: firmCounts[0]?.total ?? 0, active: firmCounts[0]?.active ?? 0, suspended: firmCounts[0]?.suspended ?? 0 },
      noUserFirms: firmCounts[0]?.no_users ?? 0,
      internalFirms: firmCounts[0]?.internal ?? 0,
      users: userCounts[0] ?? { total: 0, active: 0, superadmins: 0 },
      mrrInr: mrr[0]?.mrr ?? 0,
      caseCount: cases[0]?.cases ?? 0,
      recentAudit,
      aiUsage,
    };
  },
};
