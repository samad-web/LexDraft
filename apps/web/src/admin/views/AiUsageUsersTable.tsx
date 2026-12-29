import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { AdminAiUsageUser } from '@lexdraft/types';
import { api } from '@/lib/api';
import { useUIStore } from '@/store/ui';
import { aiFeatureLabel, fmtAiInr, fmtAiUsd } from '../ai-money';
import './admin-ai.css';
import './admin-fix2-b.css';

const tokens = (n: number) => (n >= 1_000_000 ? `${(n / 1_000_000).toFixed(2)}M` : n >= 1_000 ? `${(n / 1_000).toFixed(1)}K` : String(n));

/**
 * AI use per user with DifAi's monthly credit cap (admin-per-user-usage.md).
 * `firmId` limits it to one firm (Firm detail) and lists every member.
 */
export function AiUsageUsersTable({ days, firmId, from, periodLabel, includeInternal = false }: {
  days: number;
  firmId?: string;
  /** ISO start instead of `days` (the AI usage page's "This month"). */
  from?: string;
  /** "Last 30 days", "This month (…)"; defaults to the day count. */
  periodLabel?: string;
  /** Platform-wide list: internal / test people too (left out by default). */
  includeInternal?: boolean;
}) {
  const { data, isLoading, isError } = useQuery({
    queryKey: ['admin', 'ai-usage-users', from ?? days, firmId ?? 'all', includeInternal],
    queryFn: () => api.get<{ items: AdminAiUsageUser[] }>('/admin/ai-usage/users', {
      ...(from ? { from } : { days }), ...(firmId ? { firmId } : {}), ...(includeInternal && !firmId ? { internal: 'show' } : {}),
    }),
  });
  const items = data?.items ?? [];
  // One firm's page: a narrower card, so calls and the top feature go on second lines (no clipped columns).
  const compact = !!firmId;
  return (
    <section className="card" style={{ padding: 0, overflow: 'hidden' }} aria-labelledby="ai-users-h">
      <div style={{ padding: 'var(--space-5) var(--space-6)', borderBottom: '1px solid var(--border-subtle)' }}>
        <h2 id="ai-users-h" className="heading-lg">AI use per user</h2>
        <div className="body-sm muted">{periodLabel ?? `Last ${days} days`} · cost is DifAi's estimate · a cap limits one user's credits per plan month</div>
      </div>
      {isLoading ? <div className="muted" style={{ padding: 24 }}>Loading…</div>
        : isError ? <div role="alert" style={{ padding: 24 }}>Could not load per-user usage.</div>
        : items.length === 0 ? <div className="muted" style={{ padding: 24, textAlign: 'center' }}>No AI use in this period.</div>
        : (
          <div style={{ overflowX: 'auto' }}>
            <table className={`tbl${compact ? ' ai-users-compact' : ''}`} style={{ minWidth: compact ? 0 : 720, width: '100%' }}>
              <thead>
                <tr>
                  <th scope="col">User</th>{!firmId && <th scope="col">Firm</th>}
                  {!compact && <th scope="col" style={{ textAlign: 'right' }}>Calls</th>}<th scope="col" style={{ textAlign: 'right' }}>Tokens</th>
                  <th scope="col" style={{ textAlign: 'right' }}>Est. cost</th><th scope="col" style={{ textAlign: 'right' }}>Credits</th>
                  {!compact && <th scope="col">Top feature</th>}<th scope="col" className="ai-cap-col">Monthly cap</th>
                </tr>
              </thead>
              <tbody>
                {items.map((u) => (
                  <tr key={u.userId}>
                    <td style={compact ? { maxWidth: 180 } : undefined}>
                      <div>{u.name}</div>
                      <div className="body-sm muted" style={compact ? { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } : undefined} title={u.email ?? undefined}>
                        {u.email ?? '—'}{u.role ? ` · ${u.role}` : ''}
                      </div>
                      {compact && u.topFeature && <div className="body-sm muted">Mostly {aiFeatureLabel(u.topFeature)}</div>}
                    </td>
                    {!firmId && <td>{u.firmName ?? '—'}</td>}
                    {!compact && <td className="tabular" style={{ textAlign: 'right' }}>{u.calls}</td>}
                    <td className="tabular" style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                      {tokens(u.tokensIn + u.tokensOut)}
                      {compact && <div className="body-sm muted">{u.calls} call{u.calls === 1 ? '' : 's'}</div>}
                    </td>
                    <td className="tabular" style={{ textAlign: 'right' }}>
                      <span className="ai-money">
                        {fmtAiInr(u.estCostInr)}
                        <span className="ai-usd">{fmtAiUsd(u.estCostUsd)}</span>
                      </span>
                    </td>
                    <td className="tabular" style={{ textAlign: 'right' }}>{u.creditsUsed}</td>
                    {!compact && <td>{aiFeatureLabel(u.topFeature)}</td>}
                    <td className="ai-cap-col"><CapEditor user={u} stacked={compact} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
    </section>
  );
}

/** `stacked` (one firm's page, fix round 4): the Set button goes under the input, so the
 *  table fits the firm page's narrower card at 1280 px without a sideways scroll. */
function CapEditor({ user, stacked = false }: { user: AdminAiUsageUser; stacked?: boolean }) {
  const qc = useQueryClient();
  const showToast = useUIStore((s) => s.showToast);
  const [val, setVal] = useState(user.creditCapMonth == null ? '' : String(user.creditCapMonth));
  const n = val.trim() === '' ? null : Number(val);
  const valid = n === null || (Number.isInteger(n * 2) && n >= 0 && n <= 100000);
  const changed = n !== user.creditCapMonth;
  const m = useMutation({
    mutationFn: () => api.patch<{ creditCapMonth: number | null }>(`/admin/users/${user.userId}/credit-cap`, { cap: n }),
    onSuccess: (r) => {
      void qc.invalidateQueries({ queryKey: ['admin', 'ai-usage-users'] });
      showToast({ type: 'sage', text: r.creditCapMonth == null ? `Cap removed for ${user.name}` : `${user.name}: ${r.creditCapMonth} credits a month` });
    },
  });
  return (
    <form className={stacked ? 'ai-cap-form ai-cap-form--stacked' : 'row'} style={stacked ? undefined : { gap: 6, alignItems: 'center', flexWrap: 'nowrap' }} onSubmit={(e) => { e.preventDefault(); if (valid && changed) m.mutate(); }}>
      <input className="input ai-cap-input" type="text" inputMode="decimal" value={val} title="Credits a month; empty = no cap"
        placeholder="No cap" aria-label={`Monthly credit cap for ${user.name}`} onChange={(e) => setVal(e.target.value)} />
      <button type="submit" className="btn btn-sm" disabled={!valid || !changed || m.isPending}>{m.isPending ? '…' : 'Set'}</button>
      {m.isError && <span role="alert" className="body-sm">{m.error.message}</span>}
    </form>
  );
}
