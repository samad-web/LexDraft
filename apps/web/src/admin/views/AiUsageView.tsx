import { useState } from 'react';
import { AiUsageUsersTable } from './AiUsageUsersTable';
import { AiSpendCard, spendDiffNote, useAiSpend } from './AiSpendCard';
import type { AdminAiUsageResponse, AiUsageByFeature, AiUsageByFirm } from '@lexdraft/types';
import { monthStartUtcIso } from '../queries';
import { useAiUsageReport } from './ai-usage-queries';
import { TrendChart } from '../analytics/TrendChart';
import { aiFeatureLabel, fmtAiInr, fmtAiUsd, usdToInr } from '../ai-money';
import { fmtAdminDate } from '../dates';
import './admin-ai.css';

type Range = number | 'month';

const RANGES: { value: Range; label: string }[] = [
  { value: 'month', label: 'This month' },
  { value: 7, label: '7 days' },
  { value: 30, label: '30 days' },
  { value: 90, label: '90 days' },
];

export function formatTokens(n: number): string {
  if (n >= 1_000_000_000) return `${(n / 1_000_000_000).toFixed(2)}B`;
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(Math.round(n));
}

/** "This month (1 Dec 2026 to today)" / "Last 30 days". */
export function rangeLabel(range: Range, now = new Date()): string {
  return range === 'month' ? `This month (${fmtAdminDate(monthStartUtcIso(now))} to today)` : `Last ${range} days (India days, today included)`;
}

/**
 * The API's one USD→INR rate. `usdInr` comes with the report; a server that
 * predates it still priced the totals with that rate, so derive it from them.
 */
export function rateOf(data: Pick<AdminAiUsageResponse, 'totals'> & { usdInr?: number }): number {
  if (data.usdInr) return data.usdInr;
  return data.totals.estCostUsd > 0 ? data.totals.estCostInr / data.totals.estCostUsd : 0;
}

const inrOf = (row: { estCostUsd: number; estCostInr?: number }, rate: number) =>
  row.estCostInr ?? usdToInr(row.estCostUsd, rate);

/** "· Internal / test accounts left out: 1.2M tokens, about ₹340" (the toggle's note). */
export function internalNote(data: Pick<AdminAiUsageResponse, 'internalLeftOut' | 'includeInternal'>, includeInternal: boolean): string {
  if (includeInternal) return '· internal / test accounts are in every number on this page';
  const out = data.internalLeftOut;
  if (!out || out.totalTokens === 0) return '· no internal / test use in this period';
  return `· Internal / test accounts left out: ${formatTokens(out.totalTokens)} tokens, about ${fmtAiInr(out.estCostInr)}`;
}

export function AiUsageView() {
  const [range, setRange] = useState<Range>('month');
  const [includeInternal, setIncludeInternal] = useState(false);
  const { data, isLoading } = useAiUsageReport(range, includeInternal);
  const spend = useAiSpend();
  const period = rangeLabel(range);
  // Only when the two ₹ totals really differ (review round 5).
  const diffNote = data ? spendDiffNote(data.totals.estCostInr, spend.data) : null;

  return (
    <div className="col stagger" style={{ gap: 28 }}>
      <div className="row ai-head">
        <div>
          <div className="eyebrow" style={{ marginBottom: 8 }}>Platform AI</div>
          <h1 className="display-md">AI token usage</h1>
        </div>
        <span className="spacer" />
        <div className="row ai-ranges" role="group" aria-label="Period">
          {RANGES.map((r) => (
            <button
              key={String(r.value)}
              type="button"
              aria-pressed={range === r.value}
              className={`btn btn-sm${range === r.value ? '' : ' btn-ghost'}`}
              onClick={() => setRange(r.value)}
            >
              {r.label}
            </button>
          ))}
        </div>
      </div>

      {/* Summary first (owner review): the selected period's cost and tokens. */}
      {isLoading || !data ? (
        <div className="muted">Loading AI usage…</div>
      ) : (
        <>
          <section aria-labelledby="ai-summary-h" className="col" style={{ gap: 12 }}>
            <h2 id="ai-summary-h" className="eyebrow" style={{ margin: 0 }}>{period}</h2>
            <div className="grid-auto-sm" style={{ gap: 20 }}>
              <StatCard
                label="Cost"
                value={fmtAiInr(data.totals.estCostInr)}
                sub={`≈ ${fmtAiUsd(data.totals.estCostUsd)} · DifAi estimate at list price`}
              />
              <StatCard
                label="Total tokens"
                value={formatTokens(data.totals.totalTokens)}
                sub={`${formatTokens(data.totals.tokensIn)} in · ${formatTokens(data.totals.tokensOut)} out`}
              />
              <StatCard label="Input tokens" value={formatTokens(data.totals.tokensIn)} sub="Prompt + context" />
              <StatCard label="Output tokens" value={formatTokens(data.totals.tokensOut)} sub="Generated" />
            </div>
            <label className="row body-sm" style={{ gap: 8, alignItems: 'center', flexWrap: 'wrap', cursor: 'pointer' }}>
              <input type="checkbox" role="switch" aria-checked={includeInternal} checked={includeInternal} onChange={(e) => setIncludeInternal(e.target.checked)} />
              <span>Include internal / test accounts</span>
              <span className="muted">{internalNote(data, includeInternal)}</span>
            </label>
            {diffNote && (
              <p className="body-sm muted" style={{ margin: 0 }}>
                {diffNote}
                {(range !== 'month' || !includeInternal) && <> Pick <strong>This month</strong> with <strong>Include internal / test accounts</strong> on to compare like with like.</>}
              </p>
            )}
          </section>

          <section className="card ai-chart-card" aria-labelledby="ai-trend-h">
            <div className="ai-card-head">
              <h2 id="ai-trend-h" className="heading-lg">Daily tokens</h2>
              <span className="body-sm muted">{period} · India days (IST)</span>
            </div>
            {data.trend.length === 0 ? (
              <div className="muted" style={{ padding: 'var(--space-7)', textAlign: 'center' }}>
                No AI usage recorded in this window yet.
              </div>
            ) : (
              <TrendChart
                label="Tokens per day"
                points={data.trend.map((p) => ({ date: p.day, value: p.tokensIn + p.tokensOut }))}
                format={formatTokens}
                height={200}
              />
            )}
          </section>

          <div className="grid-auto" style={{ gap: 20, alignItems: 'start' }}>
            <FeatureTable rows={data.byFeature} rate={rateOf(data)} />
            <FirmTable rows={data.byFirm} rate={rateOf(data)} />
          </div>
        </>
      )}

      <AiSpendCard />

      <AiUsageUsersTable
        days={range === 'month' ? 30 : range}
        from={range === 'month' ? monthStartUtcIso() : undefined}
        periodLabel={period}
        includeInternal={includeInternal}
      />

      <div className="body-sm muted">
        Cost is computed from the exact tokens each call used — including prompt-cache
        reads (~0.1×) and writes (~1.25×) — priced at published per-model list rates in
        dollars and shown in rupees at one fixed USD→INR rate
        {data && rateOf(data) ? ` (₹${Math.round(rateOf(data) * 100) / 100} a dollar)` : ''}. This matches
        your provider bill except for any private enterprise discount, which no API exposes.
      </div>
    </div>
  );
}

function StatCard({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <div className="card" style={{ padding: 'var(--space-6)' }}>
      <div className="eyebrow" style={{ marginBottom: 10 }}>{label}</div>
      <div className="display-md tabular" style={{ marginBottom: 6 }}>{value}</div>
      <div className="body-sm muted">{sub}</div>
    </div>
  );
}

/** ₹ with the $ figure small underneath. */
function Money({ inr, usd }: { inr: number; usd: number }) {
  return (
    <span className="ai-money">
      <span className="tabular">{fmtAiInr(inr)}</span>
      <span className="ai-usd">{fmtAiUsd(usd)}</span>
    </span>
  );
}

function FeatureTable({ rows, rate }: { rows: AiUsageByFeature[]; rate: number }) {
  return (
    <section className="card" style={{ padding: 0, overflow: 'hidden' }}>
      <div className="ai-card-head">
        <h2 className="heading-lg">By feature</h2>
      </div>
      {rows.length === 0 ? (
        <div className="muted" style={{ padding: 'var(--space-7)', textAlign: 'center' }}>No usage.</div>
      ) : (
        <table className="tbl">
          <thead>
            <tr>
              <th>Feature</th>
              <th style={{ textAlign: 'right' }}>Tokens</th>
              <th style={{ textAlign: 'right' }}>Cost</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.feature}>
                <td>{aiFeatureLabel(r.feature)}</td>
                <td className="tabular" style={{ textAlign: 'right' }}>{formatTokens(r.totalTokens)}</td>
                <td style={{ textAlign: 'right' }}><Money inr={inrOf(r, rate)} usd={r.estCostUsd} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

function FirmTable({ rows, rate }: { rows: AiUsageByFirm[]; rate: number }) {
  const top = rows.slice(0, 15);
  return (
    <section className="card" style={{ padding: 0, overflow: 'hidden' }}>
      <div className="ai-card-head">
        <h2 className="heading-lg">Top firms</h2>
        {rows.length > 15 && <span className="body-sm muted">Top 15 of {rows.length} firms by usage</span>}
      </div>
      {top.length === 0 ? (
        <div className="muted" style={{ padding: 'var(--space-7)', textAlign: 'center' }}>No usage.</div>
      ) : (
        <table className="tbl">
          <thead>
            <tr>
              <th>Firm</th>
              <th style={{ textAlign: 'right' }}>Tokens</th>
              <th style={{ textAlign: 'right' }}>Cost</th>
            </tr>
          </thead>
          <tbody>
            {top.map((r) => (
              <tr key={r.firmId ?? 'none'}>
                <td>{r.firmName}</td>
                <td className="tabular" style={{ textAlign: 'right' }}>{formatTokens(r.totalTokens)}</td>
                <td style={{ textAlign: 'right' }}><Money inr={inrOf(r, rate)} usd={r.estCostUsd} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
