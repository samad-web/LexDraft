import { useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { Select, Skeleton } from '@lexdraft/ui';
import type { AdminUserSummary, UserStatus } from '@lexdraft/types';
import { adminApi } from '../api';
import { campaignText, cameFromLabel, cameFromRaw } from '../came-from-label';
import { useAdminUsers, useDeleteUser, useResetMfa, useResetPassword, useSetFirmFreePlan, useUpdateUser } from '../queries';
import { activityTrackingNote, fmtAdminDate, noActivityText } from '../dates';
import { RowMenu, type RowMenuItem } from '../RowMenu';
import { istToday } from '../ist-today';
import './admin-fix2-a.css';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { useAuthStore } from '@/store/auth';
import { useUIStore } from '@/store/ui';
import { useConfirm } from '@/components/ConfirmDialog';
import { Pagination } from '@/components/Pagination';
import { usePagination } from '@/hooks/usePagination';

type TypeFilter = '' | 'advocate' | 'student' | 'firm' | 'free';
type SortKey = 'newest' | 'storage' | 'active';

function formatBytes(n: number): string {
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(n < 10 * 1024 * 1024 ? 1 : 0)} MB`;
  return `${(n / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

const formatDate = (iso: string | null | undefined): string => fmtAdminDate(iso);

const ACCOUNT_TYPE_LABEL: Record<NonNullable<AdminUserSummary['accountType']>, string> = {
  advocate: 'ADVOCATE',
  student: 'STUDENT',
  firm: 'FIRM',
};

export function planLabel(u: Pick<AdminUserSummary, 'freePlan' | 'planStatus' | 'planTier' | 'trialEndsAt'>): string {
  // No end date: say nothing about one (it read "Solo trial · ends -").
  if (u.freePlan) return u.trialEndsAt ? `Free · till ${formatDate(u.trialEndsAt)}` : 'Free plan';
  if (u.planStatus === 'trial') {
    const name = u.planTier ? `${u.planTier} trial` : 'Trial';
    return u.trialEndsAt ? `${name} · ends ${formatDate(u.trialEndsAt)}` : name;
  }
  if (!u.planTier) return '—';
  return u.planStatus && u.planStatus !== 'active' ? `${u.planTier} · ${u.planStatus.replace('_', ' ')}` : u.planTier;
}

/** Plan column (fix round 2): from the firm's one status, so it reads the
 *  same as the Firms and Billing pages. Falls back to planLabel() for rows
 *  from an older API that has no firm status. */
export function usersPlanText(u: Pick<AdminUserSummary, 'freePlan' | 'planStatus' | 'planTier' | 'trialEndsAt' | 'firmStatus' | 'firmStatusLabel' | 'planName'>): string {
  if (!u.firmStatus) return planLabel(u);
  const label = u.firmStatusLabel ?? '';
  // The API sends "—" for a firm with no plan picked: treat it as no name.
  const name = u.planName?.trim().replace(/^[—–-]$/, '') || '';
  switch (u.firmStatus) {
    case 'paying': return name ? `${name} · Paying` : 'Paying';
    case 'trial': return name ? `${name} · ${label || 'Trial'}` : label || 'Trial';
    case 'unpaid': return `${name || 'No plan picked'} · Never paid`;
    default: return label || '—';
  }
}

/** Last time we saw them do anything: the API's latest of sign-in, AI use
 *  and active days, else the old last-seen time. */
export const lastActive = (u: Pick<AdminUserSummary, 'lastActiveAt' | 'lastSeenAt'>): string | null =>
  u.lastActiveAt ?? u.lastSeenAt ?? null;

/** "Active 29 Dec 2026" by the India calendar day; nothing recorded: "Not tracked before 29 Dec 2026"
 *  for an account made before tracking started, else "No activity yet" (review round 5). */
export function activeLine(u: Pick<AdminUserSummary, 'lastActiveAt' | 'lastSeenAt'> & { createdAt?: string | null }): string {
  const at = lastActive(u);
  return at ? `Active ${formatDate(at)}` : noActivityText(u.createdAt); // fmtAdminDate is the India day
}

const INTERNAL_REASON_LABEL: Record<NonNullable<AdminUserSummary['internalReason']>, string> = {
  superadmin: 'a DifAi superadmin',
  sales_team: 'on the DifAi sales team',
  company_email: 'a company email address (difai.in, sirahdigital.in)',
  test_list: 'on the test email / phone list',
  firm: 'their firm is marked internal / test',
};
export const internalTitle = (u: Pick<AdminUserSummary, 'internalReason'>): string =>
  `Internal / test: ${u.internalReason ? INTERNAL_REASON_LABEL[u.internalReason] : 'left out'}. Not in any customer number.`;

/** "On free plan" filter: the launch plan or a free (complimentary) account. */
export const isFreeUser = (u: Pick<AdminUserSummary, 'freePlan' | 'firmStatus'>): boolean =>
  !!u.freePlan || u.firmStatus === 'free';

/** Status pill text, only when not active ("Suspended", "Deactivated"). */
export const statusPill = (s: AdminUserSummary['status']): string | null =>
  s === 'active' ? null : s.charAt(0).toUpperCase() + s.slice(1);

/** Second line under the name: who they are, from the sign-up profile. */
function profileLine(u: AdminUserSummary): string {
  const parts = u.accountType === 'student'
    ? [u.college, u.studyYear]
    : [u.enrolment, u.primaryCourt, u.practiceAreas, u.teamSize ? `${u.teamSize} people` : null];
  const place = [u.city, u.state].filter(Boolean).join(', ');
  return [...parts, place].filter(Boolean).join(' · ');
}

const BAR_STATUS_LABEL: Record<string, string> = {
  verified: 'Verified',
  inactive: 'On the roll but not practising',
  not_found: 'Not found on the roll',
  name_mismatch: 'Name does not match the roll',
  unavailable: 'Council site did not answer',
  unsupported: 'Council has no automatic check',
};
const ID_DOC_LABEL: Record<string, string> = {
  bar_council_id: 'Bar Council ID card',
  enrolment_certificate: 'Enrolment certificate',
  student_id: 'Student ID card',
  aadhaar: 'Aadhaar',
  pan: 'PAN card',
};
/** Profile step after payment (owner 2026-12-25): finished once the ID is in. */
const profileStatus = (u: AdminUserSummary): string =>
  !u.accountType ? '' : u.idDocumentNumber ? 'Finished' : 'Not finished yet';

/** Second line under the name in the table: type · firm · city · Bar check. */
export function rowSubLine(u: AdminUserSummary): string {
  const type = u.accountType ? ACCOUNT_TYPE_LABEL[u.accountType].charAt(0) + ACCOUNT_TYPE_LABEL[u.accountType].slice(1).toLowerCase() : null;
  const bar = u.barCouncil ? (u.barVerificationStatus === 'verified' ? 'Bar verified' : 'Bar not verified') : null;
  // A solo advocate's firm is "Adv. <their name>": skip it, it repeats the name.
  const firm = u.firmName && !u.firmName.toLowerCase().includes(u.name.toLowerCase()) ? u.firmName : null;
  return [type ?? u.role, firm, u.city || u.state, bar].filter(Boolean).join(' · ');
}

const barStatus = (u: AdminUserSummary): string =>
  u.barVerificationStatus ? BAR_STATUS_LABEL[u.barVerificationStatus] ?? u.barVerificationStatus : u.barCouncil ? 'Not checked yet' : '';

/** Every sign-up detail, in the order the panel and the CSV show them. */
function detailRows(u: AdminUserSummary): [string, string][] {
  return [
    ['Name', u.name],
    ['Email', u.email],
    ['WhatsApp', u.phone ?? ''],
    ['WhatsApp verified', u.phoneVerifiedAt ? formatDate(u.phoneVerifiedAt) : ''],
    ['Account type', u.accountType ? ACCOUNT_TYPE_LABEL[u.accountType] : ''],
    ['Role', u.role],
    ['Firm', u.firmName ?? ''],
    ['Enrolment no.', u.enrolment ?? ''],
    ['Bar Council', u.barCouncil ?? ''],
    ['Bar Council check', barStatus(u)],
    ['Primary court', u.primaryCourt ?? ''],
    ['Practice areas', u.practiceAreas ?? ''],
    ['College', u.college ?? ''],
    ['Year of study', u.studyYear ?? ''],
    ['Team size', u.teamSize ?? ''],
    ['City', u.city ?? ''],
    ['State', u.state ?? ''],
    // Verification step of the profile (owner 2026-12-25: everything the
    // user fills in after payment shows here and in the CSV).
    ['Profile', profileStatus(u)],
    ['ID document', u.idDocumentType ? ID_DOC_LABEL[u.idDocumentType] ?? u.idDocumentType : ''],
    ['ID number', u.idDocumentNumber ?? ''],
    ['ID file', u.hasIdDocument ? 'Uploaded' : ''],
    ['GSTIN', u.gstin ?? ''],
    ['Address', u.addressLine ?? ''],
    ['PIN code', u.pincode ?? ''],
    ['Plan', usersPlanText(u)],
    ['Internal / test', u.internal ? `Yes: ${u.internalReason ? INTERNAL_REASON_LABEL[u.internalReason] : 'left out'}` : ''],
    ['Plan chosen at sign-up', u.selectedPlan ? u.selectedPlan.charAt(0).toUpperCase() + u.selectedPlan.slice(1) : ''],
    ['Billing cycle', u.billingCycle === 'annual' ? 'Yearly' : u.billingCycle === 'monthly' ? 'Monthly' : ''],
    ['Renews on', u.renewsAt ? formatDate(u.renewsAt) : ''],
    ['Storage used', formatBytes(u.storageBytes ?? 0)],
    ['Storage limit', u.storageLimitBytes ? formatBytes(u.storageLimitBytes) : 'Unlimited'],
    ['Sign-in method', u.signInMethod === 'google' ? 'Google' : 'Password'],
    ['Came from', cameFromLabel(u.cameFrom, u.cameFromChannel)],
    ['Sent by website', u.cameFrom?.ref ?? ''],
    ['First page visited', u.cameFrom?.landing ?? ''],
    ['Campaign tags', campaignText(u.cameFrom)],
    ['First visit', u.cameFrom?.firstSeen ? formatDate(u.cameFrom.firstSeen) : ''],
    ['Joined', formatDate(u.createdAt)],
    ['Last active', lastActive(u) ? formatDate(lastActive(u)) : ''],
    ['Status', u.status.charAt(0).toUpperCase() + u.status.slice(1)],
  ];
}

function downloadCsv(users: AdminUserSummary[]) {
  if (users.length === 0) return;
  const cell = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  const header = detailRows(users[0]!).map(([k]) => k);
  const lines = [header, ...users.map((u) => detailRows(u).map(([, v]) => v))].map((r) => r.map(cell).join(','));
  // BOM so Excel opens the file as UTF-8.
  const blob = new Blob(['\ufeff' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `lexdraft-users-${istToday()}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
}

/** Opens the uploaded ID in a new tab (a 5-minute link). The tab opens first
 *  so the browser does not block it as a pop-up. */
async function openIdDocument(userId: string): Promise<void> {
  const tab = window.open('', '_blank');
  try {
    const url = await adminApi.idDocumentLink(userId);
    if (tab) tab.location.href = url; else window.location.href = url;
  } catch {
    tab?.close();
    window.alert('The ID file could not be opened. Try again.');
  }
}

export function UsersView() {
  const navigate = useNavigate();
  // ?q= prefills the search (links from Live users and the Overview).
  const [params] = useSearchParams();
  const [q, setQ] = useState(() => params.get('q') ?? '');
  const [status, setStatus] = useState<UserStatus | ''>('');
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('');
  const [sort, setSort] = useState<SortKey>('newest');
  const { data: allUsers = [], isLoading } = useAdminUsers({ q: q || undefined, status: status || undefined });
  const [stateFilter, setStateFilter] = useState('');
  const states = useMemo(
    () => [...new Set(allUsers.map((u) => u.state?.trim()).filter((s): s is string => !!s))].sort(),
    [allUsers],
  );
  const users = useMemo(() => {
    const filtered = allUsers.filter((u) =>
      (!typeFilter ? true : typeFilter === 'free' ? isFreeUser(u) : u.accountType === typeFilter)
      && (!stateFilter ? true : stateFilter === '-' ? !u.state?.trim() : u.state?.trim() === stateFilter));
    if (sort === 'storage') return [...filtered].sort((a, b) => (b.storageBytes ?? 0) - (a.storageBytes ?? 0));
    if (sort === 'active') return [...filtered].sort((a, b) => (lastActive(b) ?? '').localeCompare(lastActive(a) ?? ''));
    return filtered;
  }, [allUsers, typeFilter, stateFilter, sort]);
  const pager = usePagination(users);
  // Heading counts real users only; internal / sales team accounts are
  // still listed but counted apart (fix round 2).
  const internalCount = users.filter((u) => u.internal).length;
  const capped = allUsers.length >= 500;
  const setFirmFreePlan = useSetFirmFreePlan();
  const startImpersonation = useAuthStore((s) => s.startImpersonation);
  const qc = useQueryClient();
  const update = useUpdateUser();
  const del = useDeleteUser();
  const reset = useResetPassword();
  const mfaReset = useResetMfa();
  const showToast = useUIStore((s) => s.showToast);
  const confirm = useConfirm();
  const [resetResult, setResetResult] = useState<{ email: string; tempPassword: string } | null>(null);
  const [detail, setDetail] = useState<AdminUserSummary | null>(null);
  const phone = useMediaQuery('(max-width: 640px)');

  const handleImpersonate = async (u: AdminUserSummary) => {
    const ok = await confirm({
      title: `Impersonate ${u.email}?`,
      message: 'Your admin session will switch to this user and you will be navigated to their dashboard. Any actions you take will be performed as them.',
      confirmLabel: 'Impersonate',
      danger: true,
    });
    if (!ok) return;
    try {
      const grant = await adminApi.impersonate(u.id);
      // Wipe admin's cached payloads - the impersonated session must see
      // its own /dashboard, /me/usage, /me/features, etc.
      qc.clear();
      startImpersonation(grant.user, grant.token, { adminId: grant.originalAdminId, adminEmail: useAuthStore.getState().user?.email ?? '' });
      navigate('/app/dashboard');
    } catch (err) {
      showToast({ type: 'vermillion', text: `Failed to impersonate: ${(err as Error).message}` });
    }
  };

  const requestDelete = async (u: AdminUserSummary) => {
    const ok = await confirm({
      title: `Permanently delete ${u.email}?`,
      message: 'This will remove the user account and revoke their access. If they are the only person in their firm, the firm and its data are deleted too. This cannot be undone.',
      confirmLabel: 'Delete user',
      danger: true,
    });
    if (ok) {
      del.mutate(u.id, {
        onError: (err) => showToast({
          type: 'vermillion',
          text: (err as Error)?.message || `Couldn’t delete ${u.email}`,
        }),
      });
    }
  };

  // Two-step login recovery (lost phone and backup codes). Audit-logged.
  const handleMfaReset = async (u: AdminUserSummary) => {
    const ok = await confirm({
      title: `Reset two-step login for ${u.email}?`,
      message: 'Their authenticator app and backup codes stop working. They sign in with only their password or Google account and, if they are an admin, have 14 days to set up two-step login again. Only do this after you have confirmed who is asking.',
      confirmLabel: 'Reset two-step login',
      danger: true,
    });
    if (!ok) return;
    try {
      await mfaReset.mutateAsync(u.id);
      showToast({ type: 'sage', text: `Two-step login reset for ${u.email}` });
    } catch (err) {
      showToast({ type: 'vermillion', text: (err as Error)?.message || `Couldn’t reset two-step login for ${u.email}` });
    }
  };

  const toggleFreePlan = async (u: AdminUserSummary) => {
    if (!u.firmId) return;
    const ending = !!u.freePlan;
    const ok = await confirm({
      title: ending ? `Move ${u.name} off the free plan?` : `Put ${u.name} back on the free plan?`,
      message: ending
        ? 'Their account becomes a paid, active account on its current plan tier: the locked features follow that tier and the 1 GB storage limit is lifted. Set the plan and renewal on the firm page.'
        : 'Their account goes back to the free launch plan: the superadmin switches decide the locked features and storage is capped at 1 GB.',
      confirmLabel: ending ? 'End free plan' : 'Make free',
    });
    if (!ok) return;
    setFirmFreePlan.mutate(
      { firmId: u.firmId, freePlan: !ending },
      { onError: (err) => showToast({ type: 'vermillion', text: (err as Error)?.message || 'Couldn’t change the plan' }) },
    );
  };

  const resetPassword = async (u: AdminUserSummary) => {
    try {
      const r = await reset.mutateAsync(u.id);
      setResetResult({ email: u.email, tempPassword: r.tempPassword });
    } catch (err) {
      showToast({ type: 'vermillion', text: (err as Error)?.message || `Couldn’t reset password for ${u.email}` });
    }
  };
  const changeStatus = (u: AdminUserSummary, next: 'active' | 'suspended') => update.mutate(
    { id: u.id, patch: { status: next } },
    { onError: (err) => showToast({ type: 'vermillion', text: (err as Error)?.message || (next === 'active' ? 'Couldn’t reactivate user' : 'Couldn’t suspend user') }) },
  );

  /** Every row action, in menu order. On phones the safe ones stay as
   *  buttons and Impersonate / Delete go behind "More". */
  const rowActions = (u: AdminUserSummary): Array<RowMenuItem & { phoneVisible?: boolean; short?: string }> => [
    { label: 'Impersonate', hidden: !!u.isSuperadmin, onSelect: () => { void handleImpersonate(u); } },
    {
      label: u.freePlan ? 'End free plan' : 'Make free',
      hidden: !(u.firmId && !u.isSuperadmin && (u.freePlan || u.accountType === 'advocate' || u.accountType === 'student')),
      onSelect: () => { void toggleFreePlan(u); },
    },
    { label: 'Reset password', short: 'Reset pw', phoneVisible: true, onSelect: () => { void resetPassword(u); } },
    { label: 'Reset two-step login', hidden: !u.mfaEnrolled, onSelect: () => { void handleMfaReset(u); } },
    u.status === 'active'
      ? { label: 'Suspend', phoneVisible: true, onSelect: () => changeStatus(u, 'suspended') }
      : { label: 'Reactivate', phoneVisible: true, onSelect: () => changeStatus(u, 'active') },
    { label: 'Delete user', danger: true, onSelect: () => { void requestDelete(u); } },
  ].filter((i) => !i.hidden);

  return (
    <div className="col stagger" style={{ gap: 24 }}>
      <header>
        <div className="eyebrow" style={{ marginBottom: 8 }}>Users</div>
        <div className="acc-users-head" style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 12 }}>
          <h1 className="display-md">
            Cross-firm directory · {capped ? 'newest 500' : users.length - internalCount}
            {internalCount > 0 && (
              <span className="muted acc-users-internal-count"> (+{internalCount} internal / sales team)</span>
            )}
          </h1>
          <button type="button" className="btn btn-sm" disabled={users.length === 0} onClick={() => downloadCsv(users)}>
            Export CSV
          </button>
        </div>
      </header>

      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
        <input
          className="input"
          style={{ flex: 1, minWidth: 220 }}
          placeholder="Search by name, email or WhatsApp number…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <div style={{ width: 150 }}>
          <Select
            value={typeFilter}
            onChange={(v) => setTypeFilter(v as TypeFilter)}
            options={[
              { value: '', label: 'All accounts' },
              { value: 'advocate', label: 'Advocates' },
              { value: 'student', label: 'Law students' },
              { value: 'firm', label: 'Firms' },
              { value: 'free', label: 'Free (launch plan or free account)' },
            ]}
          />
        </div>
        <div style={{ width: 150 }}>
          <Select
            value={stateFilter}
            onChange={setStateFilter}
            options={[
              { value: '', label: 'All states' },
              ...states.map((s) => ({ value: s, label: s })),
              { value: '-', label: 'State not given' },
            ]}
          />
        </div>
        <div style={{ width: 150 }}>
          <Select
            value={sort}
            onChange={(v) => setSort(v as SortKey)}
            options={[
              { value: 'newest', label: 'Newest first' },
              { value: 'storage', label: 'Most storage' },
              { value: 'active', label: 'Recently active' },
            ]}
          />
        </div>
        <div style={{ width: 150 }}>
          <Select
            value={status}
            onChange={(v) => setStatus(v as UserStatus | '')}
            options={[
              { value: '', label: 'All statuses' },
              { value: 'active', label: 'Active' },
              { value: 'suspended', label: 'Suspended' },
              { value: 'deactivated', label: 'Deactivated' },
            ]}
          />
        </div>
      </div>

      {/* Seven columns that fit 1280 px: name with firm · city under it,
          contact, plan, came from, dates, status and one Manage menu
          (admin UX review 2026-12-29). Phones get cards (.tbl). */}
      <div className="acc-users-wrap">
      <table className="tbl acc-users-tbl" aria-busy={isLoading || undefined}>
        <colgroup>
          <col className="acc-users-c-name" />
          <col className="acc-users-c-contact" />
          <col className="acc-users-c-plan" />
          <col className="acc-users-c-from" />
          <col className="acc-users-c-dates" />
          <col className="acc-users-c-status" />
          <col className="acc-users-c-actions" />
        </colgroup>
        <thead>
          <tr>
            <th>Name</th>
            <th>Contact</th>
            <th>Plan</th>
            <th>Came from</th>
            <th>Joined</th>
            <th>Status</th>
            <th className="acc-users-actions-h"><span className="sr-only">Actions</span></th>
          </tr>
        </thead>
        <tbody>
          {isLoading ? Array.from({ length: 6 }, (_, i) => (
            <tr key={`sk-${i}`}>
              <td><Skeleton width={140} height={14} /><div style={{ marginTop: 6 }}><Skeleton width={180} height={11} /></div></td>
              <td><Skeleton width={170} height={12} /></td>
              <td><Skeleton width={90} height={13} /></td>
              <td><Skeleton width={90} height={13} /></td>
              <td><Skeleton width={80} height={13} /></td>
              <td><Skeleton width={56} height={20} radius="pill" /></td>
              <td><Skeleton width={80} height={28} /></td>
            </tr>
          )) : pager.slice.map((u) => {
            const sub = rowSubLine(u);
            const items = rowActions(u);
            return (
              <tr key={u.id}>
                <td>
                  <div className="acc-users-name">
                    <button type="button" className="acc-users-namebtn" onClick={() => setDetail(u)} title={`View all details for ${u.name}`}>
                      {u.name}
                    </button>
                    {u.isSuperadmin && <span className="badge badge-vermillion acc-users-chip">Super</span>}
                    {u.internal && !u.isSuperadmin && !u.salesRole && (
                      <span className="badge acc-users-chip" title={internalTitle(u)}>Internal</span>
                    )}
                    {u.salesRole && (
                      <span className="badge acc-users-chip" title={`DifAi sales team (${u.salesRole === 'manager' ? 'manager' : 'rep'}): internal, not in any customer number`}>DifAi sales team</span>
                    )}
                  </div>
                  {sub && <div className="acc-users-sub" title={profileLine(u) ? `${sub}\n${profileLine(u)}` : sub}>{sub}</div>}
                </td>
                <td>
                  <div className="acc-users-cell">
                    <div className="acc-users-ellipsis" title={u.email}>{u.email}</div>
                    <div className="acc-users-sub">
                      {u.phone
                        ? <a href={`https://wa.me/${u.phone.replace(/^\+/, '')}`} target="_blank" rel="noreferrer">{u.phone}</a>
                        : 'No WhatsApp'}
                      {u.signInMethod === 'google' ? ' · Google' : ''}
                    </div>
                  </div>
                </td>
                <td>
                  <div className="acc-users-cell">
                    <div className="acc-users-clamp">{usersPlanText(u)}</div>
                    {(u.storageBytes ?? 0) > 0 && (
                      <div className="acc-users-sub">
                        {formatBytes(u.storageBytes ?? 0)} used
                        {u.storageLimitBytes ? ` · ${Math.min(100, Math.round(((u.storageBytes ?? 0) / u.storageLimitBytes) * 100))}%` : ''}
                      </div>
                    )}
                  </div>
                </td>
                <td title={[cameFromLabel(u.cameFrom, u.cameFromChannel), cameFromRaw(u.cameFrom)].filter(Boolean).join('\n') || undefined}>
                  <div className="acc-users-cell acc-users-clamp">{cameFromLabel(u.cameFrom, u.cameFromChannel) || '—'}</div>
                </td>
                <td>
                  <div className="acc-users-cell">
                    <div>{formatDate(u.createdAt)}</div>
                    <div className="acc-users-sub">{activeLine(u)}</div>
                  </div>
                </td>
                <td>
                  {statusPill(u.status)
                    ? <span className="badge badge-vermillion acc-users-chip">{statusPill(u.status)}</span>
                    : <span className="acc-users-sub" title="The account is on: they can sign in">Can sign in</span>}
                </td>
                <td className="acc-users-actions">
                  {phone ? (
                    <div className="acc-users-phone-actions">
                      {items.filter((i) => i.phoneVisible).map((i) => (
                        <button key={i.label} type="button" className="btn btn-sm" onClick={i.onSelect}>{i.short ?? i.label}</button>
                      ))}
                      <RowMenu label="More" ariaLabel={`More actions for ${u.name}`} items={items.filter((i) => !i.phoneVisible)} />
                    </div>
                  ) : (
                    <RowMenu label="Manage" ariaLabel={`Manage ${u.name}`} items={items} />
                  )}
                </td>
              </tr>
            );
          })}
          {!isLoading && users.length === 0 && (
            <tr><td colSpan={7} className="muted" style={{ textAlign: 'center', padding: 32 }}>No users match.</td></tr>
          )}
        </tbody>
      </table>
      </div>
      <p className="muted acc-users-track-note">{activityTrackingNote()}</p>
      {!isLoading && users.length > 0 && (
        <Pagination
          page={pager.page}
          totalPages={pager.totalPages}
          total={pager.total}
          pageSize={pager.pageSize}
          onChange={pager.setPage}
        />
      )}

      {detail && (
        <div
          role="dialog"
          aria-label={`Details for ${detail.name}`}
          style={{
            position: 'fixed', inset: 0, background: 'var(--scrim)',
            display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 50,
          }}
          onClick={() => setDetail(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              background: 'var(--bg-base)', border: '1px solid var(--border-default)',
              borderRadius: 'var(--radius-lg)', padding: 28, width: 560, maxWidth: 'calc(100vw - 32px)',
              maxHeight: 'calc(100vh - 64px)', overflowY: 'auto',
            }}
          >
            <div className="eyebrow">User details</div>
            <h3 className="display" style={{ fontSize: 20, fontWeight: 600, marginTop: 4 }}>{detail.name}</h3>
            <table className="tbl" style={{ marginTop: 16 }}>
              <tbody>
                {detailRows(detail).map(([k, v]) => (
                  <tr key={k}>
                    <td className="muted" style={{ fontSize: 12, width: 170 }}>{k}</td>
                    <td style={{ fontSize: 13 }}>
                      {k === 'WhatsApp' && v
                        ? <a className="mono" href={`https://wa.me/${v.replace(/^\+/, '')}`} target="_blank" rel="noreferrer">{v}</a>
                        : k === 'ID file' && v
                          ? <button type="button" className="auth-link" style={{ background: 'none', border: 0, padding: 0, cursor: 'pointer', fontSize: 13 }} onClick={() => { void openIdDocument(detail.id); }}>Uploaded · open</button>
                          : (v || '-')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 16 }}>
              <button type="button" className="btn btn-primary" onClick={() => setDetail(null)}>Close</button>
            </div>
          </div>
        </div>
      )}

      {resetResult && (
        <div
          role="dialog"
          style={{
            position: 'fixed', inset: 0, background: 'var(--scrim)',
            display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 50,
          }}
          onClick={() => setResetResult(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              background: 'var(--bg-base)', border: '1px solid var(--border-default)',
              borderRadius: 'var(--radius-lg)', padding: 28, width: 520, maxWidth: 'calc(100vw - 32px)',
            }}
          >
            <div className="eyebrow">Password reset</div>
            <h3 className="display" style={{ fontSize: 20, fontWeight: 600, marginTop: 4 }}>Temporary password issued</h3>
            <p className="muted" style={{ fontSize: 13, marginTop: 8 }}>
              Communicate this password to <strong>{resetResult.email}</strong> out-of-band. It can be used to sign in once;
              ask the user to change it from their settings immediately.
            </p>
            <div
              className="mono"
              style={{
                fontSize: 18, padding: '12px 16px', marginTop: 12,
                background: 'var(--bg-surface)', borderRadius: 'var(--radius-sm)',
                border: '1px solid var(--border-subtle)', userSelect: 'all',
              }}
            >
              {resetResult.tempPassword}
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 16 }}>
              <button type="button" className="btn btn-primary" onClick={() => setResetResult(null)}>Done</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
