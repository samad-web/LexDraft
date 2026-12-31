import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { Icon, Skeleton } from '@lexdraft/ui';
import type { BillingCycle, BillingPlanId, BillingStateResponse, PaidPlanId, SubscriptionInvoice } from '@lexdraft/types';
import { CycleToggle, gstLine, MunshiPicker, PLAN_NAME, PlanCards, planTotal } from '@/components/PlanCards';
import { CreditMeter } from '@/components/DraftMeter';
import { BriefPacks } from '@/components/BriefPacks';
import { MunshiPanel } from '@/components/MunshiPanel';
import { GetTheApp } from '@/components/GetTheApp';
import { currentPlanId, isPaidId } from '@/lib/current-plan';
import { downloadSubscriptionInvoice, PAYMENT_REVIEW_MESSAGE, useBilling, useStartCheckout, useSubscriptionInvoices, useOnboardingProfile } from '@/hooks/useBilling';
import { isNativeApp } from '@/lib/google';
import { NATIVE_COPY } from '@/lib/play-policy';

function formatDate(iso: string | null): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' });
}

/** "Chambers · up to 3 advocates + 1 Munshi seat" / "Advocate". */
function planLabel(plan: string, advocates: number, munshi: number): string {
  const adv = plan === 'chambers' || plan === 'law_firm' ? ` · up to ${advocates} advocates`
    : plan === 'associates' || plan === 'practice' || plan === 'enterprise' ? ` · ${advocates} advocates` : '';
  const mun = munshi > 0 ? ` + ${munshi} Munshi seat${munshi === 1 ? '' : 's'}` : '';
  return `${PLAN_NAME[plan] ?? plan}${adv}${mun}`;
}

/** Paid plan picked at onboarding, not paid yet (no free trial). */
const paymentPending = (c: BillingStateResponse['current']) =>
  c.planStatus === 'trial' && !c.freePlan && !c.subscribed && isPaidId(c.selectedPlan);

/** Android app: status only, never "pay" (Play payments policy). */
export function statusLine(c: BillingStateResponse['current']): string {
  const id = currentPlanId(c);
  const name = id ? PLAN_NAME[id] ?? id : '';
  if (c.freePlan) return `Free plan · free till ${formatDate(c.trialEndsAt)}`;
  if (isNativeApp() && (paymentPending(c) || c.planStatus === 'past_due')) return `${name} · ${NATIVE_COPY.planInactive}`;
  if (paymentPending(c)) return `${name} · payment not finished yet. Pay below to keep using DifAi.`;
  if (c.planStatus === 'trial') return `${name} trial · ends ${formatDate(c.trialEndsAt)}`;
  if (c.planStatus === 'past_due') return `${name} · payment due. Update your payment to keep access.`;
  if (c.planStatus === 'cancelled') return `${name} · cancelled`;
  const cycle = c.billingCycle === 'annual' ? 'yearly' : c.billingCycle === 'monthly' ? 'monthly' : null;
  return `${planLabel(id ?? '', c.seats, c.munshiSeats)}${cycle ? ` · billed ${cycle}` : ''}${c.renewsAt ? ` · paid until ${formatDate(c.renewsAt)}` : ''}`;
}

/** GST tax invoices for this practice's payments, newest first. Hidden until there is one. */
function SubscriptionInvoices() {
  const { data: items } = useSubscriptionInvoices(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  if (!items?.length) return null;
  const download = async (inv: SubscriptionInvoice) => {
    setBusy(inv.id);
    setFailed(null);
    try {
      await downloadSubscriptionInvoice(inv);
    } catch {
      setFailed(inv.id);
    } finally {
      setBusy(null);
    }
  };
  return (
    <section aria-label="Invoices" style={{ marginTop: 24 }}>
      <h2 className="cm-plans-title" style={{ marginBottom: 12 }}>Invoices</h2>
      <div className="card cm-table-card">
        <table className="tbl">
          <thead>
            <tr>
              <th>Date</th>
              <th>Invoice no.</th>
              <th className="col-hide-mobile">Plan</th>
              <th style={{ textAlign: 'right' }}>Amount (incl. GST)</th>
              <th aria-label="Download" />
            </tr>
          </thead>
          <tbody>
            {items.map((inv) => (
              <tr key={inv.id}>
                <td>{formatDate(inv.issuedAt)}</td>
                <td>{inv.invoiceNo}</td>
                <td className="col-hide-mobile">
                  {planLabel(inv.plan, inv.seats, inv.munshiSeats)} · {inv.cycle === 'annual' ? 'yearly' : inv.cycle === 'one-time' ? 'one-time' : 'monthly'}
                </td>
                <td style={{ textAlign: 'right' }}>₹{inv.totalInr.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
                <td className="cm-row-actions">
                  <button type="button" className="btn btn-ghost btn-sm" disabled={busy === inv.id} onClick={() => void download(inv)}>
                    {busy === inv.id ? 'Preparing…' : failed === inv.id ? 'Retry' : 'Download PDF'}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export function BillingView() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [params, setParams] = useSearchParams();
  const returned = params.get('checkout');
  // Back from Razorpay: the plan flips when the webhook lands, so poll briefly.
  const [waiting, setWaiting] = useState(returned === 'done' || returned === 'paid');
  const { data, isLoading } = useBilling({ refetchInterval: waiting ? 3000 : false });
  const checkout = useStartCheckout();
  const [cycle, setCycle] = useState<BillingCycle>('monthly');
  const [selected, setSelected] = useState<BillingPlanId | null>(null);
  const [munshi, setMunshi] = useState(0);
  const [coupon, setCoupon] = useState('');
  const native = isNativeApp();

  const current = data ? currentPlanId(data.current) : null;
  const paid = !!data?.current.subscribed && data.current.planStatus === 'active';
  // The payment arrived with an amount that does not match the order: DifAi
  // checks it by hand, so stop waiting and say so (review item 23).
  const underReview = !!data?.paymentReview;
  // First payment done: practice + ID details next (owner 2026-12-25).
  const backFromPay = returned === 'done' || returned === 'paid';
  const profile = useOnboardingProfile(backFromPay && !native);
  useEffect(() => {
    if (backFromPay && paid && profile.data && !profile.data.complete) navigate('/finish-profile', { replace: true });
  }, [backFromPay, paid, profile.data, navigate]);

  useEffect(() => {
    if (!waiting) return;
    if (underReview) { setWaiting(false); return; }
    if (paid) {
      setWaiting(false);
      // Features and limits come from the new plan: refetch everything.
      void qc.invalidateQueries();
      return;
    }
    const t = setTimeout(() => setWaiting(false), 60_000);
    return () => clearTimeout(t);
  }, [waiting, paid, underReview, qc]);

  // Back from paying for a Brief Pack: the credits land with the webhook.
  useEffect(() => {
    if (returned !== 'pack-done') return;
    const ts = [2000, 5000, 10000, 20000].map((ms) => setTimeout(() => void qc.invalidateQueries({ queryKey: ['credits'] }), ms));
    return () => ts.forEach(clearTimeout);
  }, [returned, qc]);

  useEffect(() => {
    if (data?.current.billingCycle) setCycle(data.current.billingCycle);
  }, [data?.current.billingCycle]);

  // The Munshi picker starts at the seats the firm already pays for.
  useEffect(() => {
    if (data) setMunshi(Math.min(4, data.current.munshiSeats));
  }, [data?.current.munshiSeats]);

  const clearReturn = () => {
    const next = new URLSearchParams(params);
    next.delete('checkout');
    setParams(next, { replace: true });
  };

  const chosen = data?.plans.find((p) => p.id === selected) ?? null;
  // Pay per period (no Autopay): the same plan again adds a period after the
  // current end; a different plan starts today and the days left on the
  // current one are not carried over.
  const renewing = !!chosen && chosen.id === current && paid && data?.current.munshiSeats === munshi;
  const switching = !!chosen && paid && !renewing;

  return (
    <div className="col stagger cm-billing" style={{ gap: 24 }}>
      <header className="page-header">
        <div className="page-header-row">
          <div className="page-header-text">
            <div className="cm-label" style={{ marginBottom: 10 }}>Plan &amp; billing</div>
            <h1 className="heading-xl">Your plan</h1>
            {data && <p className="body-sm muted page-header-desc">{statusLine(data.current)}</p>}
          </div>
        </div>
      </header>

      {(returned === 'done' || returned === 'paid') && underReview && (
        <div role="status" className="cm-notice">
          <span className="cm-notice-icon" aria-hidden><Icon name="check" size={14} /></span>
          <span>{PAYMENT_REVIEW_MESSAGE} You do not need to pay again.</span>
          <button type="button" className="btn btn-sm" onClick={clearReturn}>Dismiss</button>
        </div>
      )}
      {returned === 'done' && !underReview && (
        <div role="status" className="cm-notice">
          <span className="cm-notice-icon" aria-hidden><Icon name="check" size={14} /></span>
          <span>
            {paid
              ? 'Payment received. Your plan is active.'
              : waiting
                ? 'Payment received. Activating your plan…'
                : 'We have not heard from the payment provider yet. Refresh in a minute; if your plan still shows the old one, write to support.'}
          </span>
          <button type="button" className="btn btn-sm" onClick={clearReturn}>Dismiss</button>
        </div>
      )}
      {returned === 'paid' && !underReview && (
        <div role="status" className="cm-notice">
          <span className="cm-notice-icon" aria-hidden><Icon name="check" size={14} /></span>
          <span>Payment received. Your plan or credits update in a few seconds.</span>
          <button type="button" className="btn btn-sm" onClick={clearReturn}>Dismiss</button>
        </div>
      )}
      {(returned === 'done' || returned === 'paid') && paid && <GetTheApp />}
      {returned === 'cancelled' && (
        <div role="status" className="cm-notice">
          <span className="cm-notice-icon" aria-hidden><Icon name="close" size={13} /></span>
          <span>Payment cancelled. Nothing was charged.</span>
          <button type="button" className="btn btn-sm" onClick={clearReturn}>Dismiss</button>
        </div>
      )}

      {isLoading || !data ? (
        <div className="col" style={{ gap: 16 }} aria-busy="true">
          <Skeleton width="100%" height={120} />
          <Skeleton width="100%" height={320} />
        </div>
      ) : (
        <>
          <section className="cm-current" aria-label="Current plan">
            <div>
              <div className="cm-label">Current plan</div>
              <div className="cm-current-plan">
                {current ? PLAN_NAME[current] ?? current : 'Free'}
                <span className={data.current.planStatus === 'active' ? 'cm-pill cm-pill--ink' : 'cm-pill cm-pill--line'}>
                  {STATUS_WORD[data.current.planStatus ?? ''] ?? data.current.planStatus ?? 'Free'}
                </span>
              </div>
              {/* No fallback text: "Plan & billing" repeated the page title (walk 8). */}
              {data.plans.find((p) => p.id === current)?.for && (
                <div className="cm-current-note">{data.plans.find((p) => p.id === current)?.for}</div>
              )}
            </div>
            {/* iPhone / Android app: plan status only (App Store 3.1.1, Play
                payments policy): no "Paid until" or billing rows, and no
                date column at all when there is no date. */}
            {(!native || planDateIso(data.current)) && (
              <div>
                <div className="cm-label">{planDateLabel(data.current, native)}</div>
                <div className="cm-current-v">{formatDate(planDateIso(data.current))}</div>
                {daysLeftNote(data.current) && <div className="cm-current-note">{daysLeftNote(data.current)}</div>}
              </div>
            )}
            {!native && (
              <div>
                <div className="cm-label">Billing</div>
                <div className="cm-current-v">
                  {data.current.billingCycle === 'annual' ? 'Yearly' : data.current.billingCycle === 'monthly' ? 'Monthly' : 'Not set up'}
                </div>
                <div className="cm-current-note">UPI, cards and netbanking via Razorpay</div>
              </div>
            )}
          </section>

          <section className="cm-usage" aria-label="AI credits this month">
            <CreditMeter />
          </section>

          {!native && <BriefPacks packs={data.packs ?? []} canBuy={data.canManage} coupon={coupon.trim()} />}

          {/* Advocate plan owner: invite and remove their Munshi here
              (Chambers, Firm and Enterprise use People & Roles). */}
          {data.canManage && data.current.planTier === 'Solo' && data.current.munshiSeats > 0 && (
            <MunshiPanel seats={data.current.munshiSeats} />
          )}

          {/* Android app: no amounts in rupees (Play payments policy). */}
          {data.canManage && !native && <SubscriptionInvoices />}

          {/* Android app: plan status only. No plan picker or checkout until Play
              Billing exists (Play payments policy). */}
          {!native && (<>
          <div className="cm-plans-head">
            <h2 className="cm-plans-title">Choose a plan</h2>
            <CycleToggle cycle={cycle} onChange={setCycle} />
          </div>
          <PlanCards plans={data.plans} cycle={cycle} selected={selected} onSelect={setSelected} currentId={current} columns={4} />

          {!data.canManage && (
            <p className="body-sm muted">Only the account owner can change the plan. Ask them to upgrade from this page.</p>
          )}
          {data.canManage && chosen && (
            <div className="cm-checkout">
              <span className="cm-checkout-text">
                <strong>{chosen.name}</strong>
                {chosen.id === 'enterprise' && 'Firms with nine or more advocates get a custom quote: seats and AI credits set to your size. Talk to us and we will set it up.'}
                {isPaidId(chosen.id) && (
                  !data.paymentsEnabled || !chosen.purchasable
                    ? 'Online payment is being switched on. Please try again soon.'
                    : `${gstLine(planTotal(chosen, cycle, munshi))} for one ${cycle === 'annual' ? 'year' : 'month'}; nothing is charged automatically. Pay with UPI, card or netbanking through Razorpay.`
                      + (renewing ? ` It adds a ${cycle === 'annual' ? 'year' : 'month'} after ${formatDate(data.current.renewsAt)}.` : '')
                      + (switching ? ' It starts today; the days left on your current plan are not carried over.' : '')
                )}
              </span>
              {chosen.id === 'enterprise' && (
                <button type="button" className="btn btn-primary" onClick={() => navigate('/signup?intent=demo')}>Talk to us</button>
              )}
              <MunshiPicker plan={chosen} cycle={cycle} munshi={munshi} min={0} onChange={setMunshi} />
              {isPaidId(chosen.id) && (
                <label className="cm-seats">
                  <span>Code</span>
                  <input className="input" value={coupon} onChange={(e) => setCoupon(e.target.value)} placeholder="Optional" maxLength={40} style={{ maxWidth: 160 }} />
                </label>
              )}
              {isPaidId(chosen.id) && (
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={!data.paymentsEnabled || !chosen.purchasable || checkout.isPending}
                  onClick={() => isPaidId(chosen.id) && checkout.mutate(
                    { plan: chosen.id, cycle, munshi, ...(coupon.trim() ? { coupon: coupon.trim() } : {}) },
                  )}
                >
                  {checkout.isPending ? 'Opening payment…' : renewing ? `Renew ${chosen.name}` : paid ? `Switch to ${chosen.name}` : `Pay for ${chosen.name}`}
                </button>
              )}
            </div>
          )}
          {checkout.isError && (
            <div role="alert" className="cm-error-line"><Icon name="flag" size={13} /> {checkout.error.message}</div>
          )}
          </>)}
        </>
      )}
    </div>
  );
}

const STATUS_WORD: Record<string, string> = {
  trial: 'Trial',
  active: 'Active',
  past_due: 'Payment due',
  cancelled: 'Cancelled',
};

/** The date the plan column shows: trial / free end, else the paid-through date. */
export function planDateIso(c: BillingStateResponse['current']): string | null {
  return c.planStatus === 'trial' || c.freePlan ? c.trialEndsAt : c.renewsAt;
}

/** Label over that date. The apps never say "Pay by" / "Paid until". */
export function planDateLabel(c: BillingStateResponse['current'], native: boolean): string {
  if (c.freePlan) return 'Free until';
  if (paymentPending(c)) return native ? 'Ends' : 'Pay by';
  if (c.planStatus === 'trial') return 'Trial ends';
  return native ? 'Active until' : 'Paid until';
}

/** "12 days left"; '' when there is no date (the value already shows "—"). */
export function daysLeftNote(c: BillingStateResponse['current']): string {
  const iso = planDateIso(c);
  if (!iso) return c.planStatus === 'cancelled' && !isNativeApp() ? 'Pick a plan to continue' : '';
  const days = Math.ceil((new Date(iso).getTime() - Date.now()) / 86_400_000);
  if (Number.isNaN(days)) return '—';
  if (days < 0) return 'Ended';
  if (days === 0) return 'Today';
  return `${days} day${days === 1 ? '' : 's'} left`;
}
