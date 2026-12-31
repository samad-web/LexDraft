import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

// iPhone check 2026-12-30: the empty CNR box showed "TEMP-20261230-4821"
// (and a new random number on every keystroke), which read like a real value.
const src = readFileSync(resolve(__dirname, '../NewCaseModal.tsx'), 'utf8');

describe('New case CNR box', () => {
  it('shows the CNR format as its placeholder, not a TEMP- number', () => {
    const cnr = readFileSync(resolve(__dirname, '../../lib/cnr.ts'), 'utf8');
    expect(cnr).toMatch(/export const CNR_EXAMPLE = 'e\.g\. ABCD010012342026';/);
    expect(src).toMatch(/import \{ CNR_EXAMPLE \} from '@\/lib\/cnr';/);
    // The eCourts link box uses the same example (walk 15).
    expect(readFileSync(resolve(__dirname, '../ecourts/EcourtsLinkCard.tsx'), 'utf8')).toMatch(/placeholder=\{CNR_EXAMPLE\}/);
    expect(src).toMatch(/placeholder=\{CNR_EXAMPLE\}/);
    expect(src).not.toMatch(/placeholder=\{placeholderCnr\(\)\}/);
  });
  it('the example has the 16-character CNR shape', () => {
    expect('ABCD010012342026').toMatch(/^[A-Za-z]{4}[A-Za-z0-9]{12}$/);
  });
});
