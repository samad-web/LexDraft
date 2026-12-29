import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ErrorState, Icon } from '@lexdraft/ui';
import { api } from '@/lib/api';
import { Pagination } from '@/components/Pagination';
import { PageHeader } from '@/components/PageHeader';
import { usePagination } from '@/hooks/usePagination';

type OldAct = 'IPC' | 'CrPC' | 'IEA';
type NewAct = 'BNS' | 'BNSS' | 'BSA';

interface SanhitaMapping {
  fromAct: OldAct;
  fromSection: string;
  fromTitle: string;
  toAct: NewAct;
  toSection: string;
  toTitle: string;
  substantiveChange: string;
  notes: string;
}

const ACT_OPTIONS: ReadonlyArray<{ id: 'all' | OldAct; label: string }> = [
  { id: 'all', label: 'All Acts' },
  { id: 'IPC', label: 'IPC → BNS' },
  { id: 'CrPC', label: 'CrPC → BNSS' },
  { id: 'IEA', label: 'IEA → BSA' },
];

function useSanhita() {
  return useQuery({
    queryKey: ['sanhita', 'mappings'],
    queryFn: () => api.get<{ items: SanhitaMapping[] }>('/sanhita'),
    select: (r) => r.items,
    staleTime: 60 * 60 * 1000,
  });
}

export function SanhitaView() {
  const { data: rows = [], isLoading, isError, refetch } = useSanhita();
  const [filter, setFilter] = useState<'all' | OldAct>('all');
  const [q, setQ] = useState('');

  const filtered = useMemo(() => {
    const term = q.trim().toLowerCase();
    return rows.filter((r) => {
      if (filter !== 'all' && r.fromAct !== filter) return false;
      if (!term) return true;
      return (
        r.fromSection.toLowerCase().includes(term)
        || r.toSection.toLowerCase().includes(term)
        || r.fromTitle.toLowerCase().includes(term)
        || r.toTitle.toLowerCase().includes(term)
      );
    });
  }, [rows, filter, q]);

  const pagination = usePagination(filtered);

  return (
    <div className="col stagger ai-sanhita" style={{ gap: 24 }}>
      <PageHeader
        title="Sanhita (IPC → BNS)"
        description="Map IPC, CrPC and Evidence Act sections to BNS, BNSS and BSA."
      />

      <div className="ai-note" role="note">
        <Icon name="flag" size={14} />
        <span>
          <strong>Check every mapping before you rely on it.</strong> These mappings are a research
          aid compiled from public commentary on the new Sanhitas, and entries marked
          <em> &ldquo;UNVERIFIED&rdquo;</em> have not yet had counsel review. Confirm any mapping
          against the bare Act before using it in a filing, advice or argument.
        </span>
      </div>

      <div className="row" style={{ gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
        <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
          {ACT_OPTIONS.map((o) => (
            <button
              key={o.id}
              type="button"
              className={`chip${filter === o.id ? ' active' : ''}`}
              onClick={() => setFilter(o.id)}
            >
              {o.label}
            </button>
          ))}
        </div>
        <span className="spacer" />
        <label className="ai-search ai-sanhita-search">
          <Icon name="search" size={15} />
          <input
            type="text"
            aria-label="Search mappings"
            placeholder="Search by section number or title…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </label>
      </div>

      <div className="card ai-sanhita-card" style={{ padding: 0, overflow: 'hidden' }}>
        {/* Horizontal scroller — long "Old title" / "New title" entries push
            the table wider than narrow viewports. Scrolling lives inside the
            card so the page itself never grows a horizontal scrollbar. */}
        <div style={{ overflowX: 'auto' }}>
        <table
          className="tbl"
          style={{ tableLayout: 'fixed', minWidth: 880, wordBreak: 'break-word' }}
        >
          <thead>
            <tr>
              <th style={{ width: 140 }}>From</th>
              <th>Old title</th>
              <th style={{ width: 140 }}>To</th>
              <th>New title</th>
              <th style={{ width: 220 }}>Mind the gap</th>
            </tr>
          </thead>
          <tbody>
            {isLoading && (
              <tr>
                <td colSpan={5} style={{ textAlign: 'center', padding: 'var(--space-8)' }}>
                  <span className="muted">Loading mappings<span className="blink" /></span>
                </td>
              </tr>
            )}
            {isError && !isLoading && (
              <tr>
                <td colSpan={5}>
                  <ErrorState
                    variant="inline"
                    title="Couldn't load mappings"
                    description="Check your connection and try again."
                    onRetry={() => { void refetch(); }}
                  />
                </td>
              </tr>
            )}
            {!isLoading && !isError && pagination.slice.map((r, i) => {
              const unverified = /unverified/i.test(r.substantiveChange);
              const renumbered = /renumbered only/i.test(r.substantiveChange);
              const omitted = !r.toSection;
              return (
                <tr key={`${r.fromAct}-${r.fromSection}-${i}`}>
                  <td className="ai-sec-cell">
                    <span className="ai-sec-act">{r.fromAct}</span>
                    <strong className="ai-sec-num">§{r.fromSection}</strong>
                  </td>
                  <td className="body-sm">{r.fromTitle}</td>
                  <td className="ai-sec-cell">
                    {omitted ? (
                      <span className="ai-pill ai-pill--dashed">Omitted</span>
                    ) : (
                      <>
                        <span className="ai-sec-act">{r.toAct}</span>
                        <strong className="ai-sec-num">§{r.toSection}</strong>
                      </>
                    )}
                  </td>
                  <td className="body-sm">{r.toTitle}</td>
                  <td className="body-xs">
                    {unverified && (
                      <span className="ai-pill ai-pill--outline" style={{ marginRight: 6 }}>Unverified</span>
                    )}
                    {renumbered ? (
                      <span className="muted">Renumbered only</span>
                    ) : (
                      <span>{r.substantiveChange}</span>
                    )}
                    {r.notes && (
                      <div className="muted" style={{ marginTop: 4 }}>{r.notes}</div>
                    )}
                  </td>
                </tr>
              );
            })}
            {!isLoading && !isError && filtered.length === 0 && (
              <tr>
                <td colSpan={5} style={{ textAlign: 'center', padding: 'var(--space-8)' }}>
                  <span className="body-sm muted">No mappings match this filter.</span>
                </td>
              </tr>
            )}
          </tbody>
        </table>
        </div>
        {!isLoading && !isError && filtered.length > 0 && (
          <div style={{ padding: '0 14px' }}>
            <Pagination
              page={pagination.page}
              totalPages={pagination.totalPages}
              total={pagination.total}
              pageSize={pagination.pageSize}
              onChange={pagination.setPage}
            />
          </div>
        )}
      </div>
    </div>
  );
}
