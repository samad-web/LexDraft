import { useEffect, useState } from 'react';
import { AiUsageUsersTable } from './AiUsageUsersTable';
import { ExtendPlanCard, FirmLandRecordsCard, FirmLedgerCard, FirmPaymentsCard } from './Firm360Cards';
import { CustomPlanCard } from './CustomPlanCard';
import { FirmBillingTimelineCard } from './FirmBillingTimelineCard';
import { FirmAiPauseToggle } from './AiSpendCard';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { DatePicker, Icon, Select } from '@lexdraft/ui';
import { FirmStatusBadge, statusOf } from './FirmsView';
import { RowMenu, type RowMenuItem } from '../RowMenu';
import { activityTrackingNote, fmtAdminDateTime, fmtAdminDay, fmtLastActive, noActivityText } from '../dates';
import { whatsappLink } from '../analytics/filters';
import type {
  BillingStatus, FeatureFlag, FeatureModule, FirmPlanTier, FirmStatus,
} from '@lexdraft/types';
import {
  useDeleteFirm, useFirm, useSetFirmInternal, useUpdateBranding, useUpdateFirm,
  useUpdateFlags, useUpdatePlan,
} from '../queries';
import { INTERNAL_REASON } from '../internal';
import { useUIStore } from '@/store/ui';
import { useConfirmOrNative } from '@/components/ConfirmDialog';
import { auditActionLabel } from './audit-format';
import './admin-fix2-b.css';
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
  const [advancedOpen, setAdvancedOpen] = useState(false);

  if (isLoading || !firm) {
    return <div className="muted">Loading firm…</div>;
  }

  return (
    <div className="col stagger" style={{ gap: 24 }}>
      <Header firm={firm} onBack={() => navigate('/admin/firms')} />

      <CustomerCard firm={firm} />

      <div className="split-2-wide" style={{ gap: 24 }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 24, minWidth: 0 }}>
          <PlanSummaryCard firm={firm} onAdvanced={() => setAdvancedOpen(true)} />
          <FirmBillingTimelineCard firmId={firm.id} />
          <FirmPaymentsCard firmId={firm.id} />
          <MembersCard firm={firm} />
          <AiUsageUsersTable days={30} firmId={firm.id} />
          <FirmLedgerCard firmId={firm.id} />
          <BrandingCard firmId={firm.id} initial={firm.branding} />
          <FlagsCard firmId={firm.id} initial={firm.flags} />
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 24, minWidth: 0 }}>
          <InternalCard firm={firm} />
          <FirmCreditsCard firmId={firm.id} />
          <div id="firm-extend" className="acc-anchor"><ExtendPlanCard firmId={firm.id} renewsAt={firm.plan.renewsAt} /></div>
          <div id="firm-custom-plan" className="acc-anchor"><CustomPlanCard firmId={firm.id} /></div>
          <details id="firm-advanced" className="card acc-collapsible acc-anchor" open={advancedOpen}
            onToggle={(e) => setAdvancedOpen((e.target as HTMLDetailsElement).open)}>
            <summary>
              <span className="acc-collapsible-title">Advanced (manual correction)</span>
              <span className="acc-collapsible-note muted">Tier, billing status, MRR, renewal date, seats, suspend</span>
            </summary>
            <div style={{ padding: '0 20px 20px' }}>
              <FirmIdField id={firm.id} />
              <p role="note" className="acc-warn">
                Only to correct a mistake. These fields change what the firm can use and what the dashboard counts as revenue,
                with no payment, invoice or message to the customer. To change a plan, use <strong>Change plan</strong> above.
              </p>
              <PlanCard firmId={firm.id} initial={firm.plan} seats={firm.seats} status={firm.status} />
            </div>
          </details>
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

type Firm = NonNullable<ReturnType<typeof useFirm>['data']>;

function Header({ firm, onBack }: { firm: Firm; onBack: () => void }) {
  return (
    <div>
      <button type="button" className="btn btn-ghost btn-sm" onClick={onBack} style={{ marginBottom: 8 }}>
        ← All firms
      </button>
      <div className="acc-firm-head">
        <div style={{ minWidth: 0 }}>
          <div className="eyebrow">Firm</div>
          <h1 className="display-md" style={{ marginTop: 4, overflowWrap: 'anywhere' }}>{firm.name}</h1>
        </div>
        <div className="acc-firm-head-badges">
          <FirmStatusBadge f={firm} />
          <span className="badge">{firm.planName}</span>
          <span className="tabular">{firm.seatsUsed} / {firm.seats} seats</span>
          <span className="tabular">{firm.caseCount} matter{firm.caseCount === 1 ? '' : 's'}</span>
        </div>
      </div>
    </div>
  );
}

// ---------- customer summary (top of the page) -------------------------------

/** An internal / test firm whose plan is paid and running: its MRR is real but left out of every total. */
export function internalPaying(f: Pick<Firm, 'internal' | 'payingNow'>): boolean {
  return !!f.internal && !!f.payingNow;
}

/** "₹699 a month, ex-GST", "₹1,557 a month: left out of totals (internal)", or "None (not paying now)". */
export function mrrText(f: Pick<Firm, 'internal' | 'payingNow' | 'plan'>, st: string): string {
  const mrr = `₹${f.plan.mrrInr.toLocaleString('en-IN')} a month`;
  if (internalPaying(f)) return `${mrr}: left out of totals (internal)`;
  return st === 'paying' ? `${mrr}, ex-GST` : 'None (not paying now)';
}

/** The firm id, for support and the database: copyable, under Advanced only. */
function FirmIdField({ id }: { id: string }) {
  const showToast = useUIStore((s) => s.showToast);
  return (
    <div className="firm-id-field">
      <span className="muted">ID</span>
      <code>{id}</code>
      <button type="button" className="btn btn-sm btn-ghost" onClick={() => {
        void navigator.clipboard?.writeText(id).then(() => showToast({ type: 'sage', text: 'Firm ID copied' }), () => undefined);
      }}>Copy</button>
    </div>
  );
}

/** Who the customer is and where they stand, before any setting. */
function CustomerCard({ firm }: { firm: Firm }) {
  const c = firm.customer;
  const tel = firm.ownerPhone ? `tel:${firm.ownerPhone.replace(/[^\d+]/g, '')}` : null;
  const wa = whatsappLink(firm.ownerPhone, firm.ownerName ? `Hello ${firm.ownerName.replace(/^(adv\.?|advocate)\s+/i, '').split(' ')[0]}, this is DifAi.` : undefined);
  const st = statusOf(firm);
  const rows: Array<[string, React.ReactNode]> = [
    ['Status', <FirmStatusBadge key="s" f={firm} />],
    ['Plan', firm.planName],
    ['Monthly revenue', mrrText(firm, st)],
    ['Paid in total', c ? paidInTotalText(c) : '…'],
    ['Next renewal', c?.nextRenewal ? fmtAdminDay(c.nextRenewal) : st === 'free' && firm.customerStatusUntil ? `Free until ${fmtAdminDay(firm.customerStatusUntil)}` : '—'],
    ['AI drafts made', c ? c.aiDrafts.toLocaleString('en-IN') : '…'],
    ['Came from', c ? (c.cameFromLabel ? <span title={c.cameFromRaw || undefined}>{c.cameFromLabel}</span> : 'Not recorded') : '…'],
    ['Signed up', fmtAdminDay(firm.createdAt)],
    // Sign-in, AI use or an active day (lib/last-active); a day-only record shows the day, not a time.
    ['Last active', <span key="la" title={`${c?.lastActiveDayOnly ? 'Active that day (the time is not recorded). ' : ''}${activityTrackingNote()}`}>{fmtLastActive(c?.lastActiveAt, c?.lastActiveDayOnly, noActivityText(firm.createdAt))}</span>],
  ];
  return (
    <section className="card acc-customer" aria-labelledby="firm-customer-h">
      <div className="acc-customer-who">
        <div className="eyebrow">Customer</div>
        <h2 id="firm-customer-h" className="heading-lg" style={{ marginTop: 4 }}>{firm.ownerName ?? (firm.userCount === 0 ? 'No users yet' : 'Owner not found')}</h2>
        {firm.ownerEmail && <div className="body-sm acc-customer-line"><a href={`mailto:${firm.ownerEmail}`}>{firm.ownerEmail}</a></div>}
        {firm.ownerPhone && <div className="body-sm acc-customer-line tabular">{firm.ownerPhone}</div>}
        <div className="acc-customer-actions">
          {tel && <a href={tel} className="btn btn-sm no-underline"><Icon name="phone" size={14} /> Call</a>}
          {wa && <a href={wa} target="_blank" rel="noreferrer" className="btn btn-sm no-underline"><Icon name="chat" size={14} /> WhatsApp</a>}
          {c?.leadId && <Link to={`/admin/sales?lead=${c.leadId}`} className="btn btn-sm no-underline">Open lead</Link>}
        </div>
      </div>
      <dl className="acc-customer-facts">
        {rows.map(([k, v]) => (
          <div key={k}><dt>{k}</dt><dd>{v}</dd></div>
        ))}
      </dl>
    </section>
  );
}

// ---------- plan & billing summary ------------------------------------------

/** Read-only plan facts and one "Change plan" action that leads to the right tool. */
function PlanSummaryCard({ firm, onAdvanced }: { firm: Firm; onAdvanced: () => void }) {
  const navigate = useNavigate();
  const st = statusOf(firm);
  const go = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  const items: RowMenuItem[] = [
    { label: 'Extend the paid plan (free months)', onSelect: () => go('firm-extend'), hidden: st !== 'paying' },
    { label: 'Record a custom or offline-paid plan', onSelect: () => go('firm-custom-plan') },
    { label: st === 'free' ? 'Change or end the free account' : 'Give a free account', onSelect: () => navigate('/admin/complimentary') },
    { label: 'Correct by hand (advanced)', onSelect: () => { onAdvanced(); setTimeout(() => go('firm-advanced'), 50); }, danger: true },
  ];
  return (
    <section className="card" style={{ padding: 24 }} aria-labelledby="firm-plan-h">
      <div className="row" style={{ alignItems: 'baseline', gap: 8, flexWrap: 'wrap' }}>
        <h2 id="firm-plan-h" className="heading-lg">Plan &amp; billing</h2>
        <span className="spacer" />
        <RowMenu items={items} label="Change plan" ariaLabel={`Change the plan of ${firm.name}`} />
      </div>
      <dl className="acc-plan-facts">
        <div><dt>Plan</dt><dd>{firm.planName} <span className="muted">· {firm.plan.tier}</span></dd></div>
        <div><dt>Status</dt><dd><FirmStatusBadge f={firm} /></dd></div>
        <div>
          <dt>MRR</dt>
          <dd title="Worked out, not typed: the plan's monthly price, counted only while it is paid and running (PAID_NOW).">
            {internalPaying(firm) ? `₹${firm.plan.mrrInr.toLocaleString('en-IN')} a month` : st === 'paying' ? `₹${firm.plan.mrrInr.toLocaleString('en-IN')} a month` : '₹0'}
            <span className="muted body-sm"> · {internalPaying(firm) ? 'left out of totals (internal)' : st === 'paying' ? 'paid and running, ex-GST' : 'not paying now'}</span>
          </dd>
        </div>
        <div><dt>{st === 'free' ? 'Free until' : st === 'paying' || internalPaying(firm) ? 'Paid until' : 'Plan end date'}</dt><dd>{firm.customerStatusUntil && (st === 'paying' || st === 'free') ? fmtAdminDay(firm.customerStatusUntil) : firm.plan.renewsAt ? fmtAdminDay(firm.plan.renewsAt) : '—'}</dd></div>
        <div><dt>Seats</dt><dd>{firm.seatsUsed} of {firm.seats} in use</dd></div>
        <div><dt>AI credits left</dt><dd>{firm.creditsLeft.toLocaleString('en-IN')}{firm.plan.creditAllowance != null ? ` · ${firm.plan.creditAllowance.toLocaleString('en-IN')} a month (custom)` : ''}</dd></div>
      </dl>
    </section>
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
        <div className="firm-tablewrap">
          <table className="tbl firm-members-tbl firm-tbl-tight">
            <colgroup><col style={{ width: '34%' }} /><col /><col className="firm-col-role" /><col className="firm-col-status" /></colgroup>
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
                  {/* Cut-off names / emails: the full text on hover, over the whole cell (fix round 4). */}
                  <td title={m.name}><span className="firm-ellipsis" title={m.name}>{m.name}{m.isSuperadmin && <span className="badge badge-vermillion acc-badge-xs" style={{ marginLeft: 8, fontSize: 10 }}>Super</span>}</span></td>
                  <td style={{ fontSize: 12 }} title={m.email}><span className="firm-ellipsis" title={m.email}>{m.email}</span></td>
                  <td><span className="firm-wrap">{m.role}</span></td>
                  <td>
                    <span className={`badge firm-nowrap ${m.status === 'active' ? 'badge-sage' : 'badge-vermillion'}`}>{memberStatus(m.status)}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

/** "active" → "Active", "deactivated" → "Deactivated". */
export const memberStatus = (s: string) => (s ? s.charAt(0).toUpperCase() + s.slice(1).replace(/_/g, ' ') : '—');

// ---------- internal / test account --------------------------------------------

/** "Marked internal by Asha on 29 Dec 2026, 4:10 pm" (firms.internal_marked_by / _at), or null. */
export function internalMarkedText(f: { internalMarked?: boolean; internalMarkedBy?: string | null; internalMarkedAt?: string | null }): string | null {
  if (!f.internalMarked || (!f.internalMarkedBy && !f.internalMarkedAt)) return null;
  return ['Marked internal', f.internalMarkedBy ? `by ${f.internalMarkedBy}` : null, f.internalMarkedAt ? `on ${fmtAdminDateTime(f.internalMarkedAt)}` : null]
    .filter(Boolean).join(' ') + '.';
}

/** "Internal / test account": left out of every dashboard number (admin accuracy, migration 0162). */
export function InternalCard({ firm }: { firm: NonNullable<ReturnType<typeof useFirm>['data']> }) {
  const set = useSetFirmInternal(firm.id);
  const showToast = useUIStore((s) => s.showToast);
  const confirm = useConfirmOrNative();
  const marked = !!firm.internalMarked;
  const change = async (next: boolean) => {
    // Marking a paying firm internal takes its MRR out of every total: say how much first.
    if (next && firm.payingNow && !firm.internal) {
      const ok = await confirm({
        title: `Mark ${firm.name} as internal / test?`,
        message: `This firm is paying now. This removes ₹${firm.plan.mrrInr.toLocaleString('en-IN')} MRR from the totals (and its payments from revenue). The firm keeps working as before.`,
        confirmLabel: 'Mark internal',
        danger: true,
      });
      if (!ok) return;
    }
    set.mutate(next, { onError: adminErrorToast(showToast, 'Couldn’t change the internal mark') });
  };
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
          onChange={(e) => { void change(e.target.checked); }}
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
      {marked && internalMarkedText(firm) && (
        <p className="muted" role="note" style={{ fontSize: 13, marginTop: 12, marginBottom: 0 }}>{internalMarkedText(firm)}</p>
      )}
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
              <div style={{ minWidth: 0 }}>
                <div style={{ fontWeight: 500 }} title={e.action}>{auditActionLabel(e.action, e.payload)}</div>
                <div className="muted" style={{ fontSize: 11 }}>
                  {[e.targetType === 'user' && e.targetName ? e.targetName : null, `by ${e.actorName || e.actorEmail || 'DifAi (automatic)'}`].filter(Boolean).join(' · ')}
                </div>
              </div>
              <div className="firm-audit-when">{fmtAdminDateTime(e.createdAt)}</div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

// ---------- field helper -----------------------------------------------------

/** "₹699 ex-GST · 1 GST invoice", plus payments that have no invoice; "Nothing yet" only when nothing real was paid. */
/** "₹1 test payment not counted" / "2 test payments (₹2) not counted", or null. */
export function testPaymentsNote(t: { count: number; totalInr: number } | undefined): string | null {
  if (!t || t.count <= 0) return null;
  const amount = `₹${t.totalInr.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
  return t.count === 1 ? `${amount} test payment not counted` : `${t.count} test payments (${amount}) not counted`;
}

/** Real money only (the API leaves ₹1 / simulated test payments out of the total and says so). */
export function paidInTotalText(c: { paidTotalExGstInr: number; invoices: number; paymentsWithoutInvoice?: number; testPaymentsLeftOut?: { count: number; totalInr: number } }): string {
  const n = c.paymentsWithoutInvoice ?? 0;
  const loose = n ? `${n} payment${n === 1 ? '' : 's'} without a GST invoice (see Payments & invoices)` : null;
  const test = testPaymentsNote(c.testPaymentsLeftOut);
  if (!c.invoices) return [loose ?? 'Nothing yet', test].filter(Boolean).join(' · ');
  return [`₹${Math.round(c.paidTotalExGstInr).toLocaleString('en-IN')} ex-GST · ${c.invoices} GST invoice${c.invoices === 1 ? '' : 's'}`, loose, test].filter(Boolean).join(' · ');
}

function Field({ label, wide, children }: { label: string; wide?: boolean; children: React.ReactNode }) {
  return (
    <label style={{ display: 'flex', flexDirection: 'column', gap: 6, gridColumn: wide ? '1 / -1' : undefined }}>
      <span style={{ fontSize: 12, fontWeight: 500, color: 'var(--text-tertiary)' }}>{label}</span>
      {children}
    </label>
  );
}
