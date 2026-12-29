// QA 2026-12-29: the Sanhita page showed internal wording to customers
// ("Plausibility-grade", "research-stand-in") and the badge plus the marker
// text rendered as "UNVERIFIEDUNVERIFIED".
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const src = readFileSync(resolve(__dirname, '../SanhitaView.tsx'), 'utf8');
type Row = { fromAct: string; fromSection: string; toAct: string; toSection: string; substantiveChange: string };
const map = JSON.parse(readFileSync(resolve(__dirname, '../../../../api/src/data/sanhita-map.json'), 'utf8')) as Row[];
const to = (act: string, section: string) => {
  const r = map.find((m) => m.fromAct === act && m.fromSection === section);
  return r && `${r.toAct} ${r.toSection}`;
};

describe('Sanhita page', () => {
  it('uses customer wording, not internal research notes', () => {
    expect(src).not.toMatch(/Plausibility-grade|research-stand-in/);
    expect(src).toContain('Verify against the official text');
  });

  it('a row awaiting review shows one "Verify" pill instead of the marker text', () => {
    expect(src).toContain('{unverified ? (');
    expect(src).not.toContain('>Unverified</span>');
  });
});

describe('Sanhita mappings', () => {
  it('has the common sections', () => {
    expect(to('IPC', '34')).toBe('BNS 3(5)');
    expect(to('IPC', '366')).toBe('BNS 87');
    expect(to('IPC', '467')).toBe('BNS 338');
    expect(to('CrPC', '125')).toBe('BNSS 144');
    expect(to('IPC', '341')).toBe('BNS 126(2)');
    expect(to('IPC', '342')).toBe('BNS 127(2)');
    expect(to('IPC', '411')).toBe('BNS 317(2)');
    expect(to('IPC', '148')).toBe('BNS 191(3)');
  });

  it('IPC 363 (punishment for kidnapping) is BNS 137(2), not the definition in 137(1)', () => {
    expect(to('IPC', '363')).toBe('BNS 137(2)');
  });

  it('no duplicate source sections and no rows left marked UNVERIFIED', () => {
    const keys = map.map((m) => `${m.fromAct} ${m.fromSection}`);
    expect(new Set(keys).size).toBe(keys.length);
    expect(map.filter((m) => /unverified/i.test(m.substantiveChange))).toEqual([]);
  });
});
