// The offence knowledge base feeds drafting (bail grounds, triable-by). Its classifications
// must match the First Schedule to the BNSS, which the public section pages extract from the
// Gazette (apps/web/seo/statutes/bns.json). Found 2026-12-01: 75(2), 117(2), 137(2), 340(2),
// 351(2) and 336 disagreed with the Gazette; this test keeps them from drifting again.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import kb from '../../data/offence-kb.json';

type Row = { section: string; cognizable: string; bailable: string };
const gazette = JSON.parse(
  readFileSync(resolve(__dirname, '../../../../web/seo/statutes/bns.json'), 'utf8'),
) as { sections: Array<{ n: number; schedule: Row[] }> };

// "Cognizable if information is given by ..." (s.85) / "(only on the complaint of the
// victim)" (s.67) are cognizable with a condition: "cognizable" or "conditional" both fit.
const QUALIFIED = 'cognizable-qualified';
const norm = (v: string) =>
  /^According as/i.test(v) ? 'conditional' : /^Cognizable (if|\()/i.test(v) ? QUALIFIED : v.toLowerCase().replace(/\.$/, '');
const same = (kbVal: string, row: string) =>
  kbVal === row || (row === QUALIFIED && (kbVal === 'cognizable' || kbVal === 'conditional'));
const base = (s: string) => Number(/^\d+/.exec(s)![0]);
const compact = (s: string) => s.replace(/\s+/g, '');

const entries = kb.entries.filter((e) => e.law === 'BNS');

describe('offence-kb matches the Gazette First Schedule', () => {
  it('covers the BNS entries', () => expect(entries.length).toBeGreaterThan(30));

  for (const e of entries) {
    const rows = gazette.sections[base(e.section) - 1]?.schedule ?? [];
    if (!rows.length) continue; // definitional section (e.g. 100): no Schedule row
    // The exact sub-section when the Schedule lists it, else every row of the section.
    const exact = rows.filter((r) => compact(r.section) === compact(e.section));
    const cands = exact.length ? exact : rows;
    for (const field of ['cognizable', 'bailable'] as const) {
      const want = e[field];
      it(`${e.id}: ${field} "${want}" agrees with the Schedule`, () => {
        const vals = [...new Set(cands.map((r) => norm(r[field])))];
        if (want === 'conditional') {
          // "conditional" is right only when the Schedule rows differ or are themselves conditional
          expect(vals.length > 1 || vals.some((v) => v === 'conditional' || v === QUALIFIED)).toBe(true);
        } else {
          // The first row is the main offence; later rows are variants (a second conviction,
          // value under Rs 5,000, ...). The KB describes the main offence.
          const main = cands[0]!;
          expect(same(want, norm(main[field])), `Schedule ${main.section}: ${main[field]}`).toBe(true);
        }
      });
    }
  }
});
