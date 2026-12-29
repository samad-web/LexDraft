import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Icon, Skeleton, type IconName } from '@lexdraft/ui';
import type { AnalyticsMetric } from '@lexdraft/types';
import { delta } from './filters';
import { exportCsv } from './csv';

// Building blocks shared by the Overview, Traffic and Live pages.
// Black and white only (DifAi design system): direction is carried by the
// arrow, the sign and the words, never by colour.

/** One titled row of the command center. */
export function Section({ id, eyebrow, title, description, actions, children }: {
  id: string;
  eyebrow?: string;
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="acc-section" aria-labelledby={`${id}-h`}>
      <header className="acc-section-head">
        <div className="acc-section-titles">
          {eyebrow && <div className="eyebrow">{eyebrow}</div>}
          <h2 id={`${id}-h`} className="heading-lg">{title}</h2>
          {description && <p className="acc-section-desc">{description}</p>}
        </div>
        {actions && <div className="acc-section-actions">{actions}</div>}
      </header>
      {children}
    </section>
  );
}

export function DeltaBadge({ value, previous, goodWhenUp = true, vs = 'previous period' }: {
  value: number;
  previous: number | null | undefined;
  goodWhenUp?: boolean;
  vs?: string;
}) {
  const d = delta(value, previous);
  if (d.dir === 'none') return null;
  const good = d.dir === 'flat' || d.dir === 'new' ? null : (d.dir === 'up') === goodWhenUp;
  const glyph = d.dir === 'up' || d.dir === 'new' ? '▲' : d.dir === 'down' ? '▼' : '■';
  const text = d.dir === 'new' ? 'new' : d.dir === 'flat' ? '0%' : `${Math.abs(d.pct!)}%`;
  const spoken = d.dir === 'new' ? `new, nothing in the ${vs}`
    : d.dir === 'flat' ? `no change on the ${vs}`
    : `${d.dir} ${Math.abs(d.pct!)}% on the ${vs}${good === false ? ', worse' : good ? ', better' : ''}`;
  return (
    <span className={`acc-delta acc-delta--${d.dir}${good === false ? ' acc-delta--worse' : ''}`} title={`Previous: ${previous}`}>
      <span aria-hidden>{glyph} {text}</span>
      <span className="sr-only">{spoken}</span>
    </span>
  );
}

/** Stat tile: label, value, change vs the previous period, a short note. */
export function KpiTile({ label, value, metric, goodWhenUp = true, note, to, href, icon }: {
  label: string;
  value: string;
  metric?: AnalyticsMetric;
  goodWhenUp?: boolean;
  note?: ReactNode;
  to?: string;
  /** A link on the same page (e.g. "#acc-calls"). */
  href?: string;
  icon?: IconName;
}) {
  const body = (
    <>
      <div className="acc-kpi-label">
        {icon && <Icon name={icon} size={14} />}
        {label}
      </div>
      <div className="acc-kpi-value">{value}</div>
      <div className="acc-kpi-foot">
        {metric && <DeltaBadge value={metric.value} previous={metric.previous} goodWhenUp={goodWhenUp} />}
        {note && <span className="acc-kpi-note">{note}</span>}
      </div>
    </>
  );
  if (to) return <Link to={to} className="acc-kpi acc-kpi--link no-underline">{body}</Link>;
  if (href) return <a href={href} className="acc-kpi acc-kpi--link no-underline">{body}</a>;
  return <div className="acc-kpi">{body}</div>;
}

export function KpiSkeleton({ count = 4 }: { count?: number }) {
  return (
    <div className="acc-kpis" aria-busy="true" aria-label="Loading">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="acc-kpi">
          <Skeleton width={80} height={11} />
          <Skeleton width={96} height={30} style={{ margin: '12px 0 8px' }} />
          <Skeleton width={60} height={12} />
        </div>
      ))}
    </div>
  );
}

/** Shown while /admin/analytics/* is not live yet (404), or has no data at all. */
export function NotReady({ title = 'Visitor tracking starts after the next update', children }: { title?: string; children?: ReactNode }) {
  return (
    <div className="acc-notready" role="status">
      <span className="acc-notready-icon" aria-hidden><Icon name="pulse" size={18} /></span>
      <div>
        <div className="acc-notready-title">{title}</div>
        <div className="acc-notready-text">
          {children ?? 'Once it is live, every visit to difai.in and the apps is counted here: where people came from, what they looked at and who signed up. Nothing to set up, and no need for Google Analytics or Clarity.'}
        </div>
      </div>
    </div>
  );
}

export function LoadFailed({ what, onRetry }: { what: string; onRetry?: () => void }) {
  return (
    <div className="acc-notready" role="alert">
      <span className="acc-notready-icon" aria-hidden><Icon name="flag" size={18} /></span>
      <div style={{ flex: 1 }}>
        <div className="acc-notready-title">Could not load {what}</div>
        <div className="acc-notready-text">Check the connection and try again.</div>
      </div>
      {onRetry && <button type="button" className="btn btn-sm" onClick={onRetry}>Try again</button>}
    </div>
  );
}

/** A card holding a table: title, optional note, CSV button, horizontal scroll on narrow screens. */
export function TableCard<Row>({ title, note, csv, children, footer }: {
  title: string;
  note?: ReactNode;
  csv?: { filename: string; headers: string[]; rows: Row[]; toRow: (r: Row) => ReadonlyArray<unknown> };
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <div className="card acc-tablecard">
      <div className="acc-tablecard-head">
        <div>
          <h3 className="acc-card-title">{title}</h3>
          {note && <div className="acc-card-note">{note}</div>}
        </div>
        {csv && csv.rows.length > 0 && (
          <button
            type="button"
            className="btn btn-sm acc-csv"
            onClick={() => void exportCsv(csv.filename, csv.headers, csv.rows.map(csv.toRow))}
            aria-label={`Download ${title} as a spreadsheet (CSV)`}
          >
            <Icon name="download" size={14} /> CSV
          </button>
        )}
      </div>
      <div className="acc-tablecard-body">{children}</div>
      {footer && <div className="acc-tablecard-foot">{footer}</div>}
    </div>
  );
}

/** Number with a thin proportional bar under it (share of the column's largest value). */
export function BarCell({ value, max, text }: { value: number; max: number; text: string }) {
  const pct = max > 0 ? Math.max(value > 0 ? 2 : 0, Math.round((value / max) * 100)) : 0;
  return (
    <div className="acc-barcell">
      <span className="tabular">{text}</span>
      <span className="acc-bar" aria-hidden><span style={{ width: `${pct}%` }} /></span>
    </div>
  );
}

/** Horizontal bar list (label · bar · value) for small breakdowns. */
export function BarList({ rows, empty = 'Nothing yet.', format = String, label }: {
  rows: Array<{ key: string; label: ReactNode; value: number; note?: ReactNode; to?: string }>;
  empty?: string;
  format?: (n: number) => string;
  label: string;
}) {
  if (rows.length === 0) return <div className="acc-empty">{empty}</div>;
  const max = Math.max(...rows.map((r) => r.value), 0);
  return (
    <ul className="acc-barlist" aria-label={label}>
      {rows.map((r) => {
        const pct = max > 0 ? Math.max(r.value > 0 ? 2 : 0, Math.round((r.value / max) * 100)) : 0;
        const inner = (
          <>
            <span className="acc-barlist-label">{r.label}{r.note && <span className="acc-barlist-note">{r.note}</span>}</span>
            <span className="acc-barlist-value tabular">{format(r.value)}</span>
            <span className="acc-bar acc-barlist-bar" aria-hidden><span style={{ width: `${pct}%` }} /></span>
          </>
        );
        return (
          <li key={r.key}>
            {r.to ? <Link to={r.to} className="acc-barlist-row no-underline">{inner}</Link> : <div className="acc-barlist-row">{inner}</div>}
          </li>
        );
      })}
    </ul>
  );
}
