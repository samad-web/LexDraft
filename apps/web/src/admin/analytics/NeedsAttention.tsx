import { Link } from 'react-router-dom';
import { Icon } from '@lexdraft/ui';
import type { CommandBucket, CommandSeverity } from '@lexdraft/types';
import { useCommandCenter } from './queries';
import { LoadFailed } from './parts';
import { fmtNum, fmtWhen } from './format';

const SEVERITY: Record<CommandSeverity, { label: string; rank: number }> = {
  urgent: { label: 'Act now', rank: 0 },
  today: { label: 'Today', rank: 1 },
  info: { label: 'Worth a look', rank: 2 },
};

/** Buckets with something in them first (act now → today → worth a look), keeping the server's order inside each. */
/** "Advocate · 4 Jan", or "Advocate · free until 4 Jan" when the detail leads into the day. */
export function itemMeta(it: { detail?: string | null; at?: string | null }): string {
  const at = it.at ? fmtWhen(it.at) : null;
  if (it.detail && at && /\buntil$/.test(it.detail)) return `${it.detail} ${at}`;
  return [it.detail, at].filter(Boolean).join(' · ');
}

export function sortBuckets(buckets: CommandBucket[]): { open: CommandBucket[]; clear: CommandBucket[] } {
  const open = buckets
    .map((b, i) => ({ b, i }))
    .filter(({ b }) => (b.count > 0 || (b.extra?.count ?? 0) > 0) && !b.unavailable)
    .sort((x, y) => SEVERITY[x.b.severity].rank - SEVERITY[y.b.severity].rank || x.i - y.i)
    .map(({ b }) => b);
  const clear = buckets.filter((b) => (b.count === 0 && !(b.extra?.count ?? 0)) || b.unavailable);
  return { open, clear };
}

/** "Today's to-do": counts + the top items, each a link to where it is fixed.
 *  `compact` (the Overview): two items per card, the hint as a tooltip. */
export function NeedsAttention({ compact = false }: { compact?: boolean } = {}) {
  const q = useCommandCenter();
  if (q.isError) return <LoadFailed what="today's to-do list" onRetry={() => void q.refetch()} />;
  if (!q.data) {
    return (
      <div className="acc-todo-grid" aria-busy="true">
        {Array.from({ length: 3 }, (_, i) => <div key={i} className="card acc-todo acc-todo--loading" />)}
      </div>
    );
  }
  const { open, clear } = sortBuckets(q.data.buckets);
  return (
    <>
      {open.length === 0 ? (
        <div className="acc-allclear" role="status">
          <Icon name="check" size={18} /> Nothing needs you right now.
        </div>
      ) : (
        <div className={`acc-todo-grid${compact ? ' acc-todo-grid--compact' : ''}`}>
          {open.map((b) => <BucketCard key={b.key} b={b} compact={compact} />)}
        </div>
      )}
      {clear.length > 0 && (
        <div className="acc-clear-row" aria-label="All clear">
          <span className="acc-clear-title">All clear</span>
          {clear.map((b) => (
            <Link key={b.key} to={b.to} className="chip chip-sm no-underline" title={b.unavailable ? 'Not available yet' : b.hint}>
              {b.unavailable ? <Icon name="more" size={12} /> : <Icon name="check" size={12} />} {b.label}
            </Link>
          ))}
        </div>
      )}
    </>
  );
}

function BucketCard({ b, compact }: { b: CommandBucket; compact: boolean }) {
  const sev = SEVERITY[b.severity];
  const n = compact ? 2 : 3;
  return (
    <article className={`card acc-todo acc-todo--${b.severity}`} aria-labelledby={`todo-${b.key}`} title={compact ? b.hint : undefined}>
      <div className="acc-todo-head">
        <span className={`acc-sev acc-sev--${b.severity}`}>{sev.label}</span>
        <span className="acc-todo-count" aria-hidden>{fmtNum(b.count)}</span>
      </div>
      <h3 id={`todo-${b.key}`} className="acc-todo-label">
        {b.label}<span className="sr-only">: {b.count}</span>
      </h3>
      {!compact && <p className="acc-todo-hint">{b.hint}</p>}
      <ul className="acc-todo-items">
        {b.items.slice(0, n).map((it) => (
          <li key={it.id}>
            <Link to={it.to} className="acc-todo-item no-underline">
              <span className="acc-todo-item-title">{it.title}</span>
              <span className="acc-todo-item-meta">
                {itemMeta(it)}
              </span>
            </Link>
          </li>
        ))}
      </ul>
      {b.extra && b.extra.count > 0 && (
        <div className="acc-todo-extra" style={{ borderTop: '1px solid var(--border-subtle)', marginTop: 8, paddingTop: 8 }}>
          <p className="acc-todo-hint" style={{ margin: 0 }}><strong>{fmtNum(b.extra.count)}</strong> · {b.extra.label}</p>
          <ul className="acc-todo-items">
            {b.extra.items.slice(0, n).map((it) => (
              <li key={it.id}>
                <Link to={it.to} className="acc-todo-item no-underline">
                  <span className="acc-todo-item-title">{it.title}</span>
                  <span className="acc-todo-item-meta">{itemMeta(it)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
      <Link to={b.to} className="acc-todo-all no-underline">
        {b.count > n ? `See all ${fmtNum(b.count)}` : 'Open'} <Icon name="arrow" size={13} />
      </Link>
    </article>
  );
}
