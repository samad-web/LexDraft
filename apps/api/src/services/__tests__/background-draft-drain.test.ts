// Background drafts survive a deploy where they can (2026-12-29): on SIGTERM
// the API takes no new drafts and waits up to a minute for running ones.
import { describe, expect, it, vi } from 'vitest';

vi.mock('../drafts.service', () => ({ draftsService: {} }));
vi.mock('../notifications.service', () => ({ notificationsStore: {} }));
vi.mock('../credit.service', () => ({ creditService: {} }));

import { backgroundDrafts, ServerRestartingError } from '../background-draft.service';
import type { ClientWatch } from '../../lib/client-watch';

const here: ClientWatch = { gone: () => false, onGone: () => undefined };
/** A client that has already left: the run takes a background slot. */
const left: ClientWatch = { gone: () => true, onGone: (fn) => fn() };
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// One module per test file: drain() closes it for good, so the order matters.
describe('backgroundDrafts.drain (shutdown)', () => {
  it('waits for running drafts (background and connected) to finish, then resolves with none dropped', async () => {
    const bg = backgroundDrafts.begin('u1', null, left);
    const fg = backgroundDrafts.begin('u2', null, here);
    expect(bg.background).toBe(true);
    expect(backgroundDrafts.live()).toBe(2);
    const t0 = Date.now();
    setTimeout(() => bg.end(), 60);
    setTimeout(() => fg.end(), 120);
    const dropped = await backgroundDrafts.drain(5_000);
    expect(dropped).toEqual([]);
    expect(Date.now() - t0).toBeGreaterThanOrEqual(100);
    expect(Date.now() - t0).toBeLessThan(2_000);
    expect(backgroundDrafts.live()).toBe(0);
  });

  it('once shutting down, a new draft is refused (503 server_restarting)', () => {
    let err: unknown;
    try { backgroundDrafts.begin('u1', null, here); } catch (e) { err = e; }
    expect(err).toBeInstanceOf(ServerRestartingError);
    expect(err).toMatchObject({ status: 503, code: 'server_restarting' });
  });

  it('a draft still running at the deadline is reported as dropped', async () => {
    // Started before the shutdown in real life; here the module is already
    // closing, so build the run state by hand through a fresh import.
    vi.resetModules();
    const fresh = await import('../background-draft.service');
    const stuck = fresh.backgroundDrafts.begin('u3', '7d8f0a52-0c4a-4a58-9b1e-111111111111', left);
    const t0 = Date.now();
    const dropped = await fresh.backgroundDrafts.drain(80);
    expect(Date.now() - t0).toBeGreaterThanOrEqual(70);
    expect(dropped).toHaveLength(1);
    expect(dropped[0]).toMatchObject({ userId: 'u3', runId: '7d8f0a52-0c4a-4a58-9b1e-111111111111', background: true });
    stuck.end();
    await sleep(0);
  });

  it('nothing running: resolves at once', async () => {
    vi.resetModules();
    const fresh = await import('../background-draft.service');
    const t0 = Date.now();
    expect(await fresh.backgroundDrafts.drain(5_000)).toEqual([]);
    expect(Date.now() - t0).toBeLessThan(100);
  });
});
