import type { AnalyticsFunnelStep } from '@lexdraft/types';
import { DeltaBadge } from './parts';
import { fmtNum, fmtPct } from './format';

/** Visits → sign-up → plan picked → payment page → paid → first AI draft → active week 2 (whatever steps
 *  the API sends, in its order), as bars sharing one baseline. */
export function Funnel({ steps, compare }: { steps: AnalyticsFunnelStep[]; compare: boolean }) {
  if (!steps.length) return <div className="acc-empty">No visits in this period.</div>;
  const first = steps[0]!.count;
  return (
    <ol className="acc-funnel" aria-label="How far people got">
      {steps.map((s, i) => {
        const prev = i > 0 ? steps[i - 1]!.count : null;
        const share = first > 0 ? s.count / first : 0;
        const pct = first > 0 ? Math.max(s.count > 0 ? 1.5 : 0, share * 100) : 0;
        return (
          <li key={s.key} className="acc-funnel-step">
            <div className="acc-funnel-top">
              <span className="acc-funnel-label">{s.label}</span>
              <span className="acc-funnel-count tabular">{fmtNum(s.count)}</span>
            </div>
            <div className="acc-funnel-track" aria-hidden><span style={{ width: `${pct}%` }} /></div>
            <div className="acc-funnel-meta">
              {i > 0 && (
                <span>{prev ? `${fmtPct(s.count / prev)} of the step before` : '—'} · {fmtPct(share)} of visitors</span>
              )}
              {compare && <DeltaBadge value={s.count} previous={s.previous} />}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
