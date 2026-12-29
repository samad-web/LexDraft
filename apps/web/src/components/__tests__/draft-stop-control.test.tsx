import { createElement, isValidElement, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/api', () => ({ api: { get: vi.fn(), post: vi.fn() }, apiClient: { defaults: {} } }));

import { DraftStopControl, STOPPED_EMPTY_NOTE, STOPPED_NOTE, type DraftStopStream } from '../DraftStopControl';
import { stopRun, type StreamRun } from '@/hooks/useDrafting';

// The Stop button (2026-12-29): a deliberate stop is cancelled on the server
// first (not carried on in the background), then the connection is dropped;
// only the words already shown are charged.

const base: DraftStopStream = { isStreaming: false, text: '', stop: async () => undefined };
const html = (s: Partial<DraftStopStream>) =>
  renderToStaticMarkup(createElement(DraftStopControl, { stream: { ...base, ...s } }));

describe('DraftStopControl', () => {
  it('offers Stop while a draft streams', () => {
    const out = html({ isStreaming: true, text: 'IN THE COURT OF' });
    expect(out).toContain('>Stop<');
    expect(out).not.toContain('disabled');
  });

  it('shows "Stopping…" and is disabled while the cancel is on its way', () => {
    const out = html({ isStreaming: true, stopping: true });
    expect(out).toContain('Stopping…');
    expect(out).toContain('disabled');
  });

  it('calls stop() when pressed', () => {
    const stop = vi.fn(async () => undefined);
    const el = DraftStopControl({ stream: { ...base, isStreaming: true, stop } }) as ReactElement<{ onClick: () => void }>;
    expect(isValidElement(el)).toBe(true);
    el.props.onClick();
    expect(stop).toHaveBeenCalledTimes(1);
  });

  it('after a stop, keeps the partial text and says only that was charged', () => {
    const out = html({ stopped: true, text: 'IN THE COURT OF THE' });
    expect(out).toContain(STOPPED_NOTE);
    expect(out).toContain('role="status"');
    expect(out).not.toContain('<button');
  });

  it('a stop before any text came back says so', () => {
    expect(html({ stopped: true, text: '  ' })).toContain(STOPPED_EMPTY_NOTE);
  });

  it('shows nothing for a finished or idle draft', () => {
    expect(html({})).toBe('');
    expect(html({ text: 'A whole draft' })).toBe('');
  });
});

describe('stopRun', () => {
  const newRun = (): StreamRun => ({ id: 'run-1', controller: new AbortController() });

  it('cancels on the server first, then drops the connection', async () => {
    const run = newRun();
    const order: string[] = [];
    run.controller.signal.addEventListener('abort', () => order.push('abort'));
    await stopRun(run, async (id) => { order.push(`cancel:${id}`); });
    expect(order).toEqual(['cancel:run-1', 'abort']);
  });

  it('still drops the connection when the cancel fails (offline)', async () => {
    const run = newRun();
    await stopRun(run, async () => { throw new Error('offline'); });
    expect(run.controller.signal.aborted).toBe(true);
  });

  it('does not wait forever for a slow cancel', async () => {
    const run = newRun();
    const t0 = Date.now();
    await stopRun(run, () => new Promise(() => undefined), 30);
    expect(run.controller.signal.aborted).toBe(true);
    expect(Date.now() - t0).toBeLessThan(2000);
  });

  it('the connection stays open until the cancel has answered', async () => {
    const run = newRun();
    let answer!: () => void;
    const p = stopRun(run, () => new Promise<void>((r) => { answer = r; }), 5000);
    await Promise.resolve();
    expect(run.controller.signal.aborted).toBe(false);
    answer();
    await p;
    expect(run.controller.signal.aborted).toBe(true);
  });
});
