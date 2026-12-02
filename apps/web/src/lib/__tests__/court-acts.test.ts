// court-mode-reference: bare acts and old → new numbers work offline, with the
// real Act text that ships with the app.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { oldToNew, searchSections, type Act } from '../court/acts';

const root = path.resolve(__dirname, '../../..');
const read = <T>(p: string): T => JSON.parse(readFileSync(path.join(root, p), 'utf8')) as T;
const BNS = read<Act>('seo/statutes/bns.json');
const BNSS = read<Act>('seo/statutes/bnss.json');
const BSA = read<Act>('seo/statutes/bsa.json');
const MAP = read<Parameters<typeof oldToNew>[1]>('../api/src/data/sanhita-map.json');
const acts = { BNS, BNSS, BSA };

describe('court-mode-reference: sections', () => {
  it('BNS 103 opens by number (murder)', () => {
    const [s] = searchSections(BNS.sections, '103');
    expect(String(s!.n)).toBe('103');
    expect(s!.heading.toLowerCase()).toContain('murder');
    expect(s!.text.length).toBeGreaterThan(50);
  });

  it('"cheating" lists BNS 318, with heading matches first', () => {
    const r = searchSections(BNS.sections, 'cheating');
    expect(r.some((s) => String(s.n) === '318')).toBe(true);
    expect(r[0]!.heading.toLowerCase()).toContain('cheating');
  });

  it('empty search lists every section; nonsense finds none', () => {
    expect(searchSections(BNS.sections, '')).toHaveLength(BNS.sections.length);
    expect(searchSections(BNS.sections, 'zzqxw')).toHaveLength(0);
  });
});

describe('court-mode-reference: old → new numbers', () => {
  it('IPC 420 → BNS 318(4)', () => {
    const r = oldToNew(acts, MAP, 'IPC', '420');
    expect(r.map((x) => `${x.newAct} ${x.newSection}`)).toContain('BNS 318(4)');
  });

  it('CrPC 438 (anticipatory bail) → BNSS 482', () => {
    const r = oldToNew(acts, MAP, 'CrPC', '438');
    expect(r.some((x) => x.newAct === 'BNSS' && x.newSection.startsWith('482'))).toBe(true);
  });

  it('the curated map adds what changed, without a duplicate row', () => {
    const r = oldToNew(acts, MAP, 'IPC', '76');
    expect(r.filter((x) => x.newSection.split('(')[0] === '14')).toHaveLength(1);
    expect(r[0]!.note).toBeTruthy();
  });

  it('an unknown number finds nothing', () => {
    expect(oldToNew(acts, MAP, 'IPC', '99999')).toEqual([]);
  });
});
