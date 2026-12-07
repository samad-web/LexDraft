import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

// Security (2026-12-07): the live site served /assets/*.js.map with the full
// front-end source. Builds must not emit source maps.
describe('build config', () => {
  it('emits no source maps in any build mode', () => {
    const cfg = readFileSync(resolve(__dirname, '../../../vite.config.ts'), 'utf8');
    expect(cfg).toMatch(/\bsourcemap:\s*false\b/);
    expect(cfg).not.toMatch(/\bsourcemap:\s*(true|'hidden'|"hidden"|'inline'|"inline"|mode\b)/);
  });
});
