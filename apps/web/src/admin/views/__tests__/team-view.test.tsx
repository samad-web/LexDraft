/** admin-v3-team.md (B1): Team page lists superadmins; Remove is off for
 *  yourself and for the last superadmin; no colour beyond black and white. */
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { AdminTeamMember } from '@lexdraft/types';

const state = vi.hoisted(() => ({
  team: [] as AdminTeamMember[],
  user: { id: 'me' },
}));
vi.mock('@/store/auth', () => ({ useAuthStore: (sel: (s: { user: { id: string } }) => unknown) => sel({ user: state.user }) }));
vi.mock('@/store/ui', () => ({ useUIStore: (sel: (s: { showToast: () => void }) => unknown) => sel({ showToast: () => undefined }) }));
vi.mock('@/components/ConfirmDialog', () => ({ useConfirm: () => async () => false }));
vi.mock('../../queries', () => ({
  useTeam: () => ({ data: state.team, isLoading: false, isError: false, error: null, refetch: () => undefined }),
  useRevokeSuperadmin: () => ({ mutate: () => undefined, isPending: false }),
  useGrantSuperadmin: () => ({ mutate: () => undefined, isPending: false, isError: false, reset: () => undefined }),
}));

import { TeamView } from '../TeamView';

const member = (id: string, name: string, mfa = false): AdminTeamMember => ({
  id, name, email: `${id}@difai.test`, createdAt: '2026-10-27T00:00:00Z', lastSeenAt: null, mfaEnrolled: mfa,
});
const removeButtons = (html: string) => [...html.matchAll(/<button[^>]*>Remove<\/button>/g)].map((m) => m[0]);

describe('B1 TeamView', () => {
  it('lists every superadmin with login id, MFA state and a "You" tag', () => {
    state.team = [member('me', 'Owner', true), member('b', 'Second Admin')];
    const html = renderToStaticMarkup(<TeamView />);
    expect(html).toContain('Admin team · 2');
    expect(html).toContain('b@difai.test');
    expect(html).toContain('>You<');
    expect(html).toContain('<strong>Off</strong>');
  });

  it('Remove is disabled for yourself, enabled for another admin', () => {
    state.team = [member('me', 'Owner'), member('b', 'Second Admin')];
    const [mine, theirs] = removeButtons(renderToStaticMarkup(<TeamView />));
    expect(mine).toContain('disabled');
    expect(theirs).not.toContain('disabled');
  });

  it('Remove is disabled when only one superadmin is left', () => {
    state.team = [member('x', 'Only Admin')];
    const [only] = removeButtons(renderToStaticMarkup(<TeamView />));
    expect(only).toContain('disabled');
  });

  it('uses no colour tokens (black and white only)', () => {
    state.team = [member('me', 'Owner'), member('b', 'Second Admin')];
    expect(renderToStaticMarkup(<TeamView />)).not.toMatch(/--danger|vermillion|#[0-9a-f]{3,6}\b/i);
  });
});
