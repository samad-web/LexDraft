import { useMemo, useState } from 'react';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import './admin-fix2-b.css';
import { Link, useSearchParams } from 'react-router-dom';
import { Badge, DatePicker, Select, Skeleton, type BadgeTone } from '@lexdraft/ui';
import type { AdminBillingActivityRow, BillingActivityStatus } from '@lexdraft/types';
import { useAdminBilling } from '../queries';
import { adminApi } from '../api';
import { fmtDay, fmtWhen, inr, istDay, useBillingActivity, useBillingInvoices } from '../billing-queries';
import { fmtAdminDate, fmtAdminTime } from '../dates';
import { useCommandBucket } from '../analytics/queries';
import { itemMeta } from '../analytics/NeedsAttention';

// =============================================================================
// Billing - plans and payments in the order they happen (razorpay-billing.md,
// "Admin billing page"):
//   Signed up → Plan chosen → Payment (paid / failed / wrong amount) →
//   GST invoice → Active → Renewal due → Renewed / Ended / Refunded.
// Lists are newest first and filtered on the server (status, plan, dates,
// search), with money totals for the filtered range from the GST invoices.
// Free (complimentary) accounts are counted apart and never as revenue.
// =============================================================================

const STATUS_TONE: Record<AdminBillingActivityRow['status'], BadgeTone> = {
  paid: 'sage', failed: 'amber', review: 'vermillion', checkout: 'cobalt', signup: 'default', ended: 'default', free: 'cream', info: 'default',
  // A simulated (provider 'test' / ₹0) or ₹1 test payment: never "Paid".
  test: 'default',
};

const STATUS_CHIPS: Array<[Exclude<BillingActivityStatus, 'all'> | 'all', string]> = [
  ['all', 'All'], ['signup', 'Sign-ups'], ['checkout', 'Opened payment page, not paying'], ['paid', 'Paid'], ['failed', 'Payment failed'],
  // Review round 5: these two chips are billing EVENTS, named for what they count. "Ended" on the
  // tile and step 6 is plans that ran out (firms.renews_at); the Free accounts page is free accounts running now.
  ['review', 'Wrong amount'], ['ended', 'Cancelled / expired events'], ['free', 'Free account given (events)'],
];

const PLAN_OPTIONS = [
  { value: '', label: 'Every plan' },
  { value: 'advocate', label: 'Advocate' },
  { value: 'chambers', label: 'Chambers' },
  { value: 'law_firm', label: 'Firm' },
  { value: 'enterprise', label: 'Enterprise (custom)' },
  { value: 'credits', label: 'AI credits (offline)' },
];

/** Rows shown at first on a phone; "Show more" adds this many again. */
export const PHONE_PAGE = 20;

/** "Plans picked by the 20 sign-ups in this period: No plan picked yet 12 · Advocate 6 · Chambers 2".
 *  `byPlan` is the ledger's own (same filters as the "Sign-ups" chip), so the N is the chip's. */
export function signupsByPlanText(byPlan: Record<string, number>, period = 'in this period'): string | null {
  const entries = Object.entries(byPlan).filter(([, n]) => n > 0);
  if (entries.length === 0) return null;
  const total = entries.reduce((n, [, v]) => n + v, 0);
  const name = (p: string) => (p === 'none' || p === 'unknown' ? 'No plan picked yet' : PLAN_OPTIONS.find((o) => o.value === p)?.label ?? p);
  const parts = entries.sort((a, b) => b[1] - a[1]).map(([p, n]) => `${name(p)} ${n}`);
  return `Plans picked by the ${total} sign-up${total === 1 ? '' : 's'} ${period}: ${parts.join(' · ')}`;
}

/** Step 3: "10 paid (7 new, 3 renewals)"; credit packs named when there are any. No split → "10 paid". */
export function paidText(paid: number, split?: { new: number; renewals: number; packs: number } | null): string {
  if (!split || paid === 0) return `${paid} paid`;
  const parts = [
    split.new ? `${split.new} new` : null,
    split.renewals ? `${split.renewals} renewal${split.renewals === 1 ? '' : 's'}` : null,
    split.packs ? `${split.packs} credit pack${split.packs === 1 ? '' : 's'}` : null,
  ].filter(Boolean);
  return parts.length ? `${paid} paid (${parts.join(', ')})` : `${paid} paid`;
}

/** Short pill text so a status never wraps; the full label is its tooltip. */
const SHORT_LABEL: Record<string, string> = {
  checkout_started: 'Opened payment page',
  subscription_active: 'Paid · plan started',
  payment_mismatch: 'Wrong amount · review',
  on_hold: 'Payment failed (renewal)',
  complimentary: 'Free account given',
  complimentary_ended: 'Free account ended',
};

/** ₹824.82, or ₹699 when there are no paise. */
export function rupees(n: number | null | undefined): string {
  if (n == null) return '—';
  const whole = Math.abs(n - Math.round(n)) < 0.005;
  return `₹${(whole ? Math.round(n) : n).toLocaleString('en-IN', { minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: whole ? 0 : 2 })}`;
}

/** The one amount a ledger row shows: incl. GST, with the ex-GST value for a second line / tooltip. */
export function rowMoney(e: Pick<AdminBillingActivityRow, 'amountInr' | 'amountInclGstInr' | 'amountExGstInr' | 'amountExGstExact' | 'status'>):
  { main: string; ex: string | null; title: string | undefined } {
  const incl = e.amountInclGstInr !== undefined ? e.amountInclGstInr : e.amountInr;
  if (e.status === 'free') return { main: '₹0', ex: null, title: 'Free account: no charge' };
  if (!incl) return { main: '—', ex: null, title: undefined };
  const ex = e.amountExGstInr ?? null;
  return {
    main: rupees(incl),
    ex: ex != null && Math.abs(ex - incl) >= 0.005 ? `${rupees(ex)} ex-GST` : null,
    title: ex != null ? `${rupees(incl)} incl. GST · ${rupees(ex)} before GST${e.amountExGstExact ? '' : ' (worked out at 18%)'}` : undefined,
  };
}

type Range = 'all' | '7' | '30' | 'month' | 'custom';
const RANGES: Array<[Range, string]> = [['7', 'Last 7 days'], ['30', 'Last 30 days'], ['month', 'This month'], ['all', 'All time'], ['custom', 'Pick dates']];

export async function downloadPdf(id: string, invoiceNo: string): Promise<void> {
  const url = URL.createObjectURL(await adminApi.billingInvoicePdf(id));
  const a = document.createElement('a');
  a.href = url;
  a.download = `${invoiceNo.replace(/[^A-Za-z0-9-]/g, '_')}.pdf`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export function rangeDates(r: Range, custom: { from: string; to: string }): { from?: string; to?: string } {
  if (r === '7') return { from: istDay(-6), to: istDay() };
  if (r === '30') return { from: istDay(-29), to: istDay() };
  if (r === 'month') return { from: `${istDay().slice(0, 8)}01`, to: istDay() };
  if (r === 'custom') return { from: custom.from || undefined, to: custom.to || undefined };
  return {};
}

/** Billing ?focus= views opened from the Overview's to-do cards. */
export const FOCUS_VIEWS = ['payment_problems', 'plans_ending', 'payment_not_reflected'] as const;
export type FocusView = (typeof FOCUS_VIEWS)[number];
const STATUS_VALUES = new Set<string>(STATUS_CHIPS.map(([v]) => v));

/** ?focus= and ?status= from the address bar (unknown values ignored). */
export function billingParams(sp: URLSearchParams): { focus: FocusView | null; status: BillingActivityStatus } {
  const f = sp.get('focus');
  const s = sp.get('status');
  return {
    // ?focus=payment_not_applied (the firm status key) opens the same list (round 5d).
    focus: f === 'payment_not_applied' ? 'payment_not_reflected' : (FOCUS_VIEWS as readonly string[]).includes(f ?? '') ? (f as FocusView) : null,
    status: s && STATUS_VALUES.has(s) ? (s as BillingActivityStatus) : 'all',
  };
}

const FOCUS_TITLES: Record<FocusView, string> = {
  payment_problems: 'Payment problems', plans_ending: 'Plans ending in 7 days', payment_not_reflected: 'Paid · plan not updated',
};

/** The full list behind an Overview to-do card: same rule and count, every firm. */
function FocusList({ focus, onClose }: { focus: FocusView; onClose: () => void }) {
  const q = useCommandBucket(focus);
  const b = q.data;
  return (
    <section className="card col" style={{ padding: 20, gap: 10 }} aria-labelledby="bill-focus">
      <div className="row" style={{ justifyContent: 'space-between', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' }}>
        <h2 id="bill-focus" className="eyebrow" style={{ margin: 0 }}>
          {b ? `${b.label} · ${b.count}` : FOCUS_TITLES[focus]}
        </h2>
        <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>Show all billing</button>
      </div>
      {b?.hint && <p className="muted body-sm" style={{ margin: 0 }}>{b.hint}</p>}
      {q.isLoading && <Skeleton height={40} />}
      {q.isError && <div role="alert">Could not load this list.</div>}
      {b && b.items.length === 0 && <p className="muted body-sm" style={{ margin: 0 }}>Nothing here right now.</p>}
      {b && b.items.length > 0 && (
        <ul className="col" style={{ listStyle: 'none', margin: 0, padding: 0, gap: 6 }}>
          {b.items.map((it) => (
            <li key={it.id} className="row" style={{ gap: 8, justifyContent: 'space-between', flexWrap: 'wrap', borderTop: '1px solid var(--border-subtle)', paddingTop: 6 }}>
              <Link to={it.to} className="acc-focus-link">{it.title}</Link>
              <span className="muted body-sm">{itemMeta(it)}</span>
            </li>
          ))}
        </ul>
      )}
      {b?.extra && b.extra.count > 0 && (
        <p className="muted body-sm" style={{ margin: 0 }}>
          {b.extra.count} · {b.extra.label} · <Link to={b.extra.to}>Free accounts</Link>
        </p>
      )}
    </section>
  );
}

export function BillingView() {
  const { data: overview, isLoading: summaryLoading } = useAdminBilling();
  const [params, setParams] = useSearchParams();
  const fromUrl = billingParams(params);
  const [tab, setTab] = useState<'activity' | 'invoices'>('activity');
  const [status, setStatus] = useState<BillingActivityStatus>(fromUrl.status);
  const [plan, setPlan] = useState('');
  const [range, setRange] = useState<Range>('30');
  const [custom, setCustom] = useState({ from: '', to: '' });
  const [search, setSearch] = useState('');
  const [q, setQ] = useState('');
  const [showInternal, setShowInternal] = useState(false);
  const phone = useMediaQuery('(max-width: 640px)');
  const [phoneRows, setPhoneRows] = useState(PHONE_PAGE);

  const filters = { plan: plan || undefined, q: q || undefined, ...rangeDates(range, custom) };
  const activity = useBillingActivity({ ...filters, status, ...(showInternal ? { internal: 'show' as const } : {}) });
  const invoices = useBillingInvoices(filters);
  const totals = activity.data?.pages[0]?.totals;

  // The server filters each chip to exactly the rows it counts ("Opened payment page,
  // not paying" = the latest payment page in the range per firm not paying now).
  const rows = useMemo(() => activity.data?.pages.flatMap((p) => p.items) ?? [], [activity.data]);
  const invoiceRows = invoices.data?.pages.flatMap((p) => p.items) ?? [];
  // Phones: the newest 20 first, "Show more" for the rest (server paging stays the same).
  const shownRows = phone ? rows.slice(0, phoneRows) : rows;
  const hiddenInternal = totals?.hiddenInternal ?? 0;

  const s = overview?.summary;
  const tiles: Array<{ label: string; value: string; hint: string; to?: string }> = s ? [
    { label: 'Paying now', value: String(s.payingFirms), hint: 'Paid plans still running · internal / test accounts left out' },
    { label: 'Monthly revenue', value: inr(s.mrrInr, false), hint: 'Ex-GST, yearly plans per month' },
    { label: 'Renewal due', value: String(s.renewalsDue ?? 0), hint: 'Paid plans ending in 7 days' },
    { label: 'Ended, not renewed', value: String(s.endedRecently ?? 0), hint: 'Paid plans that ran out and were not renewed (last 30 days)', to: '/admin/firms?status=plan_ended' },
    { label: 'Free accounts', value: String(s.complimentaryFirms ?? 0), hint: 'Given by DifAi, running now · not revenue', to: '/admin/complimentary' },
    { label: 'Follow up', value: String(s.abandonedCheckouts), hint: 'Opened payment page, not paying now (last 30 days)' },
    ...((s.paymentsToReview ?? 0) > 0 ? [{ label: 'Payments to review', value: String(s.paymentsToReview), hint: 'Wrong amount: nothing applied (30 days)' }] : []),
  ] : [];

  const c = totals?.counts;
  // The footer uses the ledger's own split (same filters as the "Sign-ups" chip, so the same N);
  // an older API without it falls back to the 30-day summary.
  const footerByPlan = totals?.signupsByPlan ?? (range === '30' && !plan && !q ? s?.signupsByPlan : undefined);
  const steps: Array<{ n: number; label: string; value: string; status?: BillingActivityStatus; to?: string; title?: string }> = [
    { n: 1, label: 'Signed up', value: String(c?.signup ?? '—'), status: 'signup' },
    { n: 2, label: 'Plan chosen', value: c ? `${c.checkout} opened payment, not paying` : '—', status: 'checkout' },
    { n: 3, label: 'Payment', value: c ? `${paidText(c.paid, totals?.paidSplit)} · ${c.failed} payment failed${c.review ? ` · ${c.review} wrong amount` : ''}` : '—', status: 'paid' },
    { n: 4, label: 'GST invoice', value: totals ? `${totals.invoices} issued` : '—' },
    { n: 5, label: 'Renewal due', value: s ? `${s.renewalsDue ?? 0} in 7 days` : '—' },
    // Review round 5: the tile's rule (plan ran out, not renewed, from the renewal day), not ledger events.
    { n: 6, label: 'Ran out, not renewed', value: totals?.plansEnded != null ? String(totals.plansEnded) : '—', to: '/admin/firms?status=plan_ended',
      title: 'Paid plans whose renewal day fell in this period and that were not renewed (same rule as the "Ended, not renewed" tile)' },
    { n: 7, label: 'Refunded', value: 'In Razorpay' },
  ];

  return (
    <div className="col stagger billing-view" style={{ gap: 24 }}>
      <header>
        <div className="eyebrow" style={{ marginBottom: 8 }}>Billing</div>
        <h1 className="display-md">Plans and payments</h1>
        <p className="muted" style={{ fontSize: 13, marginTop: 8, maxWidth: 680, lineHeight: 1.55 }}>
          Every sign-up, payment page, payment and GST invoice, newest first. Free accounts given by DifAi are
          counted on their own and never as revenue.
        </p>
      </header>

      {fromUrl.focus && (
        <FocusList focus={fromUrl.focus} onClose={() => { const next = new URLSearchParams(params); next.delete('focus'); setParams(next, { replace: true }); }} />
      )}

      {summaryLoading || !s ? <Skeleton width="100%" height={96} /> : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 12 }}>
          {tiles.map((t) => {
            const body = (
              <>
                <div className="eyebrow">{t.label}</div>
                <div className="tabular bill-tile-value">{t.value}</div>
                <div className="muted" style={{ fontSize: 11, marginTop: 4 }}>{t.hint}</div>
              </>
            );
            return t.to
              ? <Link key={t.label} to={t.to} className="card card-hover" style={{ padding: 16, color: 'inherit', textDecoration: 'none' }}>{body}</Link>
              : <div key={t.label} className="card" style={{ padding: 16 }}>{body}</div>;
          })}
        </div>
      )}

      <section className="card" style={{ padding: 20 }} aria-labelledby="bill-steps">
        <h2 id="bill-steps" className="eyebrow" style={{ margin: '0 0 12px' }}>How accounts moved in this period</h2>
        <ol style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(128px, 1fr))', gap: 8, listStyle: 'none', margin: 0, padding: 0 }}>
          {steps.map((st) => {
            const inner = (
              <>
                <span className="eyebrow">{st.n}. {st.label}</span>
                <span className="tabular" style={{ fontSize: 14, fontWeight: 600, marginTop: 4, whiteSpace: 'normal' }}>{st.value}</span>
              </>
            );
            const box = { width: '100%', minHeight: 64, display: 'flex', flexDirection: 'column' as const, alignItems: 'flex-start',
              padding: '10px 12px', border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-sm)', textAlign: 'left' as const };
            return (
              <li key={st.n}>
                {st.to ? (
                  <Link to={st.to} title={st.title} className="row-clickable" style={{ ...box, color: 'inherit', textDecoration: 'none' }}>{inner}</Link>
                ) : st.status ? (
                  <button type="button" className={`row-clickable${status === st.status ? ' active' : ''}`} aria-pressed={status === st.status}
                    onClick={() => { setStatus(st.status!); setTab('activity'); }}
                    style={{ ...box, background: status === st.status ? 'var(--bg-surface-2)' : 'transparent', color: 'inherit', cursor: 'pointer', font: 'inherit' }}>
                    {inner}
                  </button>
                ) : <div style={box}>{inner}</div>}
              </li>
            );
          })}
        </ol>
      </section>

      <section className="card col" style={{ padding: 20, gap: 12 }} aria-label="Filters">
        <div className="row" style={{ gap: 6, flexWrap: 'wrap' }} role="group" aria-label="Period">
          {RANGES.map(([v, l]) => (
            <button key={v} type="button" className={`chip${range === v ? ' active' : ''}`} aria-pressed={range === v} onClick={() => setRange(v)}>{l}</button>
          ))}
        </div>
        {range === 'custom' && (
          <div className="row" style={{ gap: 8, flexWrap: 'wrap', alignItems: 'flex-end' }}>
            <label className="body-sm" style={{ display: 'flex', flexDirection: 'column', gap: 4, flex: '1 1 160px' }}>From
              <DatePicker value={custom.from} max={custom.to || istDay()} onChange={(v) => setCustom((x) => ({ ...x, from: v }))} placeholder="Start date" />
            </label>
            <label className="body-sm" style={{ display: 'flex', flexDirection: 'column', gap: 4, flex: '1 1 160px' }}>To
              <DatePicker value={custom.to} min={custom.from || undefined} max={istDay()} onChange={(v) => setCustom((x) => ({ ...x, to: v }))} placeholder="End date" />
            </label>
          </div>
        )}
        <div className="row" style={{ gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <form style={{ flex: '2 1 240px', display: 'flex', gap: 8, minWidth: 0 }} onSubmit={(e) => { e.preventDefault(); setQ(search.trim()); }}>
            <input className="input" type="search" value={search} onChange={(e) => { setSearch(e.target.value); if (!e.target.value) setQ(''); }}
              placeholder="Search firm, person, invoice" title="Firm, name, email, phone or invoice no." aria-label="Search billing: firm, name, email, phone or invoice no." style={{ flex: 1, minWidth: 0 }} />
            <button type="submit" className="btn">Search</button>
          </form>
          <div style={{ flex: '1 1 180px', minWidth: 160 }}>
            <Select value={plan} onChange={setPlan} options={PLAN_OPTIONS} />
          </div>
        </div>
        {tab === 'activity' && (
          <div className="row" style={{ gap: 6, flexWrap: 'wrap' }} role="group" aria-label="What happened">
            {STATUS_CHIPS.map(([v, l]) => (
              <button key={v} type="button" className={`chip chip-sm${status === v ? ' active' : ''}`} aria-pressed={status === v} onClick={() => { setStatus(v); setPhoneRows(PHONE_PAGE); }}>
                {l}{c && v !== 'all' ? ` · ${c[v]}` : ''}
              </button>
            ))}
          </div>
        )}
        {tab === 'activity' && (
          <label className="bill-internal-toggle body-sm">
            <input type="checkbox" role="switch" aria-checked={showInternal} checked={showInternal} onChange={(e) => setShowInternal(e.target.checked)} />
            <span>Show internal / test accounts</span>
            {/* The separator is its own span, hidden on phones so a wrapped line never starts with a dot. */}
            {!showInternal && hiddenInternal > 0 && <span className="muted bill-internal-note"><span className="bill-sep" aria-hidden> · </span>{hiddenInternal} internal / test row{hiddenInternal === 1 ? '' : 's'} hidden</span>}
            {showInternal && <span className="muted bill-internal-note"><span className="bill-sep" aria-hidden> · </span>shown with an Internal badge, never in the counts or totals</span>}
          </label>
        )}
      </section>

      <section aria-label="Money in this period" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 12 }}>
        {[
          ['Collected in period (ex-GST)', rupees(totals?.collectedExGstInr), `${totals?.invoices ?? 0} GST invoices in this period`],
          ['GST', rupees(totals?.gstInr), 'CGST + SGST + IGST'],
          ['Total received', rupees(totals?.totalInr), 'Including GST'],
          // Refunds are not recorded in DifAi: never show ₹0 as if it were a fact.
          ['Refunds', totals?.refundsTracked ? rupees(totals.refundsInr) : 'Not tracked', 'Refunds are not tracked in DifAi yet: check the Razorpay dashboard'],
        ].map(([l, v, hint]) => (
          <div key={l} className="card" style={{ padding: 16 }}>
            <div className="eyebrow">{l}</div>
            <div className="tabular bill-money-value">{activity.isLoading ? '…' : v}</div>
            <div className="muted" style={{ fontSize: 11, marginTop: 4 }}>{hint}</div>
          </div>
        ))}
      </section>

      {totals?.leftOut && totals.leftOut.invoices > 0 && (
        <p className="muted body-sm" role="note" style={{ margin: '-12px 0 0' }}>
          Internal and test payments left out: {rupees(totals.leftOut.totalInr)} on {totals.leftOut.invoices} GST invoice{totals.leftOut.invoices === 1 ? '' : 's'} (incl. GST).
          These totals plus that amount match the GST invoice register. Payment counts above leave out test (₹1 or less, simulated) payments too.
        </p>
      )}

      <div className="row" style={{ gap: 6 }} role="tablist" aria-label="List">
        <button type="button" role="tab" aria-selected={tab === 'activity'} className={`chip${tab === 'activity' ? ' active' : ''}`} onClick={() => setTab('activity')}>Activity</button>
        <button type="button" role="tab" aria-selected={tab === 'invoices'} className={`chip${tab === 'invoices' ? ' active' : ''}`} onClick={() => setTab('invoices')}>GST invoices</button>
      </div>

      {tab === 'activity' ? (
        <section className="col" style={{ gap: 12 }}>
          {status === 'checkout' && (
            <p className="muted body-sm" style={{ margin: 0 }}>One row per person: their latest payment page in this period, only people not paying now and without a free account. Tap the number to message them on WhatsApp.</p>
          )}
          {activity.isError ? <div role="alert" className="card" style={{ padding: 16 }}>Could not load billing. {(activity.error as Error)?.message}</div> : (
            <div className="admin-tablewrap" style={{ overflowX: 'auto', maxWidth: '100%' }}>
              <table className="tbl">
                <thead>
                  <tr><th>When</th><th>Who</th><th>What happened</th><th>Plan</th><th style={{ textAlign: 'right', whiteSpace: 'nowrap' }} title="What the customer pays, GST included. Before GST is on the second line.">Amount incl. GST</th><th>Invoice</th><th>Now on</th></tr>
                </thead>
                <tbody>
                  {activity.isLoading && <tr><td colSpan={7}><Skeleton height={40} /></td></tr>}
                  {shownRows.map((e) => { const money = rowMoney(e); return (
                    <tr key={e.id}>
                      <td className="tabular" style={{ fontSize: 12, whiteSpace: 'nowrap' }} title={fmtWhen(e.createdAt)}>
                        <div>
                          {fmtAdminDate(e.createdAt)}
                          <div className="muted" style={{ fontSize: 11 }}>{fmtAdminTime(e.createdAt)}</div>
                        </div>
                      </td>
                      <td>
                        <div>
                          <Link to={`/admin/firms/${e.firmId}`}>{e.firmName ?? e.userName ?? 'Firm'}</Link>
                          {e.internal && <span className="badge badge-vermillion acc-badge-xs" style={{ marginLeft: 6, fontSize: 10 }} title="Internal / test account: not in the counts or totals">Internal</span>}
                          {e.userName && e.userName !== e.firmName && <div style={{ fontSize: 12 }}>{e.userName}</div>}
                          {e.byAdmin && <div className="muted" style={{ fontSize: 11 }}>{e.status === 'free' ? 'given' : 'recorded'} by {e.byAdmin}</div>}
                          <div className="muted" style={{ fontSize: 11 }}>
                            {e.email ?? ''}
                            {e.phone && <> · <a href={`https://wa.me/${e.phone.replace(/^\+/, '')}`} target="_blank" rel="noreferrer">{e.phone}</a></>}
                        </div>
                        </div>
                      </td>
                      <td style={{ fontSize: 12 }}>
                        <div>
                          <Badge tone={STATUS_TONE[e.status] ?? 'default'} title={e.label} style={{ whiteSpace: 'nowrap' }}>{e.status === 'test' ? e.label : SHORT_LABEL[e.kind] ?? e.label}</Badge>
                          {(e.status === 'review' || e.status === 'free' || e.status === 'ended') && e.note && (
                            <div className="muted" style={{ fontSize: 11, marginTop: 4, maxWidth: 320 }}>{e.note}</div>
                          )}
                        </div>
                      </td>
                      <td style={{ fontSize: 12 }}>
                        <div>
                          {e.planLabel ?? '—'}
                          {e.cycle && e.cycle !== 'one-time' && <span className="muted"> · {e.cycle === 'annual' ? 'yearly' : e.cycle}</span>}
                        </div>
                      </td>
                      <td className="tabular" style={{ fontSize: 12, textAlign: 'right', whiteSpace: 'nowrap' }} title={money.title}>
                        <div>
                          {money.main}
                          {money.ex && <div className="muted" style={{ fontSize: 11 }}>{money.ex}</div>}
                          {e.status === 'review' && e.expectedInr != null && <div className="muted" style={{ fontSize: 11 }}>expected {rupees(e.expectedInr)}</div>}
                        </div>
                      </td>
                      <td style={{ fontSize: 12 }}>
                        {e.invoice
                          ? <button type="button" className="btn btn-ghost btn-sm tabular" onClick={() => void downloadPdf(e.invoice!.id, e.invoice!.invoiceNo)}>{e.invoice.invoiceNo}</button>
                          : e.invoiceMissing ? <Badge tone="vermillion">Missing</Badge> : <span className="muted">—</span>}
                      </td>
                      <td style={{ fontSize: 12, minWidth: 130 }}>{e.nowOn}</td>
                    </tr>
                  ); })}
                  {!activity.isLoading && rows.length === 0 && (
                    <tr><td colSpan={7} className="muted" style={{ textAlign: 'center', padding: 32 }}>Nothing for these filters.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
          {phone && rows.length > shownRows.length && (
            <button type="button" className="btn" style={{ alignSelf: 'center' }} onClick={() => setPhoneRows((n) => n + PHONE_PAGE)}>
              Show more ({rows.length - shownRows.length} more loaded)
            </button>
          )}
          {activity.hasNextPage && (!phone || rows.length <= shownRows.length) && (
            <button type="button" className="btn" style={{ alignSelf: 'center' }} disabled={activity.isFetchingNextPage} onClick={() => void activity.fetchNextPage()}>
              {activity.isFetchingNextPage ? 'Loading…' : 'Show older'}
            </button>
          )}
        </section>
      ) : (
        <section className="col" style={{ gap: 12 }}>
          {invoices.isError ? <div role="alert" className="card" style={{ padding: 16 }}>Could not load invoices.</div> : (
            <div className="admin-tablewrap" style={{ overflowX: 'auto', maxWidth: '100%' }}>
              <table className="tbl">
                <thead>
                  <tr><th>Date</th><th>Invoice no.</th><th>Practice</th><th>Plan</th><th style={{ textAlign: 'right' }}>Ex-GST</th><th style={{ textAlign: 'right' }}>GST</th><th style={{ textAlign: 'right' }}>Total</th><th /></tr>
                </thead>
                <tbody>
                  {invoices.isLoading && <tr><td colSpan={8}><Skeleton height={40} /></td></tr>}
                  {invoiceRows.map((inv) => (
                    <tr key={inv.id}>
                      <td style={{ fontSize: 12, whiteSpace: 'nowrap' }}>{fmtDay(inv.issuedAt)}</td>
                      <td className="tabular" style={{ fontSize: 12 }}>{inv.invoiceNo}</td>
                      <td style={{ fontSize: 12 }}><Link to={`/admin/firms/${inv.firmId}`}>{inv.practice ?? 'Firm'}</Link></td>
                      <td style={{ fontSize: 12 }}>{inv.planLabel}{inv.cycle && inv.cycle !== 'one-time' && <span className="muted"> · {inv.cycle === 'annual' ? 'yearly' : inv.cycle}</span>}</td>
                      <td className="tabular" style={{ fontSize: 12, textAlign: 'right' }}>{inr(inv.taxableInr)}</td>
                      <td className="tabular" style={{ fontSize: 12, textAlign: 'right' }}>{inr(inv.taxInr)}</td>
                      <td className="tabular" style={{ fontSize: 12, textAlign: 'right' }}>{inr(inv.totalInr)}</td>
                      <td><button type="button" className="btn btn-ghost btn-sm" onClick={() => void downloadPdf(inv.id, inv.invoiceNo)}>PDF</button></td>
                    </tr>
                  ))}
                  {!invoices.isLoading && invoiceRows.length === 0 && (
                    <tr><td colSpan={8} className="muted" style={{ textAlign: 'center', padding: 24 }}>No invoices for these filters.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
          {invoices.hasNextPage && (
            <button type="button" className="btn" style={{ alignSelf: 'center' }} disabled={invoices.isFetchingNextPage} onClick={() => void invoices.fetchNextPage()}>
              {invoices.isFetchingNextPage ? 'Loading…' : 'Show older'}
            </button>
          )}
        </section>
      )}

      {footerByPlan && signupsByPlanText(footerByPlan) && (
        <p className="muted" style={{ fontSize: 12, margin: 0 }}>{signupsByPlanText(footerByPlan)}.</p>
      )}
    </div>
  );
}
