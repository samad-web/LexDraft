// court-mode-app-install: the Android app runs at https://localhost but must
// call the live API and hand out live links.
import { describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ native: false }));
vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: () => h.native } }));
vi.stubGlobal('window', { location: { origin: 'https://localhost' } });

import { apiBase, LIVE_ORIGIN, publicOrigin } from '../origin';

describe('court-mode-app-install: origins', () => {
  it('app: API and shared links use the live site, never localhost', () => {
    h.native = true;
    expect(apiBase()).toBe(import.meta.env.VITE_API_URL || LIVE_ORIGIN);
    expect(publicOrigin()).toBe('https://difai.sirahdigital.in');
  });

  it('website: links use the page origin; API is same-origin', () => {
    h.native = false;
    (window as unknown as { location: { origin: string } }).location.origin = 'https://difai.sirahdigital.in';
    expect(publicOrigin()).toBe('https://difai.sirahdigital.in');
    expect(apiBase()).toBe(import.meta.env.VITE_API_URL || '');
  });
});
