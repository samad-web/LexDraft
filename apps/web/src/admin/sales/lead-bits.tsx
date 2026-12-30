import { Link } from 'react-router-dom';
import { Icon } from '@lexdraft/ui';
import type { SalesNextAction, SalesStage, SalesTemperature } from '@lexdraft/types';
import { tempLabel } from './describe';
import { NEXT_LABEL, PIPELINE, stageStep } from './leads';
import './sales.css';

// Small pieces shared by the board, the leads list and the lead page.

export type PipelineView = 'board' | 'list';

/** The Board / List choice someone made with the switch, kept in this browser. */
export const PIPELINE_VIEW_KEY = 'difai.admin.pipelineView';
/** Below this width the board's columns do not fit, so the pipeline opens as the list. */
export const PIPELINE_LIST_BELOW = 600;

export function readPipelineView(): PipelineView | null {
  try {
    const v = window.localStorage.getItem(PIPELINE_VIEW_KEY);
    return v === 'board' || v === 'list' ? v : null;
  } catch { return null; }
}

function savePipelineView(v: PipelineView) {
  try { window.localStorage.setItem(PIPELINE_VIEW_KEY, v); } catch { /* private window: nothing kept */ }
}

/**
 * Should the board (/admin/sales) open as the list instead? Only on a narrow
 * screen, and only when nobody picked the board with the switch.
 */
export function pipelineOpensAsList(width: number, saved: PipelineView | null): boolean {
  return width < PIPELINE_LIST_BELOW && saved !== 'board';
}

/** Board / List switch at the top of the pipeline screens. A tap is remembered. */
export function SalesViewToggle({ current }: { current: PipelineView }) {
  return (
    <nav className="sales-toggle" aria-label="Pipeline view">
      <Link to="/admin/sales" aria-current={current === 'board' ? 'page' : undefined} onClick={() => savePipelineView('board')}><Icon name="dashboard" size={14} /> Board</Link>
      <Link to="/admin/sales/leads" aria-current={current === 'list' ? 'page' : undefined} onClick={() => savePipelineView('list')}><Icon name="clauses" size={14} /> List</Link>
    </nav>
  );
}

/** Hot / Warm / Cold with a filled, half or empty ring (no colour). */
export const TempMark = ({ t }: { t: SalesTemperature }) => <span className="sales-temp" data-temp={t}>{tempLabel(t)}</span>;

/** "Follow-up overdue" etc.; nothing for leads with nothing pressing. */
export function NextMark({ next }: { next: SalesNextAction }) {
  const label = NEXT_LABEL[next];
  return label && next !== 'closed' ? <span className="sales-next" data-next={next}>{label}</span> : null;
}

/** A thin bar showing how far along the pipeline the lead is. */
export function StageBar({ stage, label }: { stage: SalesStage; label: string }) {
  const at = stageStep(stage);
  return (
    <span className="col" style={{ gap: 4, minWidth: 90 }}>
      <span style={{ fontSize: 13 }}>{label}</span>
      <span className="sales-stage-bar" aria-hidden>
        {PIPELINE.map((s, i) => <span key={s} data-on={at >= i ? 'true' : 'false'} />)}
      </span>
    </span>
  );
}
