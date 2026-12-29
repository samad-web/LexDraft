/** Owner 2026-12-03: the five parked pages open for every account; only an
 *  account the server marks `comingSoon` (Ananth's firm) gets the parked page. */
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({ user: null as null | { comingSoon?: boolean } }));
vi.mock('@/store/auth', () => ({ useAuthStore: (sel: (s: typeof state) => unknown) => sel(state) }));

import { ComingSoon } from '../ComingSoon';

const render = () => renderToStaticMarkup(
  <MemoryRouter><ComingSoon feature="eFiling"><p>REAL EFILING PAGE</p></ComingSoon></MemoryRouter>,
);

describe('ComingSoon wrapper', () => {
  it('a normal account gets the real page', () => {
    state.user = {};
    const html = render();
    expect(html).toContain('REAL EFILING PAGE');
    expect(html).not.toContain('coming soon');
  });
  it('an account marked comingSoon gets the parked page, not the feature', () => {
    state.user = { comingSoon: true };
    const html = render();
    expect(html).toContain('eFiling is coming soon');
    expect(html).not.toContain('REAL EFILING PAGE');
  });
  it('always prop shows coming soon regardless of user flag', () => {
    state.user = {};
    const html = renderToStaticMarkup(
      <MemoryRouter><ComingSoon feature="Matter Intelligence" always><p>REAL PAGE</p></ComingSoon></MemoryRouter>,
    );
    expect(html).toContain('Matter Intelligence is coming soon');
    expect(html).not.toContain('REAL PAGE');
  });
});
