import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { AdminAiSpend } from '@lexdraft/types';
import { api } from '@/lib/api';
import { useUIStore } from '@/store/ui';
import { fmtAiInr, fmtAiUsd, usdToInr } from '../ai-money';
import { fmtAdminDate, fmtAdminDateTime } from '../dates';
import './admin-ai.css';

const KEY = ['admin', 'ai-spend'] as const;

/** The API's one USD→INR rate; a server without `usdInr` priced its estimate with it, so derive it. */
export function spendRate(d: Pick<AdminAiSpend, 'estimate'> & { usdInr?: number }): number {
  if (d.usdInr) return d.usdInr;
  return d.estimate.usd > 0 ? d.estimate.inr / d.estimate.usd : 0;
}

/** The AI spend card's data (shared cache with the card). */
export const useAiSpend = () => useQuery({ queryKey: KEY, queryFn: () => api.get<AdminAiSpend>('/admin/ai-spend') });

/** The ₹ the card shows: Anthropic's bill when read, else DifAi's estimate (every account). */
export function cardSpendInr(d: AdminAiSpend): number {
  return d.provider ? usdToInr(d.provider.usd, spendRate(d)) : d.estimate.inr;
}

/** Review round 5: the AI usage page's "totals differ" note only when the two ₹ totals really differ
 *  (by ₹1 or more). Null when they agree. */
export function spendDiffNote(pageInr: number, d: AdminAiSpend | undefined): string | null {
  if (!d) return null;
  const card = cardSpendInr(d);
  if (Math.abs(card - pageInr) < 1) return null;
  return d.provider
    ? '“AI spend this month” below is Anthropic’s bill for the calendar month and every account, so it differs from this DifAi estimate.'
    : '“AI spend this month” below counts the calendar month and every account (it is the bill), so its total differs from this one.';
}

/**
 * AI spend guard (admin-ai-spend-guard.md): month-to-date spend vs budget,
 * alerts, and the platform AI pause. Top-ups stay in the Anthropic Console.
 * `compact` = overview tile without the settings form.
 */
export function AiSpendCard({ compact = false }: { compact?: boolean }) {
  const qc = useQueryClient();
  const showToast = useUIStore((s) => s.showToast);
  const { data, isLoading, isError } = useAiSpend();
  const [budget, setBudget] = useState<string | null>(null);
  const [alerts, setAlerts] = useState<string | null>(null);
  const [autopause, setAutopause] = useState<boolean | null>(null);

  const save = useMutation({
    mutationFn: (body: { budgetUsd: number | null; alertPcts: number[]; autopause: boolean }) => api.patch<AdminAiSpend>('/admin/ai-spend', body),
    onSuccess: (d) => { qc.setQueryData(KEY, d); setBudget(null); setAlerts(null); setAutopause(null); showToast({ type: 'sage', text: 'AI budget saved' }); },
  });
  const pause = useMutation({
    mutationFn: (body: { paused: boolean; reason: string }) => api.post<AdminAiSpend>('/admin/ai-spend/pause', body),
    onSuccess: (d) => { qc.setQueryData(KEY, d); showToast({ type: 'sage', text: d.paused ? 'AI paused for everyone' : 'AI is on again' }); },
  });

  if (isLoading) return <section className="card" style={{ padding: 24 }} aria-busy="true"><div className="body-sm muted">Loading AI spend…</div></section>;
  if (isError || !data) return <section className="card" style={{ padding: 24 }}><div role="alert" className="body-sm">Could not load AI spend.</div></section>;

  const spent = data.provider ? data.provider.usd : data.estimate.usd;
  const rate = spendRate(data);
  const spentInr = data.provider ? usdToInr(data.provider.usd, rate) : data.estimate.inr;
  const pct = data.usedPct;
  const budgetVal = budget ?? (data.budgetUsd == null ? '' : String(data.budgetUsd));
  const alertsVal = alerts ?? data.alertPcts.join(', ');
  const autoVal = autopause ?? data.autopause;
  const budgetN = budgetVal.trim() === '' ? null : Number(budgetVal);
  const alertList = alertsVal.split(',').map((s) => Number(s.trim())).filter((n) => Number.isInteger(n));
  const valid = (budgetN === null || (Number.isFinite(budgetN) && budgetN > 0)) && alertList.length > 0
    && alertList.length <= 5 && alertList.every((n) => n >= 1 && n <= 200);

  const togglePause = () => {
    const next = !data.paused;
    const reason = window.prompt(next
      ? 'Pause AI for every firm? Advocates will see "AI paused" until you turn it back on. Reason (kept in the audit log):'
      : 'Turn AI back on for everyone? Reason (kept in the audit log):');
    if (reason && reason.trim().length >= 3) pause.mutate({ paused: next, reason: reason.trim() });
  };

  return (
    <section className="card" style={{ padding: 24 }} aria-labelledby="ai-spend-h">
      <div className="row" style={{ alignItems: 'baseline', flexWrap: 'wrap', gap: 8 }}>
        <h2 id="ai-spend-h" className="heading-lg">AI spend this month</h2>
        <span className="spacer" />
        {data.paused && <span className="badge" role="status">AI PAUSED</span>}
      </div>
      <div className="body-sm muted" style={{ marginTop: 2 }}>
        {/* Review round 5: this is the provider bill, every account (internal / test included). Anthropic bills by
            the UTC calendar month, so the month starts at 5:30 am India time on the 1st. */}
        Anthropic’s bill for every account (internal / test included) · calendar month so far ({fmtAdminDate(data.monthStart)}, 5:30 am India time, to today)
      </div>

      <div className="row" style={{ gap: 28, margin: '12px 0 8px', flexWrap: 'wrap' }}>
        <div>
          <div className="eyebrow">{data.provider ? 'Anthropic bill' : 'DifAi estimate'}</div>
          <div className="tabular ai-big">{fmtAiInr(spentInr)}</div>
          <div className="body-sm muted">
            {data.provider
              ? `≈ ${fmtAiUsd(spent)} · as of ${fmtAdminDateTime(data.provider.asOf, '—')} · DifAi estimate ${fmtAiInr(data.estimate.inr)}`
              : `≈ ${fmtAiUsd(spent)}${data.providerError ? ` · ${data.providerError}` : ''}`}
          </div>
        </div>
        <div>
          <div className="eyebrow">Budget</div>
          <div className="tabular ai-big">{data.budgetUsd == null ? '—' : fmtAiInr(usdToInr(data.budgetUsd, rate))}</div>
          <div className="body-sm muted">
            {pct == null ? 'No budget set' : `≈ ${fmtAiUsd(data.budgetUsd ?? 0)} · ${pct}% used`}
          </div>
        </div>
      </div>

      {pct != null && (
        <div role="progressbar" aria-label="AI budget used" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(100, pct)}
          style={{ height: 8, border: '1px solid var(--line, currentColor)', borderRadius: 4, overflow: 'hidden', marginBottom: 16 }}>
          <div style={{ width: `${Math.min(100, pct)}%`, height: '100%', background: 'var(--ink, currentColor)' }} />
        </div>
      )}

      <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
        <button type="button" className={data.paused ? 'btn btn-primary' : 'btn'} onClick={togglePause} disabled={pause.isPending}>
          {pause.isPending ? 'Saving…' : data.paused ? 'Turn AI back on' : 'Pause AI for everyone'}
        </button>
        <a className="btn" href="https://platform.claude.com/settings/billing" target="_blank" rel="noreferrer noopener">Top up in Anthropic Console ↗</a>
      </div>
      {pause.isError && <div role="alert" className="body-sm" style={{ marginTop: 8 }}>{pause.error.message}</div>}

      {!compact && (
        <details className="ai-budget">
        <summary>Budget and alerts</summary>
        <form className="col" style={{ gap: 8, marginTop: 12 }}
          onSubmit={(e) => { e.preventDefault(); if (valid) save.mutate({ budgetUsd: budgetN, alertPcts: alertList, autopause: autoVal }); }}>
          <label className="body-sm">Monthly AI budget in US dollars, as Anthropic bills (empty = none)
            <input className="input" type="number" min={1} step="any" value={budgetVal} onChange={(e) => setBudget(e.target.value)} />
            {budgetN != null && Number.isFinite(budgetN) && budgetN > 0 && (
              <span className="muted"> ≈ {fmtAiInr(usdToInr(budgetN, rate))} a month</span>
            )}
          </label>
          <label className="body-sm">Alert at (% of budget, comma separated)
            <input className="input" value={alertsVal} onChange={(e) => setAlerts(e.target.value)} placeholder="80, 100" />
          </label>
          <label className="body-sm row" style={{ gap: 8, alignItems: 'center' }}>
            <input type="checkbox" checked={autoVal} onChange={(e) => setAutopause(e.target.checked)} />
            Pause AI automatically at 100% of the budget
          </label>
          {save.isError && <div role="alert" className="body-sm">{save.error.message}</div>}
          <button type="submit" className="btn btn-primary" style={{ alignSelf: 'flex-start' }} disabled={!valid || save.isPending}>{save.isPending ? 'Saving…' : 'Save budget'}</button>
        </form>
        </details>
      )}
    </section>
  );
}

/** Pause AI for one firm (Firm detail). */
export function FirmAiPauseToggle({ firmId, paused }: { firmId: string; paused: boolean }) {
  const qc = useQueryClient();
  const showToast = useUIStore((s) => s.showToast);
  const m = useMutation({
    mutationFn: (next: boolean) => api.patch<{ aiPaused: boolean }>(`/admin/firms/${firmId}/ai-pause`, { paused: next }),
    onSuccess: (r) => {
      void qc.invalidateQueries({ queryKey: ['admin'] });
      showToast({ type: 'sage', text: r.aiPaused ? 'AI paused for this firm' : 'AI is on for this firm' });
    },
  });
  return (
    <section className="card" style={{ padding: 24 }}>
      <h2 className="heading-lg" style={{ marginBottom: 8 }}>AI for this firm</h2>
      <p className="body-sm muted" style={{ marginBottom: 12 }}>{paused ? 'Paused: members see "AI paused" and no credits are taken.' : 'On.'}</p>
      <button type="button" className="btn" disabled={m.isPending}
        onClick={() => { if (window.confirm(paused ? 'Turn AI back on for this firm?' : 'Pause AI for this firm?')) m.mutate(!paused); }}>
        {m.isPending ? 'Saving…' : paused ? 'Turn AI back on' : 'Pause AI for this firm'}
      </button>
      {m.isError && <div role="alert" className="body-sm" style={{ marginTop: 8 }}>{m.error.message}</div>}
    </section>
  );
}
