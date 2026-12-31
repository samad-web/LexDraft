import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

// iPhone check 2026-12-30: Court Fee amount box cut off ("5,00,00("), the
// estimate note dropped under its flag, Bare Acts headings ran off screen.
const read = (p: string) => readFileSync(resolve(__dirname, '..', p), 'utf8');

describe('phone rows', () => {
  const calc = read('CalculatorsView.tsx');
  it('calculator line wraps; the amount box keeps at least 120 px; the total no longer reserves 96 px', () => {
    expect(calc).toMatch(/className="row calc-line-inputs" style=\{\{ gap: 8, alignItems: 'center', flexWrap: 'wrap' \}\}/);
    expect(calc).toMatch(/flex: '1 1 120px', minWidth: 120/);
    expect(calc).not.toMatch(/minWidth: 96, textAlign: 'right'/);
  });
  it('calculator line label gets its own line on a phone, delete stays at the right', () => {
    expect(calc).toMatch(/className="row calc-line-head" style=\{\{ gap: 8, alignItems: 'center', flexWrap: 'wrap' \}\}>\s*\n\s*<div style=\{\{ flex: '1 1 220px', minWidth: 0 \}\}>/);
    expect(calc).toMatch(/title="Remove line"\s*\n\s*style=\{\{ marginLeft: 'auto' \}\}/);
  });
  it('estimate note shrinks beside its flag', () => {
    expect(calc).toMatch(/lineHeight: 1\.5, flex: '1 1 0', minWidth: 0 \}\}>\s*\n\s*Indicative estimate/);
  });
  it('bare act rows wrap long headings', () => {
    const bare = read('BareActsView.tsx');
    expect(bare).toMatch(/height: 'auto', minHeight: 44, padding: '10px 12px', whiteSpace: 'normal'/);
    expect(bare).toMatch(/style=\{BARE_ROW\}/);
  });
});
