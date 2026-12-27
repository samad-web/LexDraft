import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

// The Android and iPhone apps never offer web push (owner 2026-12-27): on the
// iPhone app the prompt would have said "Add DifAi to your Home Screen".
const env = vi.hoisted(() => ({ native: false }));
vi.mock('@capacitor/core', async (orig) => {
  const real = await orig<typeof import('@capacitor/core')>();
  return { ...real, Capacitor: { ...real.Capacitor, isNativePlatform: () => env.native, getPlatform: () => (env.native ? 'ios' : 'web') } };
});

import { NotifyPrompt } from '../../components/NotifyPrompt';

afterEach(() => { env.native = false; });

describe('web push prompt', () => {
  it('website: the bell-panel row is offered', () => {
    expect(renderToStaticMarkup(<NotifyPrompt variant="row" />)).not.toBe('');
  });
  it('native app: nothing, from the first render', () => {
    env.native = true;
    expect(renderToStaticMarkup(<NotifyPrompt variant="row" />)).toBe('');
    expect(renderToStaticMarkup(<NotifyPrompt variant="banner" />)).toBe('');
  });
});
