import { useState } from 'react';
import { Select, Skeleton } from '@lexdraft/ui';
import type { AuditAction, AuditLogEntry, AuditTargetType } from '@lexdraft/types';
import { useAuditLog } from '../queries';
import { Pagination } from '@/components/Pagination';
import { usePagination } from '@/hooks/usePagination';
import { fmtAdminDateTime } from '../dates';
import { auditActionLabel, auditPayloadLines, auditPayloadSummary, auditTargetLabel } from './audit-format';
import './admin-logs.css';

// Narrow the dropdown to a runtime-checkable subset of AuditTargetType. The
// full union is open enough that a hand-typed action string from the search
// box can't be statically narrowed — see the cast guard below.
const TARGET_TYPES = ['', 'firm', 'user', 'template', 'platform'] as const;
type TargetFilter = typeof TARGET_TYPES[number];

/** Name of the firm / user / template; the API adds it (null = the row is gone). */
function targetText(e: AuditLogEntry): string {
  if (e.targetName) return e.targetName;
  if (e.targetType === 'platform') return 'Whole platform';
  if (!e.targetId) return '-';
  // Older API without names: keep the short id so rows stay tellable apart.
  if (e.targetName === undefined) return `${auditTargetLabel(e.targetType)} · ${e.targetId.slice(0, 8)}`;
  return `${auditTargetLabel(e.targetType)} (no longer exists)`;
}

export function AuditLogView() {
  const [targetType, setTargetType] = useState<TargetFilter>('');
  const [actionFilter, setActionFilter] = useState('');
  // The action filter is a free-text input; it's validated server-side
  // against the AuditAction union. Cast at the boundary with the narrowest
  // type we can express — undefined when empty, otherwise the string as
  // the API contract expects (AuditAction). A bad value 404s gracefully.
  const action = actionFilter.trim() ? (actionFilter.trim() as AuditAction) : undefined;
  const { data: entries = [], isLoading } = useAuditLog({
    targetType: (targetType || undefined) as AuditTargetType | undefined,
    action,
    limit: 200,
  });
  const pager = usePagination(entries);

  return (
    <div className="col stagger" style={{ gap: 24 }}>
      <header>
        <div className="eyebrow" style={{ marginBottom: 8 }}>Audit log</div>
        <h1 className="display-md">Platform activity · {entries.length}</h1>
      </header>

      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
        <div style={{ width: 200 }}>
          <Select
            value={targetType}
            onChange={(v) => setTargetType(v as TargetFilter)}
            options={[
              { value: '', label: 'All targets' },
              { value: 'firm', label: 'Firm' },
              { value: 'user', label: 'User' },
              { value: 'template', label: 'Template' },
              { value: 'platform', label: 'Platform' },
            ]}
          />
        </div>
        <input
          className="input"
          style={{ flex: 1, minWidth: 220 }}
          placeholder="Filter by action key (e.g. firm.suspend)…"
          value={actionFilter}
          onChange={(e) => setActionFilter(e.target.value)}
        />
      </div>

      {isLoading ? (
        <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
          <table className="tbl" aria-busy="true">
            <thead>
              <tr>
                <th style={{ width: 190 }}>When</th>
                <th>What happened</th>
                <th>Firm / user</th>
                <th>Done by</th>
                <th>Details</th>
              </tr>
            </thead>
            <tbody>
              {Array.from({ length: 8 }, (_, i) => (
                <tr key={`sk-${i}`}>
                  <td><Skeleton width={150} height={12} /></td>
                  <td><Skeleton width={110} height={13} /></td>
                  <td><Skeleton width={130} height={13} /></td>
                  <td><Skeleton width={120} height={13} /></td>
                  <td><Skeleton width={200} height={12} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
          <table className="tbl">
            <thead>
              <tr>
                <th style={{ width: 190 }}>When</th>
                <th>What happened</th>
                <th>Firm / user</th>
                <th>Done by</th>
                <th>Details</th>
              </tr>
            </thead>
            <tbody>
              {pager.slice.map((e) => {
                const lines = auditPayloadLines(e.payload);
                return (
                  <tr key={e.id}>
                    <td style={{ fontSize: 12.5, whiteSpace: 'nowrap' }}>{fmtAdminDateTime(e.createdAt)}</td>
                    <td>
                      <span className="audit-action" title={e.action}>{auditActionLabel(e.action)}</span>
                    </td>
                    <td>
                      <div className="log-cell">
                      <div className="audit-name">
                        {targetText(e)}
                      </div>
                      <div className="audit-sub">
                        {[e.targetName && e.targetType !== 'platform' ? auditTargetLabel(e.targetType) : null, e.targetFirmName].filter(Boolean).join(' · ')}
                      </div>
                      </div>
                    </td>
                    <td>
                      <div className="log-cell">
                      <div className="audit-name">{e.actorName || e.actorEmail || 'DifAi (automatic)'}</div>
                      {e.actorName && e.actorEmail && <div className="audit-sub">{e.actorEmail}</div>}
                      </div>
                    </td>
                    <td className="audit-details-cell">
                      {lines.length === 0 ? <span className="muted">-</span> : (
                        <details className="audit-details">
                          <summary>
                            <span className="audit-details-preview">{auditPayloadSummary(e.payload)}</span>
                          </summary>
                          <dl className="audit-kv">
                            {lines.map((l, i) => (
                              <div key={`${l.key}-${i}`} className="audit-kv-row">
                                <dt>{l.key}</dt>
                                <dd>{l.value}</dd>
                              </div>
                            ))}
                          </dl>
                        </details>
                      )}
                    </td>
                  </tr>
                );
              })}
              {entries.length === 0 && (
                <tr><td colSpan={5} className="muted" style={{ textAlign: 'center', padding: 32 }}>No audit entries match.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      )}
      {!isLoading && entries.length > 0 && (
        <Pagination
          page={pager.page}
          totalPages={pager.totalPages}
          total={pager.total}
          pageSize={pager.pageSize}
          onChange={pager.setPage}
        />
      )}
    </div>
  );
}
