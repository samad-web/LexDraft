// handwritten-notes: pad helpers.
import { describe, expect, it, vi } from 'vitest';

vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: () => false, isPluginAvailable: () => false } }));
vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => undefined, removeItem: () => undefined });

import { blobToBase64, fitWithin, pictureName, unclearNote } from '../handwriting';
import { CREDIT_COSTS } from '../credit-costs';

describe('handwriting helpers', () => {
  it('scales big photos down to 2000 px on the long side, never up', () => {
    expect(fitWithin(4000, 3000)).toEqual({ w: 2000, h: 1500 });
    expect(fitWithin(800, 600)).toEqual({ w: 800, h: 600 });
  });
  it('names saved pages by date and time, numbered when several', () => {
    const d = new Date(2026, 11, 29, 10, 5);
    expect(pictureName(d, 0, 1)).toBe('Handwritten note 29-12-2026 10.05.png');
    expect(pictureName(d, 1, 3)).toBe('Handwritten note 29-12-2026 10.05 (2).png');
    expect(pictureName(d, 0, 1, 'image/jpeg')).toBe('Handwritten note 29-12-2026 10.05.jpg'); // a photo
  });
  it('explains [unclear] marks, nothing when there are none', () => {
    expect(unclearNote(0)).toBe('');
    expect(unclearNote(1)).toMatch(/^1 place is marked \[unclear\]/);
    expect(unclearNote(3)).toMatch(/^3 places are marked/);
  });
  it('encodes page bytes as base64', async () => {
    expect(await blobToBase64(new Blob([new Uint8Array([104, 105])]))).toBe('aGk=');
  });
  it('costs half a credit a page', () => {
    expect(CREDIT_COSTS.handwriting_read).toBe(0.5);
  });
});
