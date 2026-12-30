/** Nurture v2 (2026-12-29): WhatsApp set-up tips consent. Settings switch
 *  reads GET /me/dpdp/consents, writes POST /me/dpdp/consent
 *  {consentType:'whatsapp_updates', consentVersion:'v2', granted}; optimistic
 *  with rollback + toast. API mocked. */
import { renderToStaticMarkup } from 'react-dom/server';
import { MutationObserver, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ConsentRecord } from '@/hooks/useDpdp';

const apiMock = vi.hoisted(() => ({ post: vi.fn(), get: vi.fn() }));
vi.mock('@/lib/api', () => ({ api: apiMock, apiClient: {} }));
vi.mock('@/store/ui', () => ({ useUIStore: (sel: (s: { showToast: () => void }) => unknown) => sel({ showToast: () => undefined }) }));

import {
  WHATSAPP_TIPS_TEXT,
  WHATSAPP_TIPS_TOAST,
  whatsAppTipsMutationOptions,
  whatsAppTipsOn,
} from '../useWhatsAppTips';
import { CONSENTS_KEY } from '../useDpdp';
import { WhatsAppTipsSetting } from '@/components/WhatsAppTipsSetting';

const rec = (over: Partial<ConsentRecord>): ConsentRecord => ({
  id: Math.random().toString(36).slice(2),
  userId: 'u1',
  firmId: null,
  consentType: 'whatsapp_updates',
  consentVersion: 'v1',
  granted: true,
  ip: null,
  userAgent: null,
  createdAt: '2026-12-29T10:00:00.000Z',
  ...over,
});

const terms = rec({ id: 'terms', consentType: 'terms', granted: true, createdAt: '2026-12-20T10:00:00.000Z' });

describe('whatsAppTipsOn', () => {
  it('is off with no whatsapp_updates record (other consents do not count)', () => {
    expect(whatsAppTipsOn(undefined)).toBe(false);
    expect(whatsAppTipsOn([])).toBe(false);
    expect(whatsAppTipsOn([terms])).toBe(false);
  });
  it('follows the newest whatsapp_updates record, whatever the list order', () => {
    const on = rec({ granted: true, createdAt: '2026-12-28T10:00:00.000Z' });
    const off = rec({ granted: false, createdAt: '2026-12-29T10:00:00.000Z' });
    expect(whatsAppTipsOn([off, on, terms])).toBe(false);
    expect(whatsAppTipsOn([on, off])).toBe(false);
    expect(whatsAppTipsOn([rec({ granted: false, createdAt: '2026-12-01T00:00:00Z' }), on])).toBe(true);
  });
});

describe('whatsAppTipsMutationOptions', () => {
  let qc: QueryClient;
  const notify = vi.fn();
  const run = (granted: boolean) => new MutationObserver(qc, whatsAppTipsMutationOptions(qc, notify)).mutate(granted);

  beforeEach(() => {
    qc = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
    qc.setQueryData(CONSENTS_KEY, { items: [terms] });
    notify.mockReset();
    apiMock.post.mockReset();
  });

  it('posts the exact consent body', async () => {
    apiMock.post.mockResolvedValue(rec({ granted: true }));
    await run(true);
    expect(apiMock.post).toHaveBeenCalledWith('/me/dpdp/consent', {
      consentType: 'whatsapp_updates',
      consentVersion: 'v2',
      granted: true,
    });
    apiMock.post.mockResolvedValue(rec({ granted: false }));
    await run(false);
    expect(apiMock.post).toHaveBeenLastCalledWith('/me/dpdp/consent', {
      consentType: 'whatsapp_updates',
      consentVersion: 'v2',
      granted: false,
    });
  });

  it('flips the cached state before the server answers, then toasts success', async () => {
    let resolve!: (r: ConsentRecord) => void;
    apiMock.post.mockReturnValue(new Promise<ConsentRecord>((r) => { resolve = r; }));
    const done = run(true);
    await vi.waitFor(() => expect(apiMock.post).toHaveBeenCalled());
    const mid = qc.getQueryData<{ items: ConsentRecord[] }>(CONSENTS_KEY)!;
    expect(whatsAppTipsOn(mid.items)).toBe(true);
    expect(mid.items[0]!.id).toMatch(/^optimistic-whatsapp-/);
    expect(mid.items).toContainEqual(terms);
    expect(notify).not.toHaveBeenCalled();
    resolve(rec({ granted: true }));
    await done;
    expect(notify).toHaveBeenCalledWith({ type: 'sage', text: WHATSAPP_TIPS_TOAST.on });
  });

  it('toasts "off" after turning it off', async () => {
    apiMock.post.mockResolvedValue(rec({ granted: false }));
    await run(false);
    expect(notify).toHaveBeenCalledWith({ type: 'sage', text: WHATSAPP_TIPS_TOAST.off });
  });

  it('rolls back to the server state and shows an error toast when saving fails', async () => {
    const before = rec({ id: 'was-on', granted: true, createdAt: '2026-12-28T00:00:00Z' });
    qc.setQueryData(CONSENTS_KEY, { items: [before, terms] });
    apiMock.post.mockRejectedValue(new Error('network'));
    await expect(run(false)).rejects.toThrow('network');
    const after = qc.getQueryData<{ items: ConsentRecord[] }>(CONSENTS_KEY)!;
    expect(after.items).toEqual([before, terms]);
    expect(whatsAppTipsOn(after.items)).toBe(true);
    expect(notify).toHaveBeenCalledTimes(1);
    expect(notify).toHaveBeenCalledWith({ type: 'vermillion', text: WHATSAPP_TIPS_TOAST.failed });
  });

  it('works when the consents list was never loaded', async () => {
    qc.removeQueries({ queryKey: CONSENTS_KEY });
    apiMock.post.mockRejectedValue(new Error('down'));
    await expect(run(true)).rejects.toThrow();
    const after = qc.getQueryData<{ items: ConsentRecord[] }>(CONSENTS_KEY);
    expect(whatsAppTipsOn(after?.items)).toBe(false);
  });

  it('refetches the consent list after success and after failure', async () => {
    const spy = vi.spyOn(qc, 'invalidateQueries');
    apiMock.post.mockResolvedValue(rec({}));
    await run(true);
    apiMock.post.mockRejectedValue(new Error('x'));
    await run(false).catch(() => undefined);
    expect(spy.mock.calls.filter(([f]) => JSON.stringify(f?.queryKey) === JSON.stringify(CONSENTS_KEY))).toHaveLength(2);
  });
});

describe('Settings switch (WhatsAppTipsSetting)', () => {
  const render = (items?: ConsentRecord[]) => {
    const qc = new QueryClient();
    if (items) qc.setQueryData(CONSENTS_KEY, { items });
    return renderToStaticMarkup(
      <QueryClientProvider client={qc}><WhatsAppTipsSetting /></QueryClientProvider>,
    );
  };

  it('shows the exact consent text and an off switch with no record', () => {
    const html = render([terms]);
    expect(html).toContain(WHATSAPP_TIPS_TEXT);
    expect(WHATSAPP_TIPS_TEXT).toBe(
      'Send me DifAi set-up tips, short practice tips and occasional news about DifAi features and plans on WhatsApp at my number (at most 1 a day and 3 a week). I can reply STOP at any time.',
    );
    expect(html).toMatch(/role="switch" aria-checked="false"/);
    expect(html).toContain('WhatsApp tips are off');
    expect(html).toContain('Turn on WhatsApp tips');
  });

  it('shows on when the newest record is granted', () => {
    const html = render([rec({ granted: true })]);
    expect(html).toMatch(/role="switch" aria-checked="true"/);
    expect(html).toContain('WhatsApp tips are on');
    expect(html).toContain('Turn off WhatsApp tips');
  });

  it('is disabled while the choice is loading', () => {
    apiMock.get.mockReturnValue(new Promise(() => undefined));
    const html = render();
    expect(html).toContain('Loading your choice');
    expect(html).toMatch(/<button[^>]*role="switch"[^>]*disabled=""/);
  });
});
