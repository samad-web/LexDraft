// court-mode-reference: every format opens online and offline; the phone keeps
// them all, fetching only what's missing, and the nightly case cleanup leaves them.
import 'fake-indexeddb/auto';
import { describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ offline: false }));
vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: () => false, isPluginAvailable: () => false } }));
vi.mock('@/lib/connectivity', () => ({ isOffline: () => h.offline }));
vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => undefined, removeItem: () => undefined });

import { getStore, cleanup } from '../court/store';
import { formatFiles, saveAllFormats, savedFormatsList } from '../court/formats';

const form = (id: string) => ({ id, title: `Form ${id}`, group: 'High Court', url: '', docLabel: 'X', preset: {} });
const files = (id: string) => ({ fileName: `Form ${id} (blank)`, docxBase64: `DOCX-${id}`, pdfBase64: btoa(`%PDF ${id}`) });

function api(list: string[]) {
  const calls: string[] = [];
  return {
    calls,
    get: vi.fn(async (p: string) => {
      calls.push(p);
      if (p === '/drafting/engine/library') return { lawe: list.map(form) };
      const id = decodeURIComponent(p.split('/')[4]!);
      if (id === 'needs-facts') throw Object.assign(new Error('needs_facts'), { response: { status: 409 } });
      return files(id);
    }) as never,
  };
}

describe('court-mode-reference: formats offline', () => {
  it('keeps every format on the phone; a second run fetches nothing; removed forms are dropped', async () => {
    const store = (await getStore())!;
    await store.clearAll();
    const a = api(['f1', 'f2', 'needs-facts']);
    expect(await saveAllFormats(store, a)).toBe(2);
    const b = api(['f1', 'f2', 'needs-facts']);
    await saveAllFormats(store, b);
    expect(b.calls.filter((c) => c.endsWith('/files') && !c.includes('needs-facts'))).toEqual([]);
    await saveAllFormats(store, api(['f1']));
    const ids = (await store.listBlobs()).map((x) => x.id).sort();
    expect(ids).toEqual(['format-docx:f1', 'format-pdf:f1']);
  });

  it('opens from the phone with no signal (Word + PDF), and the list too', async () => {
    const store = (await getStore())!;
    await store.clearAll();
    await saveAllFormats(store, api(['f1']));
    h.offline = true;
    const never = { get: vi.fn(async () => { throw new Error('no network'); }) } as never;
    const out = await formatFiles(form('f1'), never);
    expect(out.docxBase64).toBe('DOCX-f1');
    expect(await out.pdf.text()).toBe('%PDF f1');
    expect((await savedFormatsList())!.map((f) => f.id)).toEqual(['f1']);
    await expect(formatFiles(form('unsaved'), never)).rejects.toThrow('not on the phone yet');
    h.offline = false;
  });

  it('online, an unsaved format comes from the server’s shared copy and is kept for next time', async () => {
    const store = (await getStore())!;
    await store.clearAll();
    const a = api([]);
    await formatFiles(form('f9'), a);
    expect(a.calls).toEqual(['/drafting/engine/library/f9/files']);
    expect(await store.getBlob('format-pdf:f9')).not.toBeNull();
  });

  it('the nightly case cleanup never removes saved formats', async () => {
    const store = (await getStore())!;
    await store.clearAll();
    await saveAllFormats(store, api(['f1']));
    await store.put({ key: 'case-meta:old', kind: 'case-meta', caseId: 'old', value: { hearingDates: ['2026-01-01'] } });
    await cleanup(store, '2026-12-02');
    expect((await store.listBlobs()).map((x) => x.id).sort()).toEqual(['format-docx:f1', 'format-pdf:f1']);
  });
});
