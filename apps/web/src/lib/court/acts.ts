// court-mode-reference: bare acts and old → new section numbers, offline.
// The section text ships with the app (hashed files, so they're in
// app-version.json: inside the APK and saved by the website's service worker).
import bnsUrl from '../../../seo/statutes/bns.json?url';
import bnssUrl from '../../../seo/statutes/bnss.json?url';
import bsaUrl from '../../../seo/statutes/bsa.json?url';
import mediationUrl from '../../../seo/statutes/mediation.json?url';
import sanhitaUrl from '../../../../api/src/data/sanhita-map.json?url';

export type ActId = 'BNS' | 'BNSS' | 'BSA' | 'MEDIATION';
export type OldAct = 'IPC' | 'CrPC' | 'IEA';

export interface Section {
  n: number | string;
  heading: string;
  chapter?: string;
  text: string;
  old?: Array<Record<string, string>> | null;
}
export interface Act { act: string; short: string; sections: Section[] }

export const ACTS: Array<{ id: ActId; label: string; url: string; old: OldAct | null }> = [
  { id: 'BNS', label: 'Bharatiya Nyaya Sanhita, 2023', url: bnsUrl, old: 'IPC' },
  { id: 'BNSS', label: 'Bharatiya Nagarik Suraksha Sanhita, 2023', url: bnssUrl, old: 'CrPC' },
  { id: 'BSA', label: 'Bharatiya Sakshya Adhiniyam, 2023', url: bsaUrl, old: 'IEA' },
  { id: 'MEDIATION', label: 'Mediation Act, 2023', url: mediationUrl, old: null },
];

const cache = new Map<string, Promise<unknown>>();
function load<T>(url: string): Promise<T> {
  if (!cache.has(url)) cache.set(url, fetch(url).then((r) => { if (!r.ok) throw new Error(`${r.status}`); return r.json(); }));
  return cache.get(url) as Promise<T>;
}
export const loadAct = (id: ActId) => load<Act>(ACTS.find((a) => a.id === id)!.url);

/** Number first ("103", "103(1)"), then sections whose heading or text has every word. */
export function searchSections(sections: Section[], q: string): Section[] {
  const query = q.trim().toLowerCase();
  if (!query) return sections;
  const num = /^(\d+[a-z]?)/i.exec(query)?.[1];
  const byNumber = num ? sections.filter((s) => String(s.n).toLowerCase() === num) : [];
  const words = query.split(/\s+/);
  const byWords = sections.filter((s) => !byNumber.includes(s) && words.every((w) => `${s.heading} ${s.text}`.toLowerCase().includes(w)));
  // Heading matches before text-only matches.
  byWords.sort((a, b) => Number(!words.every((w) => a.heading.toLowerCase().includes(w))) - Number(!words.every((w) => b.heading.toLowerCase().includes(w))));
  return [...byNumber, ...byWords];
}

export interface OldToNew { oldAct: OldAct; oldSection: string; newAct: 'BNS' | 'BNSS' | 'BSA'; newSection: string; heading: string; note?: string }

interface MapRow { fromAct: OldAct; fromSection: string; toAct: 'BNS' | 'BNSS' | 'BSA'; toSection: string; toTitle: string; substantiveChange?: string }

/** "IPC 420" → BNS 318(4). Uses each section's own old-number table, then the
 *  curated map (which adds notes on what changed). */
export function oldToNew(acts: Partial<Record<'BNS' | 'BNSS' | 'BSA', Act>>, map: MapRow[], oldAct: OldAct, oldSection: string): OldToNew[] {
  const want = oldSection.trim().toLowerCase().replace(/\s+/g, '');
  const target = ({ IPC: 'BNS', CrPC: 'BNSS', IEA: 'BSA' } as const)[oldAct];
  const oldKey = ({ IPC: 'ipc', CrPC: 'crpc', IEA: 'iea' } as const)[oldAct];
  const newKey = target.toLowerCase();
  const out: OldToNew[] = [];
  for (const s of acts[target]?.sections ?? []) {
    for (const o of s.old ?? []) {
      if (String(o[oldKey] ?? '').toLowerCase().replace(/\s+/g, '') === want) {
        out.push({ oldAct, oldSection: o[oldKey]!, newAct: target, newSection: o[newKey] || String(s.n), heading: s.heading });
      }
    }
  }
  for (const m of map) {
    if (m.fromAct !== oldAct || m.fromSection.toLowerCase() !== want) continue;
    const same = out.find((r) => r.newSection.split('(')[0] === m.toSection.split('(')[0]);
    if (same) same.note = m.substantiveChange;
    else out.push({ oldAct, oldSection: m.fromSection, newAct: m.toAct, newSection: m.toSection, heading: m.toTitle, note: m.substantiveChange });
  }
  return out;
}

export const loadSanhitaMap = () => load<MapRow[]>(sanhitaUrl);
