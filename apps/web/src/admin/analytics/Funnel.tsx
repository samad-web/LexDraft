import type { AnalyticsFunnelStep } from '@lexdraft/types';
import { DeltaBadge } from './parts';
import { fmtNum, fmtPct, signupRateText, trackingStartedNote } from './format';

/**
 * Visit → paying. The API sends context numbers first (visitors, opened the
 * sign-up page: prospect browsers, different people) and then ONE group:
 * the people who signed up in the period, and how many of them booked a demo,
 * paid and made a first AI draft. Steps are shares of those sign-ups, so they
 * can never pass 100%. Older API builds (no `context`) fall back to treating
 * the first two rows as context.
 */
export function splitFunnel(steps: AnalyticsFunnelStep[]): { context: AnalyticsFunnelStep[]; cohort: AnalyticsFunnelStep[] } {
  const known = steps.some((s) => s.context !== undefined);
  const isContext = (s: AnalyticsFunnelStep) => (known ? !!s.context : s.key === 'visited' || s.key === 'signup_started');
  return { context: steps.filter(isContext), cohort: steps.filter((s) => !isContext(s)) };
}

export function Funnel({ steps, compare, rateKnown = true, trackedSignups, trackingSince }: {
  steps: AnalyticsFunnelStep[]; compare: boolean;
  /** False when the period starts before visit tracking ("—"). */
  rateKnown?: boolean;
  /** Sign-ups that came from a tracked visit (the rate's top); defaults to all sign-ups. */
  trackedSignups?: number;
  trackingSince?: string | null;
}) {
  if (!steps.length) return <div className="acc-empty">No visits in this period.</div>;
  const { context, cohort } = splitFunnel(steps);
  const visitors = context.find((s) => s.key === 'visited')?.count ?? 0;
  const base = cohort[0];
  const signups = base?.count ?? 0;
  return (
    <>
      {context.length > 0 && (
        <dl className="acc-funnel-context" aria-label="Visits (context)" style={{ display: 'flex', flexWrap: 'wrap', gap: '4px 20px', margin: '0 0 12px' }}>
          {context.map((s) => (
            <div key={s.key} style={{ display: 'flex', gap: 6, alignItems: 'baseline' }}>
              <dt className="acc-funnel-label">{s.label}</dt>
              <dd className="tabular" style={{ margin: 0, fontWeight: 600 }}>{fmtNum(s.count)}</dd>
              {compare && <DeltaBadge value={s.count} previous={s.previous} />}
            </div>
          ))}
          {base && visitors > 0 && (
            <div style={{ display: 'flex', gap: 6, alignItems: 'baseline' }}>
              <dt className="acc-funnel-label">Sign-ups per 100 visitors</dt>
              <dd className="tabular" style={{ margin: 0, fontWeight: 600 }}>{signupRateText(trackedSignups ?? signups, visitors, rateKnown)}</dd>
              {!rateKnown && trackingStartedNote(trackingSince) && <dd className="acc-card-note" style={{ margin: 0 }}>{trackingStartedNote(trackingSince)}</dd>}
            </div>
          )}
        </dl>
      )}
      {cohort.length === 0 || signups === 0 ? (
        <div className="acc-empty">Nobody signed up in this period.</div>
      ) : (
        <ol className="acc-funnel" aria-label="What the people who signed up in this period did">
          {cohort.map((s, i) => {
            const share = s.count / signups;
            const pct = Math.max(s.count > 0 ? 1.5 : 0, Math.min(1, share) * 100);
            return (
              <li key={s.key} className="acc-funnel-step">
                <div className="acc-funnel-top">
                  <span className="acc-funnel-label">{s.label}</span>
                  <span className="acc-funnel-count tabular">{fmtNum(s.count)}</span>
                </div>
                <div className="acc-funnel-track" aria-hidden><span style={{ width: `${pct}%` }} /></div>
                <div className="acc-funnel-meta">
                  {i > 0 && <span>{fmtPct(share)} of the sign-ups</span>}
                  {s.note && <span className="acc-card-note">{s.note}</span>}
                  {compare && <DeltaBadge value={s.count} previous={s.previous} />}
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </>
  );
}
