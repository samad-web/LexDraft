import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Select, Skeleton, SkeletonText } from '@lexdraft/ui';
import { CopyButton } from '@/components/CopyButton';
import { Pagination } from '@/components/Pagination';
import {
  useErrorLogList,
  useErrorLogDetail,
  useErrorLogStats,
  useResolveError,
  useUnresolveError,
  type ErrorKind,
  type ErrorLogListItem,
} from '../hooks/useErrorLog';
import { fmtAdminDateTime } from '../dates';
import './admin-logs.css';

/**
 * SuperAdmin viewer over the `error_log` table. Layout follows AuditLogView
 * - filter strip on top, table below, click-row → side drawer for the full
 * stack trace + a resolve workflow.
 *
 * The list lives at the "all-resolved-or-not" view by default with an
 * "Unresolved" pill pre-selected; that's the operator's primary working
 * surface (incident triage).
 */

type ResolvedTab = 'unresolved' | 'resolved' | 'all';

/** Server faults first (the default): 403 / 422 / 429 are mostly normal
 *  messages to users ("Agree to the Terms…"), not something broken. */
export const KIND_TABS: Array<[ErrorKind, string]> = [
  ['faults', 'Server faults'],
  ['user', 'User messages (4xx)'],
  ['all', 'All'],
];

const STATUS_OPTIONS = [
  { value: '',    label: 'All statuses' },
  { value: '500', label: '500 Internal Error' },
  { value: '502', label: '502 Bad Gateway' },
  { value: '503', label: '503 Service Unavailable' },
  { value: '504', label: '504 Gateway Timeout' },
  { value: '403', label: '403 Forbidden' },
  { value: '422', label: '422 Unprocessable' },
  { value: '429', label: '429 Rate Limited' },
];

// Window for the stats strip: "last 7 days" by default. When the list is
// filtered by `?hours=` (the Overview "New errors (24 hours)" card) the tiles
// follow the same window (review round 5c), so the numbers on the page agree.
export function statsRange(hours: number | null, now = Date.now()): { since: string; until: string } {
  const h = hours ?? 7 * 24;
  return { since: new Date(now - h * 3600_000).toISOString(), until: new Date(now).toISOString() };
}

/** The stats window in words: { long: "Last 24 hours", short: "24h" }, default { "Last 7 days", "7d" }. */
export function statsWindowText(hours: number | null): { long: string; short: string } {
  if (hours == null) return { long: 'Last 7 days', short: '7d' };
  if (hours % 24 === 0 && hours > 24) return { long: `Last ${hours / 24} days`, short: `${hours / 24}d` };
  return { long: `Last ${hours === 1 ? 'hour' : `${hours} hours`}`, short: `${hours}h` };
}

function statusToneClass(status: number, resolved: boolean): string {
  if (resolved) return '';
  if (status >= 500) return 'errlog-row-danger';
  if (status === 403 || status === 422 || status === 429) return 'errlog-row-warning';
  return '';
}

function shortId(id: string | null): string {
  return id ? id.slice(0, 8) : '-';
}

/** Filters from the address bar (review round 5): the Overview "New errors (24 hours)" card opens
 *  `?hours=24&resolved=false&kind=faults`, its 403 line `…&kind=user&status=403`, so the list total
 *  equals the card's count. Unknown values are ignored. */
export function errorLogParams(sp: URLSearchParams, now = Date.now()): { tab: ResolvedTab; kind: ErrorKind; status: string; hours: number | null; since: string | undefined } {
  const r = sp.get('resolved');
  const k = sp.get('kind');
  const st = sp.get('status');
  const h = Number(sp.get('hours'));
  const hours = Number.isInteger(h) && h > 0 && h <= 24 * 90 ? h : null;
  return {
    tab: r === 'true' ? 'resolved' : r === 'all' ? 'all' : 'unresolved',
    kind: KIND_TABS.some(([v]) => v === k) ? (k as ErrorKind) : 'faults',
    status: st && STATUS_OPTIONS.some((o) => o.value === st) ? st : '',
    hours,
    since: hours ? new Date(now - hours * 3600_000).toISOString() : undefined,
  };
}

export function ErrorLogView() {
  const [params, setParams] = useSearchParams();
  const fromUrl = useMemo(() => errorLogParams(params), [params]);
  const [tab, setTab] = useState<ResolvedTab>(fromUrl.tab);
  const [kind, setKind] = useState<ErrorKind>(fromUrl.kind);
  const [status, setStatus] = useState<string>(fromUrl.status);
  const since = fromUrl.since;
  const clearWindow = () => { const next = new URLSearchParams(params); next.delete('hours'); setParams(next, { replace: true }); };
  const [page, setPage] = useState(1);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const pageSize = 50;
  const offset = (page - 1) * pageSize;

  const listQuery = useErrorLogList({
    since,
    status: status ? Number(status) : undefined,
    resolved: tab === 'all' ? 'all' : tab === 'resolved' ? 'true' : 'false',
    kind,
    limit: pageSize,
    offset,
  });

  const range = useMemo(() => statsRange(fromUrl.hours), [fromUrl.hours]);
  const statsQuery = useErrorLogStats({ ...range, kind });
  const win = statsWindowText(fromUrl.hours);

  const items   = listQuery.data?.items ?? [];
  const total   = listQuery.data?.total ?? 0;
  const stats   = statsQuery.data;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  const topPath  = stats?.byPath[0];
  const topError = stats?.byErrorName[0];

  return (
    <div className="col stagger" style={{ gap: 24 }}>
      <header>
        <div className="eyebrow" style={{ marginBottom: 8 }}>Internal error tracking</div>
        <h1 className="display-md">Error log · {total.toLocaleString()}</h1>
        <div className="muted" style={{ fontSize: 13, marginTop: 4 }}>
          Server faults (5xx and background jobs) by default. Messages to users such as 403 “Agree to the Terms”
          or 422 are logged too: see them under User messages (4xx).
        </div>
      </header>

      {/* ---- stats strip -------------------------------------------------
          Last 7 days, or the list's `?hours=` window - see statsRange().
          Independent of the tab/status filters below; labelled explicitly. */}
      <div className="col" style={{ gap: 8 }}>
        <div className="eyebrow" style={{ fontSize: 11 }}>
          {win.long} · {KIND_TABS.find(([k]) => k === kind)![1].toLowerCase()} · {fromUrl.hours != null ? 'same window as the list, not affected by the other filters' : 'fixed window, not affected by the other filters'}
        </div>
        <div className="grid-auto-sm" style={{ gap: 12 }}>
          <StatCard label={`${kind === 'user' ? 'User messages' : kind === 'all' ? 'Logged' : 'Server faults'} (${win.short})`} value={stats?.totalCount.toLocaleString() ?? '-'} />
          <StatCard
            label={`Unresolved (${win.short})`}
            value={stats?.unresolvedCount.toLocaleString() ?? '-'}
            tone={stats && stats.unresolvedCount > 0 ? 'danger' : undefined}
          />
          <StatCard
            label={`Top path (${win.short})`}
            value={topPath ? topPath.path : '-'}
            sub={topPath ? `${topPath.count} hits` : undefined}
            mono
          />
          <StatCard
            label={`Top error class (${win.short})`}
            value={topError ? topError.name : '-'}
            sub={topError ? `${topError.count} hits` : undefined}
            mono
          />
        </div>
      </div>

      <div className="divider" />

      {/* ---- filters --------------------------------------------------- */}
      <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
        <div role="group" aria-label="Kind of error" style={{ display: 'inline-flex', gap: 4, flexWrap: 'wrap' }}>
          {KIND_TABS.map(([k, label]) => {
            const n = k === 'faults' ? stats?.faultCount : k === 'user' ? stats?.userMessageCount : undefined;
            return (
              <button
                key={k}
                type="button"
                aria-pressed={kind === k}
                className={`chip chip-sm${kind === k ? ' active' : ''}`}
                onClick={() => { setKind(k); setStatus(''); setPage(1); }}
                title={k === 'faults' ? 'Status 500 or more, and background job errors' : k === 'user' ? '403 / 404 / 422 / 429: normal answers to a user, not faults' : undefined}
              >
                {label}{n != null ? ` · ${n.toLocaleString('en-IN')}` : ''}
              </button>
            );
          })}
        </div>
        <div role="tablist" style={{ display: 'inline-flex', gap: 4 }}>
          {(['unresolved', 'resolved', 'all'] as ResolvedTab[]).map((t) => (
            <button
              key={t}
              type="button"
              role="tab"
              aria-selected={tab === t}
              className={`btn btn-sm${tab === t ? ' btn-primary' : ''}`}
              onClick={() => { setTab(t); setPage(1); }}
              style={{ textTransform: 'capitalize' }}
            >
              {t}
            </button>
          ))}
        </div>
        <div style={{ width: 220 }}>
          <Select
            value={status}
            onChange={(v) => { setStatus(v); setPage(1); }}
            options={STATUS_OPTIONS.filter((o) => !o.value || kind === 'all' || (kind === 'faults') === Number(o.value) >= 500)}
          />
        </div>
        {fromUrl.hours != null && (
          <button type="button" className="chip chip-sm active" onClick={clearWindow} title="Show every time instead">
            Last {fromUrl.hours === 24 ? '24 hours' : `${fromUrl.hours} hours`} ✕
          </button>
        )}
      </div>

      {/* ---- table ----------------------------------------------------- */}
      {listQuery.isLoading ? (
        <div className="card" style={{ padding: 0, overflow: 'hidden' }} aria-busy="true">
          <table className="tbl errlog-tbl">
            <thead>
              <tr>
                <th className="errlog-col-when">When</th>
                <th className="errlog-col-status">Status</th>
                <th>What went wrong</th>
                <th className="errlog-col-who">User and firm</th>
                <th className="errlog-col-req">Request</th>
              </tr>
            </thead>
            <tbody>
              {Array.from({ length: 8 }, (_, i) => (
                <tr key={`sk-${i}`}>
                  <td><Skeleton width={130} height={12} /></td>
                  <td><Skeleton width={40} height={20} radius="pill" /></td>
                  <td><Skeleton width={260} height={13} /></td>
                  <td><Skeleton width={160} height={12} /></td>
                  <td><Skeleton width={80} height={12} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : items.length === 0 ? (
        <div className="card" style={{ padding: 'var(--space-7)', textAlign: 'center' }}>
          <div className="muted">No errors match the current filters.</div>
        </div>
      ) : (
        <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
          <table className="tbl errlog-tbl">
            <thead>
              <tr>
                <th className="errlog-col-when">When</th>
                <th className="errlog-col-status">Status</th>
                <th>What went wrong</th>
                <th className="errlog-col-who">User and firm</th>
                <th className="errlog-col-req">Request</th>
              </tr>
            </thead>
            <tbody>
              {items.map((row) => (
                <ErrorRow
                  key={row.id}
                  row={row}
                  selected={selectedId === row.id}
                  onSelect={() => setSelectedId(row.id)}
                />
              ))}
            </tbody>
          </table>
        </div>
      )}

      {items.length > 0 && (
        <Pagination
          page={page}
          totalPages={totalPages}
          total={total}
          pageSize={pageSize}
          onChange={setPage}
        />
      )}

      {selectedId && (
        <ErrorDrawer id={selectedId} onClose={() => setSelectedId(null)} />
      )}

      {/* Inline styles - kept here to avoid a new CSS file. The tone
          classes stay black and white (admin-v3-shell.md): bold + ink edge, no red tint. */}
      <style>{`
        .errlog-row-danger  { font-weight: 600; box-shadow: inset 3px 0 0 var(--text-primary); }
        .errlog-row-warning { background: var(--warning-bg); }
        .errlog-row { cursor: pointer; }
        .errlog-row:hover { background: var(--bg-surface-2); }
      `}</style>
    </div>
  );
}

// ---------- row -------------------------------------------------------------

function ErrorRow({
  row,
  selected,
  onSelect,
}: {
  row: ErrorLogListItem;
  selected: boolean;
  onSelect: () => void;
}) {
  const toneClass = statusToneClass(row.status, !!row.resolvedAt);
  return (
    <tr
      className={`errlog-row ${toneClass}`}
      onClick={onSelect}
      aria-current={selected ? 'true' : undefined}
    >
      <td className="errlog-when">{fmtAdminDateTime(row.occurredAt)}</td>
      <td className="tabular" style={{ fontWeight: 600 }}>{row.status}</td>
      <td className="errlog-what">
        {/* Message truncated here; full text on hover and in the drawer (click the row). */}
        <div className="log-cell">
        <div className="errlog-msg" title={`${row.errorName}: ${row.errorMessage}`}>
          <strong>{row.errorName}</strong>
          {row.errorMessage ? <span className="errlog-msg-text">: {row.errorMessage}</span> : null}
        </div>
        <div className="errlog-route" title={`${row.method} ${row.path}`}>
          <span className="errlog-method">{row.method}</span> {row.path}
        </div>
        </div>
      </td>
      <td className="errlog-who">
        <div className="log-cell">
        <div className="errlog-firm" title={row.firmName ?? undefined}>{row.firmName ?? <span className="muted">No firm</span>}</div>
        <div className="errlog-user" title={row.userEmail ?? undefined}>{row.userName || row.userEmail || 'Signed out'}</div>
        </div>
      </td>
      <td onClick={(e) => e.stopPropagation()}>
        {row.requestId ? (
          <CopyButton value={row.requestId} label={shortId(row.requestId)} className="errlog-copy" />
        ) : <span className="muted">-</span>}
      </td>
    </tr>
  );
}

// ---------- drawer ----------------------------------------------------------

function ErrorDrawer({ id, onClose }: { id: string; onClose: () => void }) {
  const { data, isLoading } = useErrorLogDetail(id);
  const resolveMut = useResolveError();
  const unresolveMut = useUnresolveError();
  const [note, setNote] = useState('');

  const isResolved = !!data?.resolvedAt;

  return (
    <div
      role="dialog"
      aria-modal="true"
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        background: 'var(--scrim)',
        zIndex: 50,
      }}
    >
      <aside
        onClick={(e) => e.stopPropagation()}
        style={{
          position: 'absolute',
          top: 0,
          right: 0,
          bottom: 0,
          width: 'min(720px, 100vw)',
          background: 'var(--bg-base)',
          borderLeft: '1px solid var(--border-subtle)',
          overflow: 'auto',
          padding: 'var(--space-6)',
          display: 'flex',
          flexDirection: 'column',
          gap: 16,
        }}
      >
        <header style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 }}>
          <div>
            <div className="eyebrow">Error detail</div>
            <div className="mono" style={{ fontSize: 12, color: 'var(--text-tertiary)', marginTop: 4 }}>
              {id.slice(0, 8)}
            </div>
          </div>
          <button type="button" className="btn btn-sm" onClick={onClose}>Close</button>
        </header>

        {isLoading || !data ? (
          <div aria-busy="true" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div className="meta-grid">
              {Array.from({ length: 6 }, (_, i) => (
                <span key={i} style={{ display: 'contents' }}>
                  <Skeleton width={80} height={11} />
                  <Skeleton width="80%" height={13} />
                </span>
              ))}
            </div>
            <SkeletonText lines={4} />
          </div>
        ) : (
          <>
            <section>
              <div className="meta-grid" style={{ fontSize: 13 }}>
                <div className="muted">When</div>
                <div>{fmtAdminDateTime(data.occurredAt)}</div>
                <div className="muted">Status</div>
                <div className="mono tabular">{data.status}</div>
                <div className="muted">Route</div>
                <div className="mono">{data.method} {data.path}</div>
                <div className="muted">Error</div>
                <div style={{ overflowWrap: 'anywhere' }}><strong>{data.errorName}</strong>: {data.errorMessage}</div>
                <div className="muted">User</div>
                <div>{data.userEmail ?? '-'}{data.userName ? ` · ${data.userName}` : ''}</div>
                <div className="muted">Firm</div>
                <div>{data.firmName ?? '-'}</div>
                <div className="muted">Request id</div>
                <div>{data.requestId ? <CopyButton value={data.requestId} className="errlog-copy" /> : '-'}</div>
                <div className="muted">IP</div>
                <div className="mono">{data.ip ?? '-'}</div>
                <div className="muted">User agent</div>
                <div className="mono" style={{ fontSize: 11, wordBreak: 'break-all' }}>{data.userAgent ?? '-'}</div>
              </div>
            </section>

            <section>
              <div className="eyebrow" style={{ marginBottom: 6 }}>Stack trace</div>
              <pre
                style={{
                  background: 'var(--bg-surface-2)',
                  padding: 12,
                  borderRadius: 'var(--radius-sm, 4px)',
                  fontSize: 11,
                  whiteSpace: 'pre-wrap',
                  wordBreak: 'break-all',
                  maxHeight: 320,
                  overflow: 'auto',
                  margin: 0,
                }}
              >
                {data.errorStack ?? '(no stack)'}
              </pre>
            </section>

            <section>
              <div className="eyebrow" style={{ marginBottom: 6 }}>Context</div>
              <pre
                style={{
                  background: 'var(--bg-surface-2)',
                  padding: 12,
                  borderRadius: 'var(--radius-sm, 4px)',
                  fontSize: 11,
                  whiteSpace: 'pre-wrap',
                  wordBreak: 'break-all',
                  maxHeight: 240,
                  overflow: 'auto',
                  margin: 0,
                }}
              >
                {data.context ? JSON.stringify(data.context, null, 2) : '(none)'}
              </pre>
            </section>

            <section style={{ marginTop: 'auto' }}>
              <div className="eyebrow" style={{ marginBottom: 8 }}>Resolution</div>
              {isResolved ? (
                <div className="col" style={{ gap: 8 }}>
                  <div className="muted" style={{ fontSize: 13 }}>
                    Resolved at {fmtAdminDateTime(data.resolvedAt)}
                    {data.resolutionNote ? ` · ${data.resolutionNote}` : ''}
                  </div>
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={unresolveMut.isPending}
                    onClick={() => unresolveMut.mutate(id)}
                  >
                    {unresolveMut.isPending ? 'Reopening…' : 'Reopen'}
                  </button>
                </div>
              ) : (
                <div className="col" style={{ gap: 8 }}>
                  <textarea
                    className="input"
                    placeholder="Optional resolution note (e.g. 'Fixed in PR #214', 'Won't fix - third-party API flake')"
                    rows={3}
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                  />
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={resolveMut.isPending}
                    onClick={() => resolveMut.mutate({ id, note: note.trim() || undefined })}
                  >
                    {resolveMut.isPending ? 'Marking…' : 'Mark resolved'}
                  </button>
                </div>
              )}
            </section>
          </>
        )}
      </aside>
    </div>
  );
}

// ---------- stat card -------------------------------------------------------

function StatCard({
  label,
  value,
  sub,
  mono,
  tone,
}: {
  label: string;
  value: string;
  sub?: string;
  mono?: boolean;
  tone?: 'danger';
}) {
  return (
    <div
      className="card"
      style={{
        padding: 'var(--space-4)',
        border: tone === 'danger' ? '2px solid var(--text-primary)' : undefined,
      }}
    >
      <div className="eyebrow" style={{ fontSize: 11 }}>{label}</div>
      <div
        className={mono ? 'mono' : ''}
        style={{
          fontSize: mono ? 14 : 24,
          fontWeight: 600,
          marginTop: 4,
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          whiteSpace: 'nowrap',
        }}
      >
        {value}
      </div>
      {sub && (
        <div className="muted" style={{ fontSize: 11, marginTop: 2 }}>{sub}</div>
      )}
    </div>
  );
}
