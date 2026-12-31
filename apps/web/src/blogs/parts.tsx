import { useId, useState, type InputHTMLAttributes, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Icon } from '@lexdraft/ui';
import type { BlogOverview } from '@lexdraft/types';
import { errorText } from './api';
import { barWidth, change, fmtDay, fmtDayShort, num, share } from './format';
import { liveHref, type BarRow } from './names';
import { DAY_CHOICES, readDays, type Days } from './routing';

// Small pieces shared by the pages of the blog manager app.

/** The chosen period, kept in the address so Back and a reload keep it. */
export function useDays(): [Days, (d: Days) => void] {
  const [params, setParams] = useSearchParams();
  return [readDays(params.get('days')), (d) => setParams((p) => {
    const next = new URLSearchParams(p);
    if (d === 30) next.delete('days'); else next.set('days', String(d));
    return next;
  }, { replace: true })];
}

export function Segmented<T extends string | number>({ label, value, options, onChange }: {
  label: string; value: T; options: Array<{ value: T; label: string }>; onChange: (v: T) => void;
}) {
  return (
    <div className="bm-seg" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.value} type="button" aria-pressed={o.value === value} onClick={() => onChange(o.value)}>{o.label}</button>
      ))}
    </div>
  );
}

export const DaysPicker = ({ days, onChange }: { days: Days; onChange: (d: Days) => void }) => (
  <Segmented label="Period" value={days} onChange={onChange} options={DAY_CHOICES.map((d) => ({ value: d, label: `${d} days` }))} />
);

export function Loading({ rows = 3, label = 'Loading' }: { rows?: number; label?: string }) {
  return (
    <div className="bm-stack" role="status">
      <span className="bm-sr">{label}…</span>
      {Array.from({ length: rows }, (_, i) => <div key={i} className="bm-skel" aria-hidden />)}
    </div>
  );
}

export function LoadError({ error, what, onRetry }: { error: unknown; what: string; onRetry: () => void }) {
  return (
    <div className="bm-card bm-note" role="alert">
      <strong>Could not load {what}</strong>
      <p>{errorText(error)}</p>
      <button type="button" className="btn" onClick={onRetry}>Try again</button>
    </div>
  );
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return <div className="bm-card bm-note"><strong>{title}</strong>{children && <p>{children}</p>}</div>;
}

/** Shown when /guide-index.json did not load: the counts are right, the names are missing. */
export function NamesMissing({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  if (!error) return null;
  return (
    <div className="bm-banner" role="alert">
      <span>The names of the blogs and questions could not be loaded. The numbers are right, but the names are missing.</span>
      <button type="button" className="btn" onClick={onRetry}>Load names again</button>
    </div>
  );
}

export function Section({ title, hint, children, aside }: { title: string; hint?: ReactNode; children: ReactNode; aside?: ReactNode }) {
  const id = useId();
  return (
    <section className="bm-section" aria-labelledby={id}>
      <div className="bm-section-head"><h2 id={id}>{title}</h2>{aside}</div>
      {hint && <p className="bm-hint">{hint}</p>}
      {children}
    </section>
  );
}

const ARROW = { up: '▲', down: '▼', same: '' } as const;

export function Stat({ label, now, before }: { label: string; now: number; before?: number }) {
  const c = before === undefined ? null : change(now, before);
  return (
    <div className="bm-stat">
      <dt>{label}</dt>
      <dd>
        <b>{num(now)}</b>
        {c && <span className="bm-change">{ARROW[c.dir] && <span aria-hidden>{ARROW[c.dir]} </span>}{c.text}</span>}
      </dd>
    </div>
  );
}

/** Horizontal bars with the words, the share and the count as text. A full track is all answers. */
export function Bars({ rows, unit = ['reader', 'readers'], numbered }: { rows: BarRow[]; unit?: [string, string]; numbered?: boolean }) {
  const total = rows.reduce((s, r) => s + r.n, 0);
  const List = numbered ? 'ol' : 'ul';
  return (
    <List className="bm-bars">
      {rows.map((r, i) => (
        <li key={r.key}>
          <div className="bm-bar-top">
            <span className="bm-bar-label">
              {numbered && <span className="bm-rank" aria-hidden>{i + 1}</span>}
              {r.emoji && <span className="bm-emoji" aria-hidden>{r.emoji}</span>}
              <span>
                {r.label}
                {r.right && <span className="bm-right"><Icon name="check" size={12} aria-hidden /> Right answer</span>}
                {r.note && <small>{r.note}</small>}
              </span>
            </span>
            <span className="bm-bar-value"><b>{share(r.n, total)}</b> <span>{num(r.n)} {r.n === 1 ? unit[0] : unit[1]}</span></span>
          </div>
          <div className="bm-bar-track" aria-hidden><div style={{ width: `${barWidth(r.n, total)}%` }} data-right={r.right || undefined} /></div>
        </li>
      ))}
    </List>
  );
}

/** Bars with only the first few shown. */
export function LongBars({ rows, first = 8, ...rest }: { rows: BarRow[]; first?: number; unit?: [string, string]; numbered?: boolean }) {
  const [all, setAll] = useState(false);
  const total = rows.length;
  if (total <= first + 1) return <Bars rows={rows} {...rest} />;
  return (
    <>
      <Bars rows={all ? rows : foldRest(rows, first)} {...rest} />
      <button type="button" className="btn btn-block bm-show-all" onClick={() => setAll((v) => !v)}>{all ? 'Show fewer' : `Show all ${total}`}</button>
    </>
  );
}
/** The rest as one row, so the shares still add up to all answers. */
export function foldRest(rows: BarRow[], first: number): BarRow[] {
  const rest = rows.slice(first);
  if (!rest.length) return rows;
  return [...rows.slice(0, first), { key: '__rest', label: `${rest.length} more`, n: rest.reduce((s, r) => s + r.n, 0) }];
}

// ---- the day chart -------------------------------------------------------

type DayMeasure = 'views' | 'engaged' | 'answers';
const MEASURES: Array<{ value: DayMeasure; label: string; one: string; many: string }> = [
  { value: 'views', label: 'Views', one: 'view', many: 'views' },
  { value: 'engaged', label: 'Took part', one: 'reader took part', many: 'readers took part' },
  { value: 'answers', label: 'Answers', one: 'answer', many: 'answers' },
];

/** A round number at or above the highest bar, for the one grid line. */
export function niceTop(max: number): number {
  if (max <= 5) return Math.max(1, max);
  const p = 10 ** Math.floor(Math.log10(max));
  return [1, 1.5, 2, 3, 4, 5, 6, 8, 10].map((m) => m * p).find((v) => v >= max && Number.isInteger(v)) ?? max;
}

export function DayChart({ byDay }: { byDay: BlogOverview['byDay'] }) {
  const [measure, setMeasure] = useState<DayMeasure>('views');
  const [at, setAt] = useState<number | null>(null);
  const m = MEASURES.find((x) => x.value === measure)!;
  const n = byDay.length;
  if (n === 0) return <Empty title="No days to show yet" />;
  const values = byDay.map((d) => d[measure]);
  const max = Math.max(...values);
  const top = niceTop(max);
  const best = values.indexOf(max);
  const words = (i: number) => `${fmtDay(byDay[i]!.day)}: ${num(values[i])} ${values[i] === 1 ? m.one : m.many}`;
  const shown = at !== null && at < n ? at : null;

  const pick = (e: PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    setAt(Math.max(0, Math.min(n - 1, Math.floor(((e.clientX - r.left) / r.width) * n))));
  };
  const onKey = (e: KeyboardEvent) => {
    const from = shown ?? n - 1;
    const to = { ArrowLeft: from - 1, ArrowDown: from - 1, ArrowRight: from + 1, ArrowUp: from + 1, Home: 0, End: n - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    setAt(Math.max(0, Math.min(n - 1, to)));
  };

  return (
    <div className="bm-card bm-chart">
      <Segmented label="What to show" value={measure} onChange={setMeasure} options={MEASURES} />
      <p className="bm-readout">
        {shown !== null ? words(shown) : max > 0 ? <>Highest: {words(best)}</> : `No ${m.many} in these days`}
      </p>
      <div className="bm-plot">
        <span className="bm-grid-top" aria-hidden>{num(top)}</span>
        <div className="bm-cols" data-dense={n > 45 || undefined} role="slider" tabIndex={0} aria-label={`${m.label} by day. Use the arrow keys to read each day.`}
          aria-valuemin={1} aria-valuemax={n} aria-valuenow={(shown ?? n - 1) + 1} aria-valuetext={words(shown ?? n - 1)}
          onPointerMove={pick} onPointerDown={pick} onPointerLeave={(e) => { if (e.pointerType === 'mouse') setAt(null); }}
          onKeyDown={onKey} onBlur={() => setAt(null)}>
          {values.map((v, i) => (
            <span key={byDay[i]!.day} data-on={i === shown || undefined}><i style={{ height: v > 0 ? `max(3px, ${(v / top) * 100}%)` : 0 }} /></span>
          ))}
        </div>
        <div className="bm-axis" aria-hidden><span>{fmtDayShort(byDay[0]!.day)}</span>{n > 1 && <span>{fmtDayShort(byDay[n - 1]!.day)}</span>}</div>
      </div>
      <details className="bm-more">
        <summary>See the numbers day by day</summary>
        <div className="bm-daytable">
          <table>
            <thead><tr><th scope="col">Day</th><th scope="col">Views</th><th scope="col">Took part</th><th scope="col">Answers</th></tr></thead>
            <tbody>
              {[...byDay].reverse().map((d) => (
                <tr key={d.day}><th scope="row">{fmtDay(d.day)}</th><td>{num(d.views)}</td><td>{num(d.engaged)}</td><td>{num(d.answers)}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}

// ---- text and links ------------------------------------------------------

/** Text a reader wrote. Only ever a text node: no HTML, no links. */
export const ReaderText = ({ text }: { text: string }) => <p className="bm-reader-text" dir="auto">{text}</p>;

/** Opens the page on the site in a new tab. */
export function LiveLink({ slug, children }: { slug: string; children: ReactNode }) {
  const href = liveHref(slug);
  if (!href) return <span>{children}</span>;
  return (
    <a className="bm-live" href={href} target="_blank" rel="noopener noreferrer">
      <span>{children}</span><Icon name="external" size={13} aria-hidden /><span className="bm-sr"> (opens the page in a new tab)</span>
    </a>
  );
}

export function PasswordField({ id, label, hint, ...input }: { id: string; label: string; hint?: string } & InputHTMLAttributes<HTMLInputElement>) {
  const [show, setShow] = useState(false);
  return (
    <div className="bm-field">
      <label htmlFor={id}>{label}</label>
      {hint && <span className="bm-hint" id={`${id}-hint`}>{hint}</span>}
      <div className="bm-password">
        <input id={id} className="input" type={show ? 'text' : 'password'} aria-describedby={hint ? `${id}-hint` : undefined} {...input} />
        <button type="button" className="btn" aria-pressed={show} aria-label={`Show ${label.toLowerCase()}`} aria-controls={id} onClick={() => setShow((v) => !v)}>{show ? 'Hide' : 'Show'}</button>
      </div>
    </div>
  );
}
