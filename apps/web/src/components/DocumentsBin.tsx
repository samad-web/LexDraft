import type { DocumentRecord } from '@lexdraft/types';
import { EmptyState, ErrorState, Icon } from '@lexdraft/ui';
import { useBinnedDocuments, usePurgeDocument, useRestoreDocument } from '@/hooks/useDocuments';
import { MatterLink } from '@/components/MatterLink';
import { Gate } from '@/components/Gate';
import { useConfirm } from '@/components/ConfirmDialog';
import { timeAgo } from '@/lib/time-ago';
import { useUIStore } from '@/store/ui';

const DAY_MS = 24 * 60 * 60 * 1000;

/** "12 days left" before the daily sweep deletes it forever. */
export function binDaysLeft(deletedAt: string | undefined, days: number, now: Date = new Date()): number {
  if (!deletedAt) return days;
  const t = new Date(deletedAt).getTime();
  if (Number.isNaN(t)) return days;
  return Math.max(0, Math.ceil((t + days * DAY_MS - now.getTime()) / DAY_MS));
}

function errorText(err: unknown, fallback: string): string {
  return (err as { response?: { data?: { error?: string } } })?.response?.data?.error
    ?? (err as Error)?.message
    ?? fallback;
}

/**
 * The Documents Bin (migration 0139): deleted documents wait here for 30 days.
 * Restore puts one back where it was; Delete forever removes it and its file.
 */
export function DocumentsBin() {
  const bin = useBinnedDocuments();
  const restore = useRestoreDocument();
  const purge = usePurgeDocument();
  const confirm = useConfirm();
  const showToast = useUIStore((s) => s.showToast);
  const days = bin.data?.days ?? 30;
  const items = bin.data?.items ?? [];

  const onRestore = (d: DocumentRecord) => {
    if (!d.id) return;
    restore.mutate(d.id, {
      onSuccess: () => showToast({ type: 'sage', text: `Restored "${d.name}"` }),
      onError: (e) => showToast({ type: 'vermillion', text: errorText(e, 'Could not restore') }),
    });
  };

  const onPurge = async (d: DocumentRecord) => {
    if (!d.id) return;
    const ok = await confirm({
      title: 'Delete forever?',
      message: `"${d.name}" and its file will be deleted for good. This can't be undone.`,
      confirmLabel: 'Delete forever',
      danger: true,
    });
    if (!ok) return;
    purge.mutate(d.id, {
      onSuccess: () => showToast({ type: 'sage', text: `Deleted "${d.name}" forever` }),
      onError: (e) => showToast({ type: 'vermillion', text: errorText(e, 'Could not delete') }),
    });
  };

  return (
    <div className="card fm-docs-card" aria-label="Bin">
      <p className="body-sm muted" style={{ padding: 'var(--space-4) var(--space-4) 0' }}>
        Deleted documents stay here for {days} days, then they and their files are deleted for good.
      </p>
      {bin.isLoading && (
        <p className="fm-loading">
          Loading the Bin<span className="blink" />
        </p>
      )}
      {bin.isError && (
        <div style={{ padding: 'var(--space-6)' }}>
          <ErrorState variant="inline" title="Couldn't load the Bin" description="Check your connection and try again." />
        </div>
      )}
      {bin.data && (
        <div className="fm-scroll">
          <table className="tbl tbl-fit docs-tbl fm-tbl">
            <colgroup>
              <col style={{ width: 'auto' }} />
              <col style={{ width: 160 }} />
              <col style={{ width: 128 }} />
              <col style={{ width: 216 }} />
            </colgroup>
            <thead>
              <tr>
                <th>Document</th>
                <th>Case</th>
                <th>Deleted</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {items.map((d) => {
                const left = binDaysLeft(d.deletedAt, days);
                return (
                  <tr key={d.id ?? d.name} className="docs-row">
                    <td>
                      <div className="fm-doc-name" title={d.name}>
                        <span className="fm-doc-icon" aria-hidden><Icon name="file" size={15} /></span>
                        <span className="fm-doc-text">
                          <span className="fm-doc-title" style={{ display: 'block' }}>{d.name}</span>
                          <span className="fm-doc-type" style={{ display: 'block' }}>
                            {[d.type, `${left} day${left === 1 ? '' : 's'} left`].filter(Boolean).join(' · ')}
                          </span>
                        </span>
                      </div>
                    </td>
                    <td title={d.case}>
                      <div className="fm-ellip"><MatterLink caseId={d.caseId} label={d.case} /></div>
                    </td>
                    <td><span className="fm-date">{timeAgo(d.deletedAt)}</span></td>
                    <td>
                      <Gate feature="drafting.basic">
                        <div className="fm-doc-actions is-text">
                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={() => onRestore(d)}
                            disabled={!d.id || restore.isPending}
                            aria-label={`Restore ${d.name}`}
                          >
                            Restore
                          </button>
                          <button
                            type="button"
                            className="btn btn-sm btn-ghost"
                            onClick={() => { void onPurge(d); }}
                            disabled={!d.id || purge.isPending}
                            aria-label={`Delete ${d.name} forever`}
                          >
                            Delete forever
                          </button>
                        </div>
                      </Gate>
                    </td>
                  </tr>
                );
              })}
              {items.length === 0 && (
                <tr>
                  <td colSpan={4} data-span="all">
                    <EmptyState variant="inline" title="The Bin is empty" description="Documents you delete wait here for 30 days." />
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
