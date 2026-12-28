/**
 * The only place sales stages are defined (build-docs/features/sales-pipeline.md).
 * Board, validation and automation conditions all import from here; the web
 * gets them from GET /admin/sales/meta.
 */
import type { SalesStage, SalesStageKind } from '@lexdraft/types';

export const STAGES: Record<SalesStage, { label: string; kind: SalesStageKind }> = {
  NEW: { label: 'New', kind: 'open' },
  CONTACTED: { label: 'Contacted', kind: 'open' },
  QUALIFIED: { label: 'Qualified', kind: 'open' },
  DEMO_BOOKED: { label: 'Demo booked', kind: 'open' },
  DEMO_DONE: { label: 'Demo done', kind: 'open' },
  PLAN_CHOSEN: { label: 'Plan chosen', kind: 'open' },
  WON: { label: 'Paid', kind: 'won' },
  LOST: { label: 'Lost', kind: 'lost' },
  DISQUALIFIED: { label: 'Disqualified', kind: 'hidden' }, // closed, and not a board column
};

export const STAGE_KEYS = Object.keys(STAGES) as [SalesStage, ...SalesStage[]];
export const BOARD_STAGES = STAGE_KEYS.filter((k) => STAGES[k].kind !== 'hidden');
export const CLOSED_STAGES = STAGE_KEYS.filter((k) => STAGES[k].kind !== 'open');

export const isStage = (s: string): s is SalesStage => Object.prototype.hasOwnProperty.call(STAGES, s);
export const stageLabel = (s: string) => (isStage(s) ? STAGES[s].label : s);

/** True when `to` is further along than `from`. Closed leads never move forward by themselves. */
export function isForward(from: string, to: SalesStage): boolean {
  const open = STAGE_KEYS.filter((k) => STAGES[k].kind === 'open' || k === 'WON');
  const i = open.indexOf(from as SalesStage);
  return i !== -1 && from !== 'WON' && open.indexOf(to) > i;
}

/** Monthly list price (Rs, before GST) of each paid plan: a lead's expected value. */
export const PLAN_VALUE: Record<string, number> = { advocate: 699, chambers: 1699, law_firm: 3699 };
