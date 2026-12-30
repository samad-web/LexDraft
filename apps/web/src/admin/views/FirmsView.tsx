import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Badge, Select, Skeleton, type BadgeTone } from '@lexdraft/ui';
import type { AdminCreateFirmResponse, FirmCustomerStatus, FirmPlanTier, FirmSummary } from '@lexdraft/types';
import { Modal, Field } from '@/components/Modal';
import { useUIStore } from '@/store/ui';
import { useCreateFirm, useFirms } from '../queries';
import { Pagination } from '@/components/Pagination';
import { usePagination } from '@/hooks/usePagination';
import { passwordProblem, PASSWORD_RULE } from '@/lib/password';
import { INTERNAL_REASON } from '../internal';
import { fmtAdminDay } from '../dates';

/**
 * Seat ranges per plan tier - mirrors PRICING_AND_TIERS.md §3.1.
 *  - Solo:     1 seat (locked, no team)
 *  - Practice: 2-8 seats (chamber-sized)
 *  - Firm:     9+ seats (defaults to a sensible 12; capped at 500 for sanity)
 */
const SEAT_RULES: Record<FirmPlanTier, { min: number; max: number; default: number; locked: boolean; hint: string }> = {
  Solo:     { min: 1, max: 1,   default: 1,  locked: true,  hint: 'Solo includes one advocate seat.' },
  Practice: { min: 2, max: 8,   default: 8,  locked: false, hint: 'Practice supports two to eight advocates.' },
  Firm:     { min: 9, max: 500, default: 12, locked: false, hint: 'Firm starts at nine seats; raise as needed.' },
};

type FirmFilter = 'all' | 'paying' | 'ending' | 'unpaid' | 'custom' | string;

/** Firms list plan filters (admin-firm-360): by plan name, ending soon, custom. */
export function matchesFilter(f: FirmSummary, filter: FirmFilter, now = Date.now()): boolean {
  if (filter === 'all') return true;
  // Paying now = PAID_NOW on the server (paid, running, real price, not a free account).
  if (filter === 'paying') return !!f.payingNow;
  if (filter === 'ending') {
    const t = f.plan.renewsAt ? Date.parse(f.plan.renewsAt) : NaN;
    return !!f.payingNow && t <= now + 7 * 86_400_000;
  }
  if (filter === 'unpaid') return f.customerStatus ? f.customerStatus === 'unpaid' : f.plan.status === 'trial' && f.planName !== 'Free launch';
  if (filter === 'custom') return f.planName === 'Enterprise' || f.planName.endsWith('(custom)');
  return f.planName === filter;
}

// ---- one honest status per firm (worked out on the API: lib/firm-status) ----

/** Chip order: money first, then people to chase, then the rest. */
export const STATUS_ORDER: FirmCustomerStatus[] = [
  'paying', 'free', 'trial', 'payment_not_applied', 'past_due', 'unpaid', 'trial_ended', 'plan_ended', 'free_launch', 'suspended', 'no_users', 'internal',
];
export const STATUS_NAMES: Record<FirmCustomerStatus, string> = {
  paying: 'Paying', free: 'Free account', free_launch: 'Free launch', trial: 'Trial', trial_ended: 'Trial ended',
  past_due: 'Payment failed', unpaid: 'Never paid', plan_ended: 'Plan ended', suspended: 'Suspended',
  payment_not_applied: 'Paid · plan not updated', internal: 'Internal', no_users: 'No users',
};
export const STATUS_TONE: Record<FirmCustomerStatus, BadgeTone> = {
  paying: 'sage', free: 'cream', free_launch: 'cream', trial: 'cobalt', trial_ended: 'amber', past_due: 'vermillion',
  unpaid: 'default', plan_ended: 'default', suspended: 'vermillion', internal: 'default', no_users: 'default',
  // Paid, but the plan was not updated (the Overview's "Payment not reflected"): fix the plan.
  payment_not_applied: 'vermillion',
};

/** The firm's status; older API builds without it fall back to a rough guess. */
export function statusOf(f: FirmSummary): FirmCustomerStatus {
  if (f.customerStatus) return f.customerStatus;
  if (f.internal) return 'internal';
  if (f.status === 'suspended') return 'suspended';
  if (f.payingNow) return 'paying';
  return f.plan.status === 'trial' ? 'unpaid' : 'plan_ended';
}

/** Firm name, owner name / email / phone, or the firm id. */
export function matchesSearch(f: FirmSummary, q: string): boolean {
  const t = q.trim().toLowerCase();
  if (!t) return true;
  const digits = t.replace(/\D/g, '');
  return [f.name, f.ownerName, f.ownerEmail, f.id].some((v) => (v ?? '').toLowerCase().includes(t))
    || (digits.length >= 4 && (f.ownerPhone ?? '').replace(/\D/g, '').includes(digits));
}

/** Count per status, for the chips. */
export function statusCounts(firms: FirmSummary[]): Record<FirmCustomerStatus, number> {
  const out = Object.fromEntries(STATUS_ORDER.map((k) => [k, 0])) as Record<FirmCustomerStatus, number>;
  for (const f of firms) out[statusOf(f)] += 1;
  return out;
}

const isStatus = (v: string | null): v is FirmCustomerStatus => !!v && (STATUS_ORDER as string[]).includes(v);

/** `?status=` may name several statuses ("unpaid,trial,trial_ended,past_due", the Overview's
 *  "Not paid yet" link); unknown names are dropped. Empty = every status. */
export function parseStatuses(v: string | null): FirmCustomerStatus[] {
  return [...new Set((v ?? '').split(',').map((s) => s.trim()).filter(isStatus))];
}

/** The Overview's "Not paid yet" set (lib/firm-status on the API, admin-command NOT_PAID_STATUSES). */
export const NOT_PAID_STATUSES: FirmCustomerStatus[] = ['unpaid', 'trial', 'trial_ended', 'past_due'];

/**
 * The chips' numbers, all on ONE scope (fix round 3): the firms that pass the plan filter,
 * the search and `?days=` (`base`). "All" is that scope (internal / test left out while
 * hidden), each status chip is its part, and the "No users" note counts the same scope.
 */
export function chipCounts(base: FirmSummary[], hideInternal: boolean): { all: number; byStatus: Record<FirmCustomerStatus, number>; noUsers: number } {
  const byStatus = statusCounts(base);
  return { all: hideInternal ? base.length - byStatus.internal : base.length, byStatus, noUsers: byStatus.no_users };
}

/** `?days=90`: signed up in the last N India calendar days, today included (the Overview tile's
 *  window since review round 5: from 00:00 IST of the day N - 1 days ago). */
export function signedUpWithin(f: Pick<FirmSummary, 'createdAt'>, days: number | null, now = Date.now()): boolean {
  if (days == null) return true;
  const IST = 5.5 * 3600_000;
  const local = new Date(now + IST);
  const start = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() - (days - 1)) - IST;
  return Date.parse(f.createdAt) >= start;
}

export function FirmsView() {
  const { data: firms = [], isLoading } = useFirms();
  const [creating, setCreating] = useState(false);
  const [createdResult, setCreatedResult] = useState<AdminCreateFirmResponse | null>(null);
  const [params, setParams] = useSearchParams();
  const statuses = parseStatuses(params.get('status'));
  const status: FirmCustomerStatus | 'all' | 'several' = statuses.length === 0 ? 'all' : statuses.length === 1 ? statuses[0]! : 'several';
  const daysParam = Number(params.get('days'));
  const days = Number.isInteger(daysParam) && daysParam > 0 && daysParam <= 3650 ? daysParam : null;
  const notPaidSet = status === 'several' && statuses.length === NOT_PAID_STATUSES.length && NOT_PAID_STATUSES.every((s) => statuses.includes(s));
  const [filter, setFilter] = useState<FirmFilter>('all');
  const [q, setQ] = useState('');
  // Internal / test accounts are hidden by default (they are in no admin number
  // either); picking the "Internal" chip shows them.
  const [hideInternal, setHideInternal] = useState(true);
  const setStatus = (s: FirmCustomerStatus | 'all') => {
    const next = new URLSearchParams(params);
    if (s === 'all') next.delete('status'); else next.set('status', s);
    setParams(next, { replace: true });
  };
  const clearDays = () => {
    const next = new URLSearchParams(params);
    next.delete('days');
    setParams(next, { replace: true });
  };

  const base = useMemo(
    () => firms.filter((f) => matchesFilter(f, filter) && matchesSearch(f, q) && signedUpWithin(f, days)),
    [firms, filter, q, days],
  );
  const chips = useMemo(() => chipCounts(base, hideInternal), [base, hideInternal]);
  const counts = chips.byStatus;
  const internalCount = counts.internal;
  const noUsers = chips.noUsers;
  const shown = useMemo(
    () => base.filter((f) => {
      const st = statusOf(f);
      if (statuses.length) return statuses.includes(st);
      return !hideInternal || st !== 'internal';
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [base, statuses.join(','), hideInternal],
  );
  const pager = usePagination(shown);
  const allCount = chips.all;

  return (
    <div className="col stagger" style={{ gap: 20 }}>
      <header className="acc-firms-head">
        <div>
          <div className="eyebrow" style={{ marginBottom: 8 }}>Clients</div>
          <h1 className="display-md">Firms · {shown.length}</h1>
          <p className="muted body-sm" style={{ margin: '6px 0 0', maxWidth: 720 }}>
            One status per firm, on the same rules as every number on the dashboard.
            {noUsers > 0 && <> {noUsers} firm{noUsers === 1 ? ' has' : 's have'} no users at all: listed as “No users” and left out of firm totals.</>}
            {hideInternal && status === 'all' && internalCount > 0 && <> {internalCount} internal / test firm{internalCount === 1 ? '' : 's'} hidden.</>}
          </p>
        </div>
        <button type="button" className="btn btn-primary" onClick={() => setCreating(true)}>
          + Create firm
        </button>
      </header>

      <div className="acc-firms-tools">
        <input
          className="input acc-firms-search"
          type="search"
          value={q}
          onChange={(e) => { setQ(e.target.value); pager.setPage(1); }}
          placeholder="Search firm, owner name, email or phone"
          aria-label="Search firms"
        />
        <label className="body-sm acc-firms-plan">
          <span className="sr-only">Plan</span>
          <select className="input" value={filter} onChange={(e) => { setFilter(e.target.value as FirmFilter); pager.setPage(1); }} aria-label="Plan">
            <option value="all">Every plan</option>
            <option value="ending">Paid plan ends in 7 days</option>
            <option value="Advocate">Advocate</option>
            <option value="Chambers">Chambers</option>
            <option value="Firm">Firm</option>
            <option value="custom">Custom / Enterprise</option>
            <option value="Free launch">Free launch</option>
          </select>
        </label>
        <label className="body-sm acc-firms-hide">
          <input type="checkbox" checked={hideInternal} onChange={(e) => setHideInternal(e.target.checked)} />
          Hide internal
        </label>
      </div>

      <div className="acc-firms-chips" role="group" aria-label="Status">
        <button type="button" className={`chip chip-sm${status === 'all' ? ' active' : ''}`} aria-pressed={status === 'all'} onClick={() => setStatus('all')}>
          All{days != null ? ` (last ${days} days)` : ''} · {allCount}
        </button>
        {status === 'several' && (
          <button type="button" className="chip chip-sm active" aria-pressed onClick={() => setStatus('all')} title="Show every status">
            {notPaidSet ? 'Not paid yet' : statuses.map((k) => STATUS_NAMES[k]).join(' + ')} · {shown.length} ✕
          </button>
        )}
        {days != null && (
          <button type="button" className="chip chip-sm active" aria-pressed onClick={clearDays} title="Show every sign-up day">
            Signed up in the last {days} days ✕
          </button>
        )}
        {STATUS_ORDER.filter((k) => counts[k] > 0 || status === k).map((k) => (
          <button key={k} type="button" className={`chip chip-sm${status === k ? ' active' : ''}`} aria-pressed={status === k} onClick={() => { setStatus(k); pager.setPage(1); }}>
            {STATUS_NAMES[k]} · {counts[k]}
          </button>
        ))}
      </div>

      {isLoading ? (
        <div className="card" style={{ padding: 0, overflow: 'hidden' }} aria-busy="true">
          <table className="tbl">
            <thead>
              <tr>
                <th>Firm</th>
                <th style={{ width: 140 }}>Status</th>
                <th>Owner</th>
                <th>Signed up</th>
              </tr>
            </thead>
            <tbody>
              {Array.from({ length: 6 }, (_, i) => (
                <tr key={`sk-${i}`}>
                  <td><Skeleton width={180} height={14} /></td>
                  <td><Skeleton width={70} height={20} radius="pill" /></td>
                  <td><Skeleton width={140} height={13} /></td>
                  <td><Skeleton width={100} height={12} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : firms.length === 0 ? (
        <div className="card" style={{ padding: 'var(--space-7)', textAlign: 'center' }}>
          <div className="muted" style={{ marginBottom: 12 }}>No firms yet.</div>
          <button type="button" className="btn btn-primary" onClick={() => setCreating(true)}>
            Create your first firm
          </button>
        </div>
      ) : (
        <div className="card acc-firms-card">
          <table className="tbl acc-firms-tbl">
            <colgroup>
              <col className="acc-firms-c-firm" />
              <col className="acc-firms-c-owner" />
              <col className="acc-firms-c-status" />
              <col className="acc-firms-c-plan" />
              <col className="acc-firms-c-date" />
              <col className="acc-firms-c-mrr" />
              <col className="acc-firms-c-open" />
            </colgroup>
            <thead>
              <tr>
                <th>Firm</th>
                <th>Owner</th>
                <th>Status</th>
                <th>Plan</th>
                <th>Signed up</th>
                <th style={{ textAlign: 'right' }}>MRR</th>
                <th><span className="sr-only">Open</span></th>
              </tr>
            </thead>
            <tbody>
              {pager.slice.map((f) => <FirmRow key={f.id} f={f} />)}
              {shown.length === 0 && (
                <tr><td colSpan={7} className="muted" style={{ textAlign: 'center', padding: 32 }}>No firms match.</td></tr>
              )}
            </tbody>
          </table>
          <div style={{ padding: '0 var(--space-4) var(--space-4)' }}>
            <Pagination
              page={pager.page}
              totalPages={pager.totalPages}
              total={pager.total}
              pageSize={pager.pageSize}
              onChange={pager.setPage}
            />
          </div>
        </div>
      )}

      <CreateFirmModal
        open={creating}
        onClose={() => setCreating(false)}
        onCreated={(r) => { setCreating(false); setCreatedResult(r); }}
      />

      <CreatedFirmDialog result={createdResult} onClose={() => setCreatedResult(null)} />
    </div>
  );
}

/** The status pill: the API's label ("Trial (ends 7 Jan 2027)", "Free account · Partner account"). */
export function FirmStatusBadge({ f }: { f: FirmSummary }) {
  const st = statusOf(f);
  const label = f.customerStatusLabel ?? STATUS_NAMES[st];
  const reason = st === 'internal' && f.internalReason ? INTERNAL_REASON[f.internalReason]
    : st === 'payment_not_applied' ? 'A real payment came in, but the plan was not updated (not counted as paying). Fix the plan on the firm page.'
    : undefined;
  return <Badge tone={STATUS_TONE[st]} className="acc-firms-badge" title={reason ?? label}>{label}</Badge>;
}

function FirmRow({ f }: { f: FirmSummary }) {
  const st = statusOf(f);
  return (
    <tr>
      <td>
        <Link to={`/admin/firms/${f.id}`} className="acc-firms-name no-underline" title={f.name}>{f.name}</Link>
        <div className="acc-firms-sub">
          {f.userCount === 0 ? 'No users' : `${f.seatsUsed} of ${f.seats} seat${f.seats === 1 ? '' : 's'}`} · {f.caseCount} matter{f.caseCount === 1 ? '' : 's'}
        </div>
      </td>
      <td>
        {f.ownerName || f.ownerEmail ? (
          <div className="acc-firms-cell">
            <div className="acc-firms-ellipsis" title={f.ownerName ?? undefined}>{f.ownerName ?? '—'}</div>
            <div className="acc-firms-sub acc-firms-ellipsis" title={f.ownerEmail ?? undefined}>{f.ownerEmail ?? ''}</div>
          </div>
        ) : <span className="muted">—</span>}
      </td>
      <td><FirmStatusBadge f={f} /></td>
      <td className="acc-firms-ellipsis" title={f.planName}>{f.planName}</td>
      <td className="tabular acc-firms-nowrap">{fmtAdminDay(f.createdAt)}</td>
      {/* Monospace on the value only, not the cell: on a phone card the cell's "MRR" label keeps
          the label font, and the amount and its "until" line stay together on the right. */}
      <td className="tabular" style={{ textAlign: 'right' }}
        title={st === 'paying' ? `Paid and running now${f.customerStatusUntil ? `, until ${fmtAdminDay(f.customerStatusUntil)}` : ''}` : 'Not paying now, so no monthly revenue'}>
        <div className="acc-firms-cell mono" style={{ fontSize: 'inherit' }}>
          {st === 'paying' ? (
            <>
              ₹{f.plan.mrrInr.toLocaleString('en-IN')}
              {f.customerStatusUntil && <div className="acc-firms-sub acc-firms-until">until {fmtAdminDay(f.customerStatusUntil)}</div>}
            </>
          ) : '—'}
        </div>
      </td>
      {/* On a phone card the firm's name is the link, so this row is hidden there. */}
      <td className="acc-firms-open" style={{ textAlign: 'right' }}>
        <Link to={`/admin/firms/${f.id}`} className="no-underline acc-firms-nowrap">Open →</Link>
      </td>
    </tr>
  );
}

// ---------- create-firm modal ------------------------------------------------

function CreateFirmModal({
  open, onClose, onCreated,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: (r: AdminCreateFirmResponse) => void;
}) {
  const [name, setName] = useState('');
  const [plan, setPlan] = useState<FirmPlanTier>('Solo');
  const [seats, setSeats] = useState<number>(SEAT_RULES.Solo.default);

  // Bootstrap admin (spec §3.1)
  const [adminEmail, setAdminEmail] = useState('');
  const [adminName, setAdminName] = useState('');
  const [autoPassword, setAutoPassword] = useState(true);
  const [adminPassword, setAdminPassword] = useState('');

  const create = useCreateFirm();
  const showToast = useUIStore((s) => s.showToast);

  const rules = SEAT_RULES[plan];

  const handlePlanChange = (next: FirmPlanTier) => {
    setPlan(next);
    setSeats(SEAT_RULES[next].default);
  };

  const trimmedName = name.trim();
  const seatsValid = seats >= rules.min && seats <= rules.max;
  const emailValid = /^\S+@\S+\.\S+$/.test(adminEmail.trim());
  const pwValid    = autoPassword || !passwordProblem(adminPassword.trim());
  const canSubmit  = trimmedName.length > 0 && seatsValid && emailValid && pwValid && !create.isPending;

  const reset = () => {
    setName('');
    setPlan('Solo');
    setSeats(SEAT_RULES.Solo.default);
    setAdminEmail('');
    setAdminName('');
    setAutoPassword(true);
    setAdminPassword('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;
    try {
      const result = await create.mutateAsync({
        name: trimmedName,
        plan,
        seats,
        adminEmail: adminEmail.trim().toLowerCase(),
        ...(adminName.trim() ? { adminName: adminName.trim() } : {}),
        ...(autoPassword ? {} : { adminPassword }),
      });
      reset();
      onCreated(result);
    } catch (err) {
      showToast({
        type: 'vermillion',
        text: (err as Error)?.message || 'Couldn’t create firm',
      });
    }
  };

  const handleClose = () => {
    if (!create.isPending) {
      reset();
      onClose();
    }
  };

  const planSummary = useMemo(() => {
    switch (plan) {
      case 'Solo':     return 'Single advocate, self-serve trial.';
      case 'Practice': return 'Founding partner of a 2-8 person chamber.';
      case 'Firm':     return 'Established firm, 9+ seats, sales-led contract.';
    }
  }, [plan]);

  return (
    <Modal
      open={open}
      onClose={handleClose}
      eyebrow="New tenant"
      title="Create a firm"
      description="Provision a new tenant. Bootstrap a Firm Admin so the firm has someone to invite the rest of the team - name first, then plan, seats, and admin credentials."
      width={560}
      onSubmit={handleSubmit}
      footer={
        <>
          <button type="button" className="btn" onClick={handleClose}>Cancel</button>
          <button type="submit" className="btn btn-primary" disabled={!canSubmit}>
            {create.isPending ? 'Creating…' : 'Create firm + admin'}
          </button>
        </>
      }
    >
      {/* Step 1 - Firm name */}
      <Field label="FIRM NAME">
        <input
          className="input"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="e.g. Sharma & Associates"
          autoFocus
          required
        />
      </Field>

      {/* Step 2 - Plan */}
      <Field label="PLAN">
        <Select
          value={plan}
          onChange={(v) => handlePlanChange(v as FirmPlanTier)}
          options={[
            { value: 'Solo',     label: 'Solo · Independent advocate' },
            { value: 'Practice', label: 'Practice · 2-8 advocates' },
            { value: 'Firm',     label: 'Firm · 9+ advocates (custom)' },
          ]}
        />
        <div className="body-xs muted" style={{ marginTop: 6 }}>
          {planSummary}
        </div>
      </Field>

      {/* Step 3 - Seats */}
      <Field label={`SEATS · ${rules.min}${rules.max === rules.min ? '' : `-${rules.max}`}`}>
        <input
          type="number"
          className="input"
          value={seats}
          min={rules.min}
          max={rules.max}
          disabled={rules.locked}
          onChange={(e) => {
            const next = Number(e.target.value);
            if (Number.isFinite(next)) setSeats(next);
          }}
        />
        <div className="body-xs muted" style={{ marginTop: 6 }}>
          {rules.hint}
          {!seatsValid && (
            <span style={{ color: 'var(--danger)', marginLeft: 8 }}>
              Allowed: {rules.min}-{rules.max}.
            </span>
          )}
        </div>
      </Field>

      <hr style={{ border: 0, borderTop: '1px solid var(--border-subtle)', margin: '4px 0' }} />

      {/* Step 4 - Bootstrap admin */}
      <div>
        <div className="eyebrow" style={{ marginBottom: 4 }}>Firm Admin</div>
        <div className="body-xs muted" style={{ marginBottom: 12 }}>
          Required. Every tenant is born with one active Firm Admin who invites everyone else.
        </div>
      </div>

      <Field label="ADMIN EMAIL">
        <input
          type="email"
          className="input"
          value={adminEmail}
          onChange={(e) => setAdminEmail(e.target.value)}
          placeholder="founder@firm.in"
          required
        />
        {adminEmail && !emailValid && (
          <div className="body-xs" style={{ color: 'var(--danger)', marginTop: 6 }}>
            Enter a valid email address.
          </div>
        )}
      </Field>

      <Field label="ADMIN NAME (OPTIONAL)">
        <input
          className="input"
          value={adminName}
          onChange={(e) => setAdminName(e.target.value)}
          placeholder="e.g. Aarav Sharma"
        />
        <div className="body-xs muted" style={{ marginTop: 6 }}>
          Falls back to a name derived from the email's local part.
        </div>
      </Field>

      <Field label="PASSWORD">
        <label
          style={{
            display: 'flex', alignItems: 'center', gap: 10,
            padding: '10px 12px',
            border: '1px solid var(--border-subtle)',
            borderRadius: 'var(--radius-sm)',
            cursor: 'pointer',
          }}
        >
          <input
            type="checkbox"
            checked={autoPassword}
            onChange={(e) => setAutoPassword(e.target.checked)}
          />
          <span className="body-sm">
            Auto-generate a strong password
            <span className="muted"> · shown once; share it with the admin</span>
          </span>
        </label>
        {!autoPassword && (
          <input
            type="text"
            className="input"
            value={adminPassword}
            onChange={(e) => setAdminPassword(e.target.value)}
            placeholder="Strong password"
            minLength={8}
            style={{ marginTop: 8 }}
          />
        )}
        {!autoPassword && adminPassword.length > 0 && passwordProblem(adminPassword) && (
          <div className="body-xs" style={{ color: 'var(--danger)', marginTop: 6 }}>
            {PASSWORD_RULE}.
          </div>
        )}
      </Field>
    </Modal>
  );
}

// ---------- post-create credentials dialog ----------------------------------

function CreatedFirmDialog({
  result, onClose,
}: { result: AdminCreateFirmResponse | null; onClose: () => void }) {
  const showToast = useUIStore((s) => s.showToast);
  if (!result) return null;

  const copy = (value: string, label: string) => {
    void navigator.clipboard?.writeText(value);
    showToast({ type: 'sage', text: `${label} copied` });
  };

  return (
    <Modal
      open={!!result}
      onClose={onClose}
      eyebrow="Firm created"
      title={`${result.firm.name} is live`}
      description="Share these credentials with the new Firm Admin out-of-band (encrypted email, password manager). The temporary password is shown only on this screen."
      width={520}
      footer={
        <button type="button" className="btn btn-primary" onClick={onClose}>
          Done
        </button>
      }
    >
      <CredentialRow label="Admin name"  value={result.admin.name}  onCopy={() => copy(result.admin.name, 'Name')} />
      <CredentialRow label="Email"       value={result.admin.email} onCopy={() => copy(result.admin.email, 'Email')} mono />
      {result.admin.tempPassword ? (
        <CredentialRow
          label="Temporary password"
          value={result.admin.tempPassword}
          onCopy={() => copy(result.admin.tempPassword!, 'Password')}
          mono
          highlight
        />
      ) : (
        <div className="body-sm muted" style={{ padding: '10px 0' }}>
          Password: <em>set at create time</em> - share it with the admin separately.
        </div>
      )}
      <div
        className="body-xs muted"
        style={{
          marginTop: 4,
          padding: 12,
          background: 'var(--bg-surface-2)',
          borderRadius: 'var(--radius-sm)',
        }}
      >
        Ask the admin to sign in at <span className="mono">/auth</span>, change the password from
        their settings, and turn on 2FA before inviting anyone else.
      </div>
    </Modal>
  );
}

function CredentialRow({
  label, value, onCopy, mono, highlight,
}: { label: string; value: string; onCopy: () => void; mono?: boolean; highlight?: boolean }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <span className="mono" style={{ fontSize: 11, color: 'var(--text-tertiary)' }}>{label.toUpperCase()}</span>
      <div
        style={{
          display: 'flex', alignItems: 'center', gap: 8,
          padding: '10px 12px',
          background: highlight ? 'var(--bg-surface)' : 'transparent',
          border: '1px solid ' + (highlight ? 'var(--border-default)' : 'var(--border-subtle)'),
          borderRadius: 'var(--radius-sm)',
        }}
      >
        <code
          className={mono ? 'mono' : undefined}
          style={{
            flex: 1,
            fontSize: mono ? 14 : 13,
            userSelect: 'all',
            wordBreak: 'break-all',
          }}
        >
          {value}
        </code>
        <button type="button" className="btn btn-sm" onClick={onCopy}>Copy</button>
      </div>
    </div>
  );
}
