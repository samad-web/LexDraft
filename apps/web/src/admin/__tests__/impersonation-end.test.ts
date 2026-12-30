/** UX review round 4: ending act-as must reach the server with the admin's own token. */
import { describe, expect, it } from 'vitest';
import { endActAs } from '../ImpersonationBanner';

describe('endActAs', () => {
  it('restores the admin session before calling the server, so the end is audited', async () => {
    let token = 'act-as-token';
    const sentWith: string[] = [];
    await endActAs({
      targetUserId: 'u1',
      endLocal: () => { token = 'admin-token'; },
      callEnd: async () => { sentWith.push(token); },
    });
    expect(sentWith).toEqual(['admin-token']);
  });
  it('a failing server call does not throw (the browser session has ended already)', async () => {
    await expect(endActAs({ targetUserId: 'u1', endLocal: () => {}, callEnd: async () => { throw new Error('403'); } })).resolves.toBeUndefined();
  });
});
