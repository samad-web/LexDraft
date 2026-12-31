import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { Icon, Skeleton, EmptyState } from '@lexdraft/ui';
import { PageHeader } from '@/components/PageHeader';
import { useMyReviews, type ContractReviewSummary, type ReviewDecision } from '@/hooks/useReview';

/**
 * "My Reviews" - the reviewer queue.
 *
 * Lists every review where the current user is the assignee, bucketed by
 * decision state (Pending → Changes requested → Approved). Each row links
 * back to the main /app/review page with the review pre-selected via the
 * `?id=` query param, which ContractReviewView already honours.
 *
 * The endpoint is sorted server-side; we re-group on the client because
 * the buckets and counts are part of the UI and it's cheap.
 */
export function ReviewQueueView() {
  const { data, isLoading } = useMyReviews();
  const items = data?.items ?? [];

  const buckets = useMemo(() => groupByDecision(items), [items]);

  return (
    <div className="col stagger ai-queue" style={{ gap: 28 }}>
      <PageHeader
        title="My Review Queue"
        description="Contract reviews assigned to you, grouped by decision."
        meta={isLoading ? undefined : `${items.length} ${items.length === 1 ? 'review' : 'reviews'}`}
        actions={
          <Link className="btn" to="/app/review">
            <Icon name="plus" size={14} /> New review
          </Link>
        }
      />

      {isLoading && (
        <div className="col" style={{ gap: 24 }} aria-busy="true">
          {[1, 2].map((bucketIdx) => (
            <section key={bucketIdx}>
              <Skeleton width={140} height={11} style={{ marginBottom: 12 }} />
              <div className="card" style={{ padding: 0 }}>
                {Array.from({ length: 3 }, (_, i) => (
                  <div
                    key={i}
                    style={{
                      padding: '14px 16px',
                      borderBottom: i < 2 ? '1px solid var(--border-default)' : undefined,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 8,
                    }}
                  >
                    <Skeleton width="60%" height={14} />
                    <div style={{ display: 'flex', gap: 14 }}>
                      <Skeleton width={80} height={11} />
                      <Skeleton width={110} height={11} />
                    </div>
                  </div>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}

      {!isLoading && items.length === 0 && (
        <EmptyState
          icon="review"
          title="Nothing assigned to you yet"
          description="When a colleague assigns you a contract review, it'll show up here. You can also pick up unassigned reviews on the Contract Review page."
          action={
            <Link className="btn btn-primary" to="/app/review">
              Go to Contract Review
            </Link>
          }
        />
      )}

      {!isLoading && items.length > 0 && (
        <>
          <div className="ai-stats" role="list" aria-label="Queue summary">
            <div className="ai-stat" role="listitem">
              <span className="ai-stat-value">{buckets.pending.length}</span>
              <span className="ai-stat-label">Awaiting decision</span>
            </div>
            <div className="ai-stat" role="listitem">
              <span className="ai-stat-value">{buckets.changesRequested.length}</span>
              <span className="ai-stat-label">Changes requested</span>
            </div>
            <div className="ai-stat" role="listitem">
              <span className="ai-stat-value">{buckets.approved.length}</span>
              <span className="ai-stat-label">Approved</span>
            </div>
          </div>
          <Bucket
            label="Awaiting your decision"
            token="warning"
            items={buckets.pending}
            empty="Nothing awaiting decision."
          />
          <Bucket
            label="Changes requested"
            token="danger"
            items={buckets.changesRequested}
            empty="No pending change requests."
          />
          <Bucket
            label="Approved"
            token="success"
            items={buckets.approved}
            empty="Nothing approved yet."
          />
        </>
      )}
    </div>
  );
}

interface BucketsByDecision {
  pending: ContractReviewSummary[];
  changesRequested: ContractReviewSummary[];
  approved: ContractReviewSummary[];
}

function groupByDecision(items: ContractReviewSummary[]): BucketsByDecision {
  const out: BucketsByDecision = { pending: [], changesRequested: [], approved: [] };
  for (const r of items) {
    if (r.decision === 'approved') out.approved.push(r);
    else if (r.decision === 'changes_requested') out.changesRequested.push(r);
    else out.pending.push(r); // null and 'pending' both treated as "needs decision"
  }
  return out;
}

type StatusToken = 'success' | 'warning' | 'danger' | 'info';
// Black & white: weight, not colour, carries the state.
const BADGE_BY_TOKEN: Record<StatusToken, string> = {
  success: 'ai-pill',
  warning: 'ai-pill ai-pill--outline',
  danger: 'ai-pill ai-pill--solid',
  info: 'ai-pill ai-pill--dashed',
};

function Bucket({
  label,
  token,
  items,
  empty,
}: {
  label: string;
  token: StatusToken;
  items: ContractReviewSummary[];
  empty: string;
}) {
  return (
    <section className="col" style={{ gap: 12 }}>
      <div className="ai-section-head">
        <h2 className="ai-section-title ai-section-title--sm">{label}</h2>
        <span className="ai-count">{items.length}</span>
      </div>
      {items.length === 0 ? (
        <div className="ai-empty-line">
          {empty}
        </div>
      ) : (
        <div className="ai-list">
          {items.map((r) => <QueueRow key={r.id} item={r} token={token} />)}
        </div>
      )}
    </section>
  );
}

function QueueRow({ item, token }: { item: ContractReviewSummary; token: StatusToken }) {
  const created = new Date(item.createdAt);
  const decided = item.decidedAt ? new Date(item.decidedAt) : null;
  return (
    <Link
      to={`/app/review?id=${encodeURIComponent(item.id)}`}
      className={`ai-list-row ai-queue-row ai-queue-row--${token}`}
    >
      <div className="ai-queue-main">
        <div className="ai-list-title">{item.title}</div>
        <div className="ai-list-meta">
          {item.perspective} · {created.toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}
          {decided && ` · decided ${decided.toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}`}
        </div>
      </div>
      <span className="ai-history-score">
        {item.status === 'completed'
          ? <><strong>{item.riskScore ?? '-'}</strong><small>/100 risk</small></>
          : <small>{item.status.toUpperCase()}</small>}
      </span>
      <span className={`badge ${BADGE_BY_TOKEN[token]}`}>{decisionLabel(item.decision)}</span>
      <span className="ai-queue-comments" aria-label={`${item.commentCount} comments`}>
        {item.commentCount > 0 && <><Icon name="chat" size={13} /> {item.commentCount}</>}
      </span>
      <Icon name="chevron" size={14} className="ai-row-chev" />
    </Link>
  );
}

function decisionLabel(d: ReviewDecision | null): string {
  if (d === 'approved') return 'APPROVED';
  if (d === 'changes_requested') return 'CHANGES';
  if (d === 'pending') return 'IN REVIEW';
  return 'NEEDS DECISION';
}
