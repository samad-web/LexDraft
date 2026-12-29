import { useEffect, useState } from 'react';
import { AiUsageUsersTable } from './AiUsageUsersTable';
import { ExtendPlanCard, FirmLandRecordsCard, FirmLedgerCard, FirmPaymentsCard } from './Firm360Cards';
import { CustomPlanCard } from './CustomPlanCard';
import { FirmBillingTimelineCard } from './FirmBillingTimelineCard';
import { FirmAiPauseToggle } from './AiSpendCard';
import { useNavigate, useParams } from 'react-router-dom';
import { DatePicker, Select } from '@lexdraft/ui';
import type {
  BillingStatus, FeatureFlag, FeatureModule, FirmPlanTier, FirmStatus,
} from '@lexdraft/types';
import {
  useDeleteFirm, useFirm, useSetFirmInternal, useUpdateBranding, useUpdateFirm,
  useUpdateFlags, useUpdatePlan,
} from '../queries';
import { INTERNAL_REASON } from '../internal';
import { useUIStore } from '@/store/ui';
import { FirmCreditsCard } from './FirmCreditsCard';
import { LegalPackEmailCard } from './LegalPackEmailCard';

function adminErrorToast(showToast: ReturnType<typeof useUIStore.getState>['showToast'], fallback: string) {
  return (err: unknown) => showToast({
    type: 'vermillion',
    text: (err as Error)?.message || fallback,
  });
}

const ALL_MODULES: FeatureModule[] = [
  'drafting', 'cases', 'contracts', 'billing', 'research',
  'limitation', 'ecourts', 'analytics', 'firm_dashboard',
];
const PLAN_TIERS: FirmPlanTier[] = ['Solo', 'Practice', 'Firm'];
const BILLING_STATUSES: BillingStatus[] = ['trial', 'active', 'past_due', 'cancelled'];

export function FirmDetailView() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { data: firm, isLoading } = useFirm(id);

  if (isLoading || !firm) {
    return <div className="muted">Loading firm…</div>;
  }

  return (
    <div className="col stagger" style={{ gap: 24 }}>
      <Header firm={firm} onBack={() => navigate('/admin/firms')} />

      <div className="split-2-wide" style={{ gap: 24 }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
          <BrandingCard firmId={firm.id} initial={firm.branding} />
          <FlagsCard firmId={firm.id} initial={firm.flags} />
          <MembersCard firm={firm} />
          <AiUsageUsersTable days={30} firmId={firm.id} />
          <FirmBillingTimelineCard firmId={firm.id} />
          <FirmPaymentsCard firmId={firm.id} />
          <FirmLedgerCard firmId={firm.id} />
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
          <InternalCard firm={firm} />
          <PlanCard firmId={firm.id} initial={firm.plan} seats={firm.seats} status={firm.status} />
          <FirmCreditsCard firmId={firm.id} />
          <ExtendPlanCard firmId={firm.id} renewsAt={firm.plan.renewsAt} />
          <CustomPlanCard firmId={firm.id} />
          <LegalPackEmailCard firmId={firm.id} />
          <FirmAiPauseToggle firmId={firm.id} paused={firm.aiPaused} />
          <FirmLandRecordsCard firmId={firm.id} mode={firm.landRecords} />
          <DangerCard firmId={firm.id} firmName={firm.name} status={firm.status} onDeleted={() => navigate('/admin/firms')} />
          <RecentAuditCard entries={firm.recentAudit} />
        </div>
      </div>
    </div>
  );
}

// ---------- header -----------------------------------------------------------

function Header({ firm, onBack }: { firm: NonNullable<ReturnType<typeof useFirm>['data']>; onBack: () => void }) {
  return (
    <div>
      <button type="button" className="btn btn-ghost btn-sm" onClick={onBack} style={{ marginBottom: 8 }}>
        ← All firms
      </button>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 16 }}>
        <div>
          <div className="eyebrow">Firm</div>
          <h1 className="display-md" style={{ marginTop: 4 }}>{firm.name}</h1>
          <div className="mono muted" style={{ fontSize: 12, marginTop: 4 }}>{firm.id}</div>
        </div>
        <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
          {firm.internal && <span className="badge badge-vermillion">Internal</span>}
          <span className="badge">{firm.planName}</span>
          <span className={`badge ${firm.status === 'active' ? 'badge-sage' : 'badge-vermillion'}`}>{firm.status}</span>
          <span className="mono">{firm.seatsUsed} / {firm.seats} seats</span>
          <span className="mono">{firm.caseCount} matters</span>
        </div>
      </div>
    </div>
  );
}

// ---------- branding ---------------------------------------------------------

function BrandingCard({ firmId, initial }: { firmId: string; initial: { displayName: string; logoUrl: string | null; accentColor: string | null } }) {
  const update = useUpdateBranding(firmId);
  const showToast = useUIStore((s) => s.showToast);
  const [name, setName] = useState(initial.displayName);
  const [logo, setLogo] = useState(initial.logoUrl ?? '');
  const [accent, setAccent] = useState(initial.accentColor ?? '');

  useEffect(() => { setName(initial.displayName); setLogo(initial.logoUrl ?? ''); setAccent(initial.accentColor ?? ''); }, [initial.displayName, initial.logoUrl, initial.accentColor]);

  return (
    <section className="card" style={{ padding: 24 }}>
      <h2 className="heading-lg" style={{ marginBottom: 16 }}>Branding</h2>
      <div className="grid-2" style={{ gap: 16 }}>
        <Field label="DISPLAY NAME">
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label="ACCENT COLOR (HEX)">
          <input className="input" value={accent} placeholder="#0A0A0A" onChange={(e) => setAccent(e.target.value)} />
        </Field>
        <Field label="LOGO URL" wide>
          <input className="input" value={logo} onChange={(e) => setLogo(e.target.value)} />
        </Field>
      </div>
      <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 16 }}>
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => update.mutate(
            {
              displayName: name,
              logoUrl: logo.trim() === '' ? null : logo.trim(),
              accentColor: accent.trim() === '' ? null : accent.trim(),
            },
            { onError: adminErrorToast(showToast, 'Couldn’t save branding') },
          )}
          disabled={update.isPending}
        >
          {update.isPending ? 'Saving…' : 'Save branding'}
        </button>
      </div>
    </section>
  );
}

// ---------- flags ------------------------------------------------------------

function FlagsCard({ firmId, initial }: { firmId: string; initial: FeatureFlag[] }) {
  const update = useUpdateFlags(firmId);
  const showToast = useUIStore((s) => s.showToast);
  const [flags, setFlags] = useState<Record<FeatureModule, boolean>>(() => {
    const map = {} as Record<FeatureModule, boolean>;
    for (const m of ALL_MODULES) map[m] = initial.find((f) => f.module === m)?.enabled ?? true;
    return map;
  });

  return (
    <section className="card" style={{ padding: 24 }}>
      <h2 className="heading-lg" style={{ marginBottom: 4 }}>Feature flags</h2>
      <p className="muted" style={{ fontSize: 13, marginBottom: 16 }}>
        Toggle modules on/off for this firm. Disabled modules are hidden in the firm's app shell.
      </p>
      <div className="grid-2" style={{ gap: 12 }}>
        {ALL_MODULES.map((module) => (
          <label
            key={module}
            style={{
              display: 'flex', alignItems: 'center', gap: 12, padding: 12,
              border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-sm)',
              cursor: 'pointer',
            }}
          >
            <input
              type="checkbox"
              checked={flags[module]}
              onChange={(e) => setFlags((p) => ({ ...p, [module]: e.target.checked }))}
            />
            <span style={{ textTransform: 'capitalize' }}>{module.replace('_', ' ')}</span>
          </label>
        ))}
      </div>
      <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 16 }}>
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => update.mutate(
            { flags: ALL_MODULES.map((m) => ({ module: m, enabled: flags[m] })) },
            { onError: adminErrorToast(showToast, 'Couldn’t save flags') },
          )}
          disabled={update.isPending}
        >
          {update.isPending ? 'Saving…' : 'Save flags'}
        </button>
      </div>
    </section>
  );
}

// ---------- members ----------------------------------------------------------

function MembersCard({ firm }: { firm: NonNullable<ReturnType<typeof useFirm>['data']> }) {
  return (
    <section className="card" style={{ padding: 24 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
        <h2 className="heading-lg">Members · {firm.members.length}</h2>
      </div>
      {firm.members.length === 0 ? (
        <div className="muted">No members yet.</div>
      ) : (
        <table className="tbl">
          <thead>
            <tr>
              <th>Name</th>
              <th>Email</th>
              <th>Role</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {firm.members.map((m) => (
              <tr key={m.id}>
                <td>{m.name}{m.isSuperadmin && <span className="badge badge-vermillion mono" style={{ marginLeft: 8, fontSize: 9 }}>SUPER</span>}</td>
                <td className="mono" style={{ fontSize: 12 }}>{m.email}</td>
                <td>{m.role}</td>
                <td>
                  <span className={`badge ${m.status === 'active' ? 'badge-sage' : 'badge-vermillion'}`}>{m.status}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

// ---------- internal / test account --------------------------------------------

/** "Internal / test account": left out of every dashboard number (admin accuracy, migration 0162). */
export function InternalCard({ firm }: { firm: NonNullable<ReturnType<typeof useFirm>['data']> }) {
  const set = useSetFirmInternal(firm.id);
  const showToast = useUIStore((s) => s.showToast);
  const marked = !!firm.internalMarked;
  // Internal by the rule without a mark: superadmin member, test email / phone list, demo firm.
  const byRule = !!firm.internal && !marked;
  return (
    <section className="card" style={{ padding: 24 }} aria-labelledby="firm-internal-title">
      <h2 id="firm-internal-title" className="heading-lg" style={{ marginBottom: 8 }}>Internal / test account</h2>
      <label style={{ display: 'flex', alignItems: 'flex-start', gap: 12, cursor: set.isPending ? 'wait' : 'pointer' }}>
        <input
          type="checkbox"
          role="switch"
          aria-checked={marked}
          checked={marked}
          disabled={set.isPending}
          onChange={(e) => set.mutate(e.target.checked, { onError: adminErrorToast(showToast, 'Couldn’t change the internal mark') })}
          style={{ marginTop: 3 }}
        />
        <span>
          <strong>Internal / test account: left out of all dashboard numbers</strong>
          <span className="muted" style={{ display: 'block', fontSize: 13, marginTop: 4 }}>
            Turn this on for DifAi’s own accounts, App Store / Play review accounts, developer tests and sample firms.
            The firm keeps working as before; it is only left out of sign-ups, leads, demos, payments, revenue (MRR),
            activity and the call lists, and shows an “Internal” badge. Free accounts given to real advocates are not internal.
          </span>
        </span>
      </label>
      {byRule && (
        <p className="muted" role="note" style={{ fontSize: 13, marginTop: 12, marginBottom: 0 }}>
          Already left out automatically: {firm.internalReason ? INTERNAL_REASON[firm.internalReason].toLowerCase() : 'internal by the rule'}.
          This switch cannot count it back in.
        </p>
      )}
    </section>
  );
}

// ---------- plan -------------------------------------------------------------

function PlanCard({ firmId, initial, seats: initialSeats, status }: { firmId: string; initial: { tier: FirmPlanTier; status: BillingStatus; mrrInr: number; renewsAt: string | null; creditAllowance: number | null }; seats: number; status: FirmStatus }) {
  const update = useUpdatePlan(firmId);
  const updateFirm = useUpdateFirm(firmId);
  const showToast = useUIStore((s) => s.showToast);
  const [tier, setTier]   = useState<FirmPlanTier>(initial.tier);
  const [bs, setBs]       = useState<BillingStatus>(initial.status);
  const [mrr, setMrr]     = useState(initial.mrrInr);
  const [renews, setRenews] = useState(initial.renewsAt ?? '');
  // Enterprise quote: advocate seats and a custom monthly AI credit allowance.
  const [seats, setSeats] = useState(String(initialSeats));
  const [credits, setCredits] = useState(initial.creditAllowance == null ? '' : String(initial.creditAllowance));
  const seatsN = Number(seats);
  const creditsN = credits.trim() === '' ? null : Number(credits);
  const invalid = !Number.isInteger(seatsN) || seatsN < 1 || seatsN > 500
    || (creditsN !== null && (!Number.isFinite(creditsN) || creditsN < 0 || creditsN > 100_000 || !Number.isInteger(creditsN * 2)));

  return (
    <section className="card" style={{ padding: 24 }}>
      <h2 className="heading-lg" style={{ marginBottom: 16 }}>Plan & billing</h2>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <Field label="TIER">
          <Select
            value={tier}
            onChange={(v) => setTier(v as FirmPlanTier)}
            options={PLAN_TIERS.map((t) => ({ value: t, label: t }))}
          />
        </Field>
        <Field label="BILLING STATUS">
          <Select
            value={bs}
            onChange={(v) => setBs(v as BillingStatus)}
            options={BILLING_STATUSES.map((s) => ({ value: s, label: s }))}
          />
        </Field>
        <Field label="MRR (₹)">
          <input className="input" type="number" value={mrr} onChange={(e) => setMrr(Number(e.target.value))} />
        </Field>
        <Field label="RENEWS ON">
          <DatePicker value={renews} onChange={setRenews} />
        </Field>
        <Field label="ADVOCATE SEATS">
          <input className="input" type="number" min={1} max={500} step={1} value={seats} onChange={(e) => setSeats(e.target.value)} aria-describedby="plan-seats-hint" />
          <span id="plan-seats-hint" className="muted" style={{ fontSize: 12 }}>Set for an Enterprise quote. Self-serve plans set this on payment.</span>
        </Field>
        <Field label="AI CREDITS A MONTH (CUSTOM)">
          <input className="input" type="number" min={0} step={0.5} value={credits} placeholder="Plan default" onChange={(e) => setCredits(e.target.value)} aria-describedby="plan-credits-hint" />
          <span id="plan-credits-hint" className="muted" style={{ fontSize: 12 }}>Enterprise quote only. Leave empty for the plan&apos;s own credits. A self-serve payment clears it.</span>
        </Field>
      </div>
      <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 16 }}>
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => {
            // The renewal date goes back only when it was changed: the stored
            // time is kept, so a paid plan is never cut short by up to a day.
            const renewsChanged = renews !== (initial.renewsAt ?? '');
            update.mutate(
              { tier, status: bs, mrrInr: mrr, ...(renewsChanged ? { renewsAt: renews || null } : {}), creditAllowance: creditsN },
              { onError: adminErrorToast(showToast, 'Couldn’t save plan') },
            );
            if (seatsN !== initialSeats) {
              updateFirm.mutate({ seats: seatsN }, { onError: adminErrorToast(showToast, 'Couldn’t save seats') });
            }
          }}
          disabled={update.isPending || invalid}
        >
          {update.isPending ? 'Saving…' : 'Save plan'}
        </button>
      </div>
      <div style={{ borderTop: '1px solid var(--border-subtle)', marginTop: 20, paddingTop: 16 }}>
        <div className="eyebrow" style={{ marginBottom: 8 }}>Tenant status</div>
        {status === 'active' ? (
          <button
            type="button"
            className="btn"
            onClick={() => updateFirm.mutate(
              { status: 'suspended' },
              { onError: adminErrorToast(showToast, 'Couldn’t suspend firm') },
            )}
          >
            Suspend firm
          </button>
        ) : (
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => updateFirm.mutate(
              { status: 'active' },
              { onError: adminErrorToast(showToast, 'Couldn’t reactivate firm') },
            )}
          >
            Reactivate firm
          </button>
        )}
      </div>
    </section>
  );
}

// ---------- danger zone ------------------------------------------------------

function DangerCard({ firmId, firmName, status: _status, onDeleted }: { firmId: string; firmName: string; status: FirmStatus; onDeleted: () => void }) {
  const del = useDeleteFirm();
  const showToast = useUIStore((s) => s.showToast);
  const [confirmText, setConfirmText] = useState('');
  return (
    <section className="card" style={{ padding: 24 }}>
      <h2 className="heading-lg" style={{ marginBottom: 8 }}>Danger zone</h2>
      <p className="muted" style={{ fontSize: 13, marginBottom: 12 }}>
        Deleting cascades to all cases, members, and templates owned by this firm. Type <code>{firmName}</code> to enable — this confirms you're looking at the intended firm, not just a habitual keyword.
      </p>
      <input className="input" value={confirmText} onChange={(e) => setConfirmText(e.target.value)} placeholder={firmName} />
      <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 12 }}>
        <button
          type="button"
          className="btn"
          disabled={confirmText !== firmName || del.isPending}
          onClick={() => del.mutate(firmId, {
            onSuccess: () => onDeleted(),
            onError: (err) => showToast({
              type: 'vermillion',
              text: (err as Error)?.message || 'Couldn’t delete firm',
            }),
          })}
        >
          {del.isPending ? 'Deleting…' : 'Delete firm permanently'}
        </button>
      </div>
    </section>
  );
}

// ---------- recent audit -----------------------------------------------------

function RecentAuditCard({ entries }: { entries: NonNullable<ReturnType<typeof useFirm>['data']>['recentAudit'] }) {
  return (
    <section className="card" style={{ padding: 24 }}>
      <h2 className="heading-lg" style={{ marginBottom: 12 }}>Recent activity</h2>
      {entries.length === 0 ? (
        <div className="muted">No activity yet.</div>
      ) : (
        <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: 10 }}>
          {entries.map((e) => (
            <li key={e.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 16, fontSize: 13, paddingBottom: 8, borderBottom: '1px solid var(--border-subtle)' }}>
              <div>
                <div className="mono" style={{ fontSize: 11 }}>{e.action}</div>
                <div className="muted" style={{ fontSize: 11 }}>{e.actorEmail}</div>
              </div>
              <div className="mono muted" style={{ fontSize: 11 }}>{new Date(e.createdAt).toLocaleString()}</div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

// ---------- field helper -----------------------------------------------------

function Field({ label, wide, children }: { label: string; wide?: boolean; children: React.ReactNode }) {
  return (
    <label style={{ display: 'flex', flexDirection: 'column', gap: 6, gridColumn: wide ? '1 / -1' : undefined }}>
      <span className="mono" style={{ fontSize: 11, color: 'var(--text-tertiary)' }}>{label}</span>
      {children}
    </label>
  );
}
