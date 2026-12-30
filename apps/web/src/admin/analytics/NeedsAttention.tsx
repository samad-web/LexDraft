import { Link } from 'react-router-dom';
import { Icon } from '@lexdraft/ui';
import type { CommandBucket, CommandSeverity } from '@lexdraft/types';
import { useCommandCenter } from './queries';
import { LoadFailed } from './parts';
import { fmtNum, fmtWhen } from './format';
import { isDateOnly } from '../dates';

const SEVERITY: Record<CommandSeverity, { label: string; rank: number }> = {
  urgent: { label: 'Act now', rank: 0 },
  today: { label: 'Today', rank: 1 },
  info: { label: 'Worth a look', rank: 2 },
};

/** Buckets that are not a to-do. Free accounts are a business number (the Overview's
 *  "Free accounts" tile and the Free accounts page), not something to act on today. */
export const NOT_TODO = new Set(['free_accounts']);

/** Short enough for a card line: "Today 4:30 pm", "Tomorrow 11:00 am", "Yesterday", "27 Dec". */
export function fmtWhenShort(iso: string, now = new Date()): string {
  const full = fmtWhen(iso, now);
  if (/^(Today|Tomorrow) /.test(full) || !/\d:\d\d/.test(full)) return full;
  if (full.startsWith('Yesterday')) return 'Yesterday';
  return new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' });
}

/** After "since" (review round 5c): "12:28 am today", else "29 Dec, 4:10 pm" (India time); a day
 *  without a time reads "today" or "29 Dec". */
export function sinceText(iso: string, now = new Date()): string {
  const opts = { timeZone: 'Asia/Kolkata' } as const;
  const d = new Date(isDateOnly(iso) ? `${iso}T12:00:00+05:30` : iso);
  const sameDay = d.toLocaleDateString('en-CA', opts) === now.toLocaleDateString('en-CA', opts);
  const date = d.toLocaleDateString('en-IN', { ...opts, day: 'numeric', month: 'short' });
  if (isDateOnly(iso)) return sameDay ? 'today' : date;
  const time = d.toLocaleTimeString('en-IN', { ...opts, hour: 'numeric', minute: '2-digit' }).toLowerCase();
  return sameDay ? `${time} today` : `${date}, ${time}`;
}

/** "Advocate · 4 Jan", or "Advocate · free until 4 Jan" / "Late since 12:28 am today" when the detail leads into the day. */
export function itemMeta(it: { detail?: string | null; at?: string | null }, now = new Date()): string {
  if (it.detail && it.at && /\bsince$/.test(it.detail)) return `${it.detail} ${sinceText(it.at, now)}`;
  const at = it.at ? fmtWhenShort(it.at, now) : null;
  if (it.detail && at && /\buntil$/.test(it.detail)) return `${it.detail} ${at}`;
  if (it.detail && !at) return it.detail.replace(/\s*·?\s*\b(until|since)$/, '');
  return [it.detail, at].filter(Boolean).join(' · ');
}

/** Buckets with something in them first (act now → today → worth a look), keeping the server's order inside each.
 *  Buckets that are not a to-do (NOT_TODO) are left out. */
export function sortBuckets(all: CommandBucket[]): { open: CommandBucket[]; clear: CommandBucket[] } {
  const buckets = all.filter((b) => !NOT_TODO.has(b.key));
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
          <p className="acc-todo-hint" style={{ margin: 0 }}>
            {b.extra.plus
              ? <Link to={b.extra.to} className="no-underline"><strong>+ {fmtNum(b.extra.count)}</strong> {b.extra.label}</Link>
              : <><strong>{fmtNum(b.extra.count)}</strong> · {b.extra.label}</>}
          </p>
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
