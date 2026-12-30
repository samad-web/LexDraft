import { useEffect, useId, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { fmtDay } from './format';
import { todayIst } from './filters';
import '../views/admin-fix2-b.css';

// One series per day, drawn as a 2px ink line over a faint wash, with a
// crosshair + tooltip on hover / tap / arrow keys and a table view
// (dataviz: thin marks, recessive grid, one axis, table for every chart).

export interface TrendPoint { date: string; value: number }

function useWidth<T extends HTMLElement>(fallback = 640) {
  const ref = useRef<T>(null);
  const [w, setW] = useState(fallback);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(([e]) => { if (e) setW(Math.max(240, Math.round(e.contentRect.width))); });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}

/** A round step so 4 gridlines land on clean numbers (0 / 50 / 100 …). */
export function niceStep(max: number, lines = 4): number {
  if (max <= 0) return 1;
  const raw = max / lines;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const n = raw / mag;
  const step = (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * mag;
  return Math.max(step, raw < 1 ? 1 : step);
}

/** True when the series ends on today's India day: that last point is a day still in progress. */
export function endsToday(points: TrendPoint[], today = todayIst()): boolean {
  return points.length > 0 && points[points.length - 1]!.date === today;
}

export function TrendChart({ points, label, format = (n) => n.toLocaleString('en-IN'), height = 220, partialLast }: {
  points: TrendPoint[];
  /** Mark the last point as a day still in progress. Defaults to "the last point is today (IST)". */
  partialLast?: boolean;
  /** What is plotted, e.g. "Visitors per day". Also the chart's accessible name. */
  label: string;
  format?: (n: number) => string;
  height?: number;
}) {
  const uid = useId();
  const [wrapRef, width] = useWidth<HTMLDivElement>();
  const [active, setActive] = useState<number | null>(null);
  const [asTable, setAsTable] = useState(false);

  const n = points.length;
  const max = Math.max(0, ...points.map((p) => p.value));
  const step = niceStep(max);
  const top = Math.max(step, Math.ceil(max / step) * step);
  const ticks = Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step);

  const m = { l: 44, r: 14, t: 12, b: 26 };
  const iw = width - m.l - m.r;
  const ih = height - m.t - m.b;
  const x = (i: number) => m.l + (n <= 1 ? iw / 2 : (i / (n - 1)) * iw);
  const y = (v: number) => m.t + ih - (v / top) * ih;

  // Today's point is a part day: draw the run up to it dashed so the dip does not read as a drop.
  const partial = (partialLast ?? endsToday(points)) && n > 1;
  const solidN = partial ? n - 1 : n;
  const line = points.slice(0, solidN).map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.value).toFixed(1)}`).join('');
  const partialLine = partial
    ? `M${x(n - 2).toFixed(1)},${y(points[n - 2]!.value).toFixed(1)}L${x(n - 1).toFixed(1)},${y(points[n - 1]!.value).toFixed(1)}`
    : '';
  const fullLine = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.value).toFixed(1)}`).join('');
  const area = n > 1 ? `${fullLine}L${x(n - 1).toFixed(1)},${y(0)}L${x(0).toFixed(1)},${y(0)}Z` : '';
  const every = Math.max(1, Math.ceil(n / Math.max(2, Math.floor(iw / 64))));

  const total = points.reduce((s, p) => s + p.value, 0);
  const peak = points.reduce<TrendPoint | null>((b, p) => (!b || p.value > b.value ? p : b), null);
  const summary = n === 0 ? `${label}: no data`
    : `${label}, ${fmtDay(points[0]!.date)} to ${fmtDay(points[n - 1]!.date)}. Total ${format(total)}${peak ? `, highest ${format(peak.value)} on ${fmtDay(peak.date)}` : ''}.${partial ? ' The last day is today, so far.' : ''}`;

  const pick = (e: PointerEvent<SVGRectElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * iw;
    setActive(n <= 1 ? 0 : Math.min(n - 1, Math.max(0, Math.round((px / iw) * (n - 1)))));
  };
  const onKey = (e: KeyboardEvent) => {
    if (!n) return;
    if (e.key === 'ArrowRight') { e.preventDefault(); setActive((a) => Math.min(n - 1, (a ?? -1) + 1)); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); setActive((a) => Math.max(0, (a ?? n) - 1)); }
    else if (e.key === 'Home') setActive(0);
    else if (e.key === 'End') setActive(n - 1);
    else if (e.key === 'Escape') setActive(null);
  };

  const a = active != null ? points[active] : null;
  const tipLeft = active != null ? Math.min(Math.max(x(active), 70), width - 70) : 0;

  return (
    <div className="acc-chart">
      <div className="acc-chart-tools">
        <button type="button" className="btn btn-ghost btn-sm" aria-pressed={asTable} onClick={() => setAsTable((t) => !t)}>
          {asTable ? 'Show chart' : 'Show as table'}
        </button>
      </div>
      {asTable ? (
        <div className="acc-chart-table">
          <table className="tbl">
            <caption className="sr-only">{label}</caption>
            <thead><tr><th scope="col">Day</th><th scope="col" style={{ textAlign: 'right' }}>{label}</th></tr></thead>
            <tbody>
              {points.map((p) => (
                <tr key={p.date}><td>{fmtDay(p.date)}{partial && p === points[n - 1] ? ' (today so far)' : ''}</td><td className="tabular" style={{ textAlign: 'right' }}>{format(p.value)}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div
          ref={wrapRef}
          className="acc-chart-plot"
          tabIndex={0}
          role="img"
          aria-label={summary}
          aria-describedby={a ? `${uid}-tip` : undefined}
          onKeyDown={onKey}
          onBlur={() => setActive(null)}
        >
          <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden>
            {ticks.map((t) => (
              <g key={t}>
                <line className="acc-grid" x1={m.l} x2={width - m.r} y1={y(t)} y2={y(t)} />
                <text className="acc-axis" x={m.l - 8} y={y(t)} dy="0.32em" textAnchor="end">{format(t)}</text>
              </g>
            ))}
            {points.map((p, i) => (i % every === 0 || i === n - 1) && (i === n - 1 || n - 1 - i >= every) ? (
              <text key={p.date} className="acc-axis" x={x(i)} y={height - 6} textAnchor={i === 0 && n > 1 ? 'start' : i === n - 1 && n > 1 ? 'end' : 'middle'}>
                {fmtDay(p.date)}
              </text>
            ) : null)}
            {area && <path className="acc-area" d={area} />}
            {solidN > 1 && <path className="acc-line" d={line} />}
            {partialLine && <path className="acc-line trend-partial-line" d={partialLine} />}
            {n === 1 && <circle className="acc-dot" cx={x(0)} cy={y(points[0]!.value)} r={4} />}
            {n > 1 && <circle className={partial ? 'acc-dot trend-partial-dot' : 'acc-dot'} cx={x(n - 1)} cy={y(points[n - 1]!.value)} r={4} />}
            {active != null && a && (
              <g>
                <line className="acc-cross" x1={x(active)} x2={x(active)} y1={m.t} y2={m.t + ih} />
                <circle className="acc-dot acc-dot--active" cx={x(active)} cy={y(a.value)} r={5} />
              </g>
            )}
            <rect
              x={m.l} y={m.t} width={iw} height={ih} fill="transparent"
              onPointerMove={pick} onPointerDown={pick} onPointerLeave={() => setActive(null)}
            />
          </svg>
          {a && (
            <div id={`${uid}-tip`} className="acc-tip" role="status" style={{ left: tipLeft }}>
              <div className="acc-tip-date">{fmtDay(a.date)}{partial && active === n - 1 ? ', today so far' : ''}</div>
              <div className="acc-tip-value">{format(a.value)}</div>
            </div>
          )}
          {partial && <p className="trend-partial-note">The dashed end is today, a day still in progress.</p>}
        </div>
      )}
    </div>
  );
}
