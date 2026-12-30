import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { isPublicPath } from '../public-paths';

const app = readFileSync(resolve(__dirname, '../../App.tsx'), 'utf8');

/** The <Route path="..."> values inside App.tsx's public branch. */
function publicBranchPaths(): string[] {
  const start = app.indexOf('if (isPublic) {');
  expect(start).toBeGreaterThan(-1);
  const end = app.indexOf('</Routes>', start);
  expect(end).toBeGreaterThan(start);
  return [...app.slice(start, end).matchAll(/<Route\s+path="([^"]+)"/g)].map((m) => m[1]!);
}

describe('public pages (lib/public-paths.ts)', () => {
  it('App.tsx uses the shared list', () => {
    expect(app).toContain('const isPublic = isPublicPath(location.pathname);');
  });

  it('every route in the public branch opens without signing in', () => {
    const paths = publicBranchPaths().filter((p) => p !== '*');
    expect(paths.length).toBeGreaterThan(10);
    for (const p of paths) {
      const sample = p.replace(/:[^/]+/g, 'tok123').replace(/\/\*$/, '/x');
      expect(isPublicPath(sample), `${p} is routed as public but not listed in isPublicPath`).toBe(true);
    }
  });

  it('a co-counsel handover link opens without signing in (fix 2026-12-30)', () => {
    expect(publicBranchPaths()).toContain('/co-counsel/accept/:token');
    expect(isPublicPath('/co-counsel/accept/0123456789abcdef0123456789abcdef')).toBe(true);
  });

  it('the share link still opens without signing in', () => {
    expect(isPublicPath('/s')).toBe(true);
  });

  it('signed-in pages stay behind sign-in', () => {
    for (const p of ['/app/dashboard', '/app/co-counsel', '/app/co-counsel/abc', '/co-counsel', '/co-counsel/accept', '/sales', '/admin', '/onboarding', '/finish-profile', '/app/court', '/app/notes']) {
      expect(isPublicPath(p), p).toBe(false);
    }
  });
});
