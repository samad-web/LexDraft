import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { LEGAL_EFFECTIVE, LEGAL_VERSION } from '@/lib/legal';
import { LEGAL_SOURCES, legalSourceHash } from '../../../scripts/legal-pdf-sources.mjs';

// The PDF of /legal (public/legal/ for the website, apps/api/assets/legal/ for
// emails) is printed by scripts/build-legal-pdf.mjs. It must be rebuilt
// whenever the legal text changes.

const ROOT = resolve(__dirname, '../../../../..');
const meta = JSON.parse(readFileSync(resolve(ROOT, 'apps/api/assets/legal/legal-pdf.json'), 'utf8')) as {
  version: string; effective: string; sourceHash: string; generatedAt: string;
};

describe('Terms + Privacy PDF', () => {
  it('was built from the current legal text', () => {
    expect(LEGAL_SOURCES).toEqual(expect.arrayContaining(['apps/web/src/lib/legal.ts', 'apps/web/src/views/LegalView.tsx']));
    if (legalSourceHash(ROOT) !== meta.sourceHash) {
      throw new Error('Legal text changed: run node apps/web/scripts/build-legal-pdf.mjs');
    }
  });

  it('carries the current version and effective date', () => {
    expect(meta.version).toBe(LEGAL_VERSION);
    expect(meta.effective).toBe(LEGAL_EFFECTIVE);
    expect(Number.isNaN(Date.parse(meta.generatedAt))).toBe(false);
  });

  it('the website and the API ship the same PDF', () => {
    const web = readFileSync(resolve(ROOT, 'apps/web/public/legal/DifAi-Terms-and-Privacy.pdf'));
    const api = readFileSync(resolve(ROOT, 'apps/api/assets/legal/DifAi-Terms-and-Privacy.pdf'));
    expect(web.subarray(0, 5).toString()).toBe('%PDF-');
    expect(web.equals(api)).toBe(true);
  });
});
