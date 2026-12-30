import { Badge, type BadgeTone } from '@lexdraft/ui';
import type { AdminFirmBillingTimeline } from '@lexdraft/types';
import { fmtWhen, inr, useFirmBillingTimeline } from '../billing-queries';
import { downloadPdf } from './BillingView';

type Step = AdminFirmBillingTimeline['items'][number]['step'];
const STEP_LABEL: Record<Step, string> = {
  signed_up: 'Signed up', plan_chosen: 'Plan chosen', payment: 'Payment', invoice: 'Invoice', renewal: 'Renewal',
  ended: 'Ended', free: 'Free account', next: 'Next',
};
const STEP_TONE: Record<Step, BadgeTone> = {
  signed_up: 'default', plan_chosen: 'cobalt', payment: 'sage', invoice: 'default', renewal: 'sage', ended: 'default', free: 'cream', next: 'amber',
};

/** One firm's billing life in the order it happened, ending with what comes next (razorpay-billing.md). */
/** Plain words for a line DifAi worked out rather than recorded (fix round 3: was "from the plan dates"). */
export function derivedNote(step: Step): string {
  if (step === 'signed_up') return 'the day the account was made (no sign-up step was recorded)';
  if (step === 'ended') return 'the end date has passed (no event was recorded)';
  return 'worked out from the plan’s end date, not a recorded event';
}

export function FirmBillingTimelineCard({ firmId }: { firmId: string }) {
  const { data, isLoading, isError } = useFirmBillingTimeline(firmId);
  return (
    <section className="card" style={{ padding: 24 }} aria-labelledby={`btl-${firmId}`}>
      <div className="row" style={{ alignItems: 'baseline', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
        <h2 id={`btl-${firmId}`} className="heading-lg">Billing timeline</h2>
        <span className="spacer" />
        {data && <span className="body-sm muted">Now: {data.current}</span>}
      </div>
      {isLoading ? <div className="muted">Loading…</div> : isError || !data ? <div role="alert">Could not load the billing timeline.</div>
        : data.items.length === 0 ? <div className="muted body-sm">Nothing yet.</div> : (
          <ol style={{ listStyle: 'none', margin: 0, padding: 0 }}>
            {data.items.map((it, i) => (
              <li key={`${it.at}-${i}`} style={{ display: 'grid', gridTemplateColumns: '16px 1fr', gap: 12, paddingBottom: i === data.items.length - 1 ? 0 : 14 }}>
                <span aria-hidden style={{ position: 'relative', display: 'block' }}>
                  <span style={{ position: 'absolute', left: 4, top: 6, width: 8, height: 8, borderRadius: 999,
                    background: it.derived ? 'transparent' : 'var(--text-primary)', border: '1.5px solid var(--text-primary)' }} />
                  {i < data.items.length - 1 && (
                    <span style={{ position: 'absolute', left: 7.25, top: 16, bottom: -14, width: 1.5, background: 'var(--border-default)' }} />
                  )}
                </span>
                <div style={{ minWidth: 0 }}>
                  <div className="row" style={{ gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                    <Badge tone={STEP_TONE[it.step]}>{STEP_LABEL[it.step]}</Badge>
                    <strong style={{ fontSize: 14, fontWeight: 600 }}>{it.label}</strong>
                    {it.amountInr != null && it.amountInr > 0 && <span className="tabular body-sm">{inr(it.amountInr)} incl. GST</span>}
                  </div>
                  <div className="muted body-sm" style={{ marginTop: 2 }}>
                    <span className="tabular">{fmtWhen(it.at)}</span>
                    {it.detail ? ` · ${it.detail}` : ''}
                    {it.derived && it.step !== 'next' ? ` · ${derivedNote(it.step)}` : ''}
                  </div>
                  {it.invoice && (
                    <button type="button" className="btn btn-ghost btn-sm mono" style={{ marginTop: 4, paddingLeft: 0 }}
                      onClick={() => void downloadPdf(it.invoice!.id, it.invoice!.invoiceNo)}>
                      GST invoice {it.invoice.invoiceNo} (PDF)
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ol>
        )}
    </section>
  );
}
