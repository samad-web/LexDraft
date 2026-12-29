import { useState } from 'react';
import type { AnalyticsDailyPoint } from '@lexdraft/types';
import { TrendChart } from './TrendChart';
import { fmtInr, fmtNum } from './format';

type MetricKey = 'visitors' | 'signups' | 'leads' | 'paid' | 'activeUsers' | 'pageViews';

const METRICS: Record<MetricKey, { label: string; tab: string }> = {
  visitors: { label: 'Visitors per day', tab: 'Visitors' },
  signups: { label: 'Sign-ups per day', tab: 'Sign-ups' },
  leads: { label: 'New leads per day', tab: 'Leads' },
  paid: { label: 'First payments per day', tab: 'Paid' },
  activeUsers: { label: 'Signed-in users per day', tab: 'Active users' },
  pageViews: { label: 'Page views per day', tab: 'Page views' },
};

/** Daily trend with a tab per measure (one measure at a time: one axis, never two). */
export function TrendCard({ series, metrics = ['visitors', 'signups', 'paid', 'activeUsers'], title = 'Day by day' }: {
  series: AnalyticsDailyPoint[];
  metrics?: MetricKey[];
  title?: string;
}) {
  const [metric, setMetric] = useState<MetricKey>(metrics[0]!);
  const total = series.reduce((s, p) => s + p[metric], 0);
  return (
    <div className="card acc-trend">
      <div className="acc-tablecard-head">
        <div>
          <h3 className="acc-card-title">{title}</h3>
          <div className="acc-card-note">{METRICS[metric].label} · {fmtNum(total)} in total</div>
        </div>
        <div className="pill-nav acc-tabs" role="tablist" aria-label="Measure">
          {metrics.map((k) => (
            <button key={k} type="button" role="tab" aria-selected={metric === k} className={metric === k ? 'active' : ''} onClick={() => setMetric(k)}>
              {METRICS[k].tab}
            </button>
          ))}
        </div>
      </div>
      <TrendChart
        points={series.map((p) => ({ date: p.date, value: p[metric] }))}
        label={METRICS[metric].label}
        format={fmtNum}
      />
    </div>
  );
}

