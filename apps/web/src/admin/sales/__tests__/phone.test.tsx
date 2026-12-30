/** Super-admin on phones (phone check 2026-12-30): pipeline default view, action panel scroll, tap areas. */
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SalesLeadRow, SalesTask } from '@lexdraft/types';
import { card, meta } from './fixtures';

vi.mock('@/store/ui', () => ({ useUIStore: (sel: (s: { showToast: () => void }) => unknown) => sel({ showToast: () => undefined }) }));
vi.mock('@/components/ConfirmDialog', () => ({ useConfirm: () => async () => false }));

import { PIPELINE_LIST_BELOW, PIPELINE_VIEW_KEY, pipelineOpensAsList, readPipelineView } from '../lead-bits';
import { TaskItem, revealPanel } from '../../views/sales/LeadPanel';
import { InternalToggle, LeadTable } from '../../views/sales/SalesLeadsView';

const render = (ui: ReactNode) => renderToStaticMarkup(
  <QueryClientProvider client={new QueryClient()}><MemoryRouter>{ui}</MemoryRouter></QueryClientProvider>,
);

describe('pipeline opens as the list on a phone', () => {
  it('under 600 px with no saved choice, or with List saved', () => {
    expect(PIPELINE_LIST_BELOW).toBe(600);
    expect(pipelineOpensAsList(390, null)).toBe(true);
    expect(pipelineOpensAsList(599, null)).toBe(true);
    expect(pipelineOpensAsList(390, 'list')).toBe(true);
  });
  it('keeps the board when Board was picked, and on wider screens', () => {
    expect(pipelineOpensAsList(390, 'board')).toBe(false);
    expect(pipelineOpensAsList(600, null)).toBe(false);
    expect(pipelineOpensAsList(1280, null)).toBe(false);
    expect(pipelineOpensAsList(1440, 'list')).toBe(false);
  });
  it('reads the saved choice, ignoring anything else', () => {
    const store = new Map<string, string>();
    vi.stubGlobal('window', { localStorage: { getItem: (k: string) => store.get(k) ?? null } });
    try {
      expect(readPipelineView()).toBeNull();
      store.set(PIPELINE_VIEW_KEY, 'board');
      expect(readPipelineView()).toBe('board');
      store.set(PIPELINE_VIEW_KEY, 'list');
      expect(readPipelineView()).toBe('list');
      store.set(PIPELINE_VIEW_KEY, 'grid');
      expect(readPipelineView()).toBeNull();
    } finally { vi.unstubAllGlobals(); }
  });
  it('a blocked localStorage counts as no choice', () => {
    vi.stubGlobal('window', { get localStorage() { throw new Error('blocked'); } });
    try { expect(readPipelineView()).toBeNull(); } finally { vi.unstubAllGlobals(); }
  });
});

describe('an opened lead action scrolls into view', () => {
  afterEach(() => vi.unstubAllGlobals());
  const el = () => ({ scrollIntoView: vi.fn() }) as unknown as HTMLElement & { scrollIntoView: ReturnType<typeof vi.fn> };
  it('smoothly, to the nearest edge', () => {
    vi.stubGlobal('window', { matchMedia: () => ({ matches: false }) });
    const e = el();
    revealPanel(e);
    expect(e.scrollIntoView).toHaveBeenCalledWith({ block: 'nearest', behavior: 'smooth' });
  });
  it('without animation when reduced motion is asked for', () => {
    vi.stubGlobal('window', { matchMedia: (q: string) => ({ matches: q === '(prefers-reduced-motion: reduce)' }) });
    const e = el();
    revealPanel(e);
    expect(e.scrollIntoView).toHaveBeenCalledWith({ block: 'nearest', behavior: 'auto' });
  });
  it('does nothing without a panel', () => {
    expect(() => revealPanel(null)).not.toThrow();
  });
});

describe('phone cards and tap areas', () => {
  const task: SalesTask = { id: 't', leadId: '1', leadName: 'Lead 1', leadPhone: '+919876543210', assignedToId: null, title: 'Call back',
    dueAt: '2026-12-29T04:00:00Z', priority: 'NORMAL', done: false, createdAt: '2026-12-29T04:00:00Z', kind: 'TASK', message: null, flowName: null, flowWaiting: false } as SalesTask;

  it('the task checkbox sits in a label that gives it a bigger tap area', () => {
    const html = render(<ul><TaskItem task={task} /></ul>);
    expect(html).toMatch(/<label class="acc-check-hit"><input type="checkbox"[^>]*aria-label="Done: Call back"/);
  });

  it('"Show" for hidden internal leads carries the tap-target class', () => {
    expect(render(<InternalToggle hidden={2} shown={false} onChange={() => undefined} />)).toContain('class="sales-link-btn"');
  });

  it('came from and the lead type are one cell value of two lines; the name is a tap target', () => {
    const row: SalesLeadRow = { ...card('1', 'CONTACTED'), phone: '+919876543210', email: null, messageOptIn: true, lastInboundAt: null,
      createdAt: '2026-12-28T00:00:00Z', next: 'later', channel: 'organic_search' } as SalesLeadRow;
    const m = { ...meta, channels: [{ key: 'organic_search' as const, label: 'Organic search' }] };
    const html = render(<LeadTable rows={[row]} meta={m} onOpen={() => undefined} />);
    expect(html).toMatch(/<td class="sales-leads-from">(<!-- -->)?<div class="sales-leads-from-cell"><div[^>]*>Organic search<\/div><div class="muted"/);
    expect(html).toContain('btn btn-ghost sales-lead-name');
  });
});
