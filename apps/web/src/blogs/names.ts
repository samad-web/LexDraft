import { GUIDE_REACTIONS, type BlogGuideDetail, type BlogGuideRow, type BlogReactionCount, type BlogTotals, type GuideIndex, type GuideIndexEntry, type GuideReactionPlace } from '@lexdraft/types';

// Turns the ids the API counts into the words the reader saw (/guide-index.json). A question or option
// that was reworded has a new id, so counts for an id that is no longer there are "Earlier wording".

export const EARLIER = 'Earlier wording';
const SLUG = /^[a-z0-9-]{3,120}$/;

export type IndexMap = Map<string, GuideIndexEntry>;
export const indexMap = (index: GuideIndex | undefined): IndexMap => new Map((index?.guides ?? []).map((g) => [g.slug, g]));
/** The blog's title; its address when it is not in the list. */
export const blogTitle = (map: IndexMap, slug: string) => map.get(slug)?.title ?? slug;
/** Address of the live page, or null when the slug is not a page address. */
export const liveHref = (slug: string) => (SLUG.test(slug) ? `/${slug}` : null);

export interface BarRow { key: string; label: string; n: number; right?: boolean; note?: string; emoji?: string }

/** Known rows in the order the reader saw them (zeros too), then a row for ids no longer there. */
function withNames(known: Array<{ id: string; label: string; right?: boolean }>, counts: Map<string, { n: number; right?: boolean }>): BarRow[] {
  const rows: BarRow[] = known.map((k) => ({ key: k.id, label: k.label, n: counts.get(k.id)?.n ?? 0, ...(k.right === undefined ? {} : { right: k.right }) }));
  const ids = new Set(known.map((k) => k.id));
  for (const [key, c] of counts) if (!ids.has(key)) rows.push({ key, label: EARLIER, n: c.n, ...(c.right === undefined ? {} : { right: c.right }) });
  return sameWords(rows);
}

/** Two endings of a path can carry the same words ("Proved"), and several old ids are all "Earlier wording": one row each. */
function sameWords(rows: BarRow[]): BarRow[] {
  const by = new Map<string, BarRow>();
  for (const r of rows) {
    const k = `${r.right ?? ''}:${r.label}`;
    const seen = by.get(k);
    if (seen) seen.n += r.n; else by.set(k, { ...r });
  }
  return [...by.values()];
}

function tally<T>(items: T[], key: (x: T) => string, n: (x: T) => number, right?: (x: T) => boolean) {
  const m = new Map<string, { n: number; right?: boolean }>();
  for (const x of items) m.set(key(x), { n: (m.get(key(x))?.n ?? 0) + n(x), ...(right ? { right: right(x) } : {}) });
  return m;
}

export interface QuestionRows { key: string; label: string; readers: number; rows: BarRow[]; earlier: boolean }

export function questionRows(entry: GuideIndexEntry | undefined, answers: BlogGuideDetail['answers']): QuestionRows[] {
  const byQ = new Map<string, BlogGuideDetail['answers']>();
  for (const a of answers) byQ.set(a.q, [...(byQ.get(a.q) ?? []), a]);
  const build = (key: string, label: string, known: Array<{ id: string; t: string; ok: boolean }>, earlier: boolean): QuestionRows => {
    const list = byQ.get(key) ?? [];
    const rows = withNames(known.map((o) => ({ id: o.id, label: o.t, right: o.ok })), tally(list, (a) => a.choice, (a) => a.readers, (a) => a.ok));
    return { key, label, readers: rows.reduce((s, r) => s + r.n, 0), rows, earlier };
  };
  const questions = entry?.check?.questions ?? [];
  const out = questions.map((q) => build(q.id, q.q, q.options, false));
  const ids = new Set(questions.map((q) => q.id));
  for (const key of byQ.keys()) if (!ids.has(key)) out.push(build(key, EARLIER, [], true));
  return out;
}

/** 0 right, 1 right, ... up to the number of questions. */
export function scoreRows(entry: GuideIndexEntry | undefined, score: BlogGuideDetail['score']): BarRow[] {
  const by = new Map(score.map((s) => [Number(s.right), s.readers]));
  const top = Math.max(entry?.check?.questions.length ?? 0, ...score.map((s) => Number(s.right)), 0);
  return Array.from({ length: top + 1 }, (_, i) => ({ key: String(i), label: i === 0 ? 'None right' : i === top ? `All ${i} right` : `${i} right`, n: by.get(i) ?? 0 }));
}

export const pathRows = (entry: GuideIndexEntry | undefined, ends: BlogGuideDetail['pathEnds']) =>
  withNames((entry?.path?.ends ?? []).map((e) => ({ id: e.id, label: e.t })), tally(ends, (e) => e.end, (e) => e.readers));

export const ranked = (rows: BarRow[]) => [...rows].sort((a, b) => b.n - a.n);

/** What takes most of the reader's time, most picked first. */
export const needRows = (entry: GuideIndexEntry | undefined, needs: BlogGuideDetail['needs']) =>
  ranked(withNames((entry?.need?.options ?? []).map((o) => ({ id: o.id, label: o.t })), tally(needs, (n) => n.choice, (n) => n.readers)));

// ---- reactions (the emoji buttons) ---------------------------------------

export const PLACES: Array<{ place: GuideReactionPlace; title: string }> = [
  { place: 'check', title: 'After the test' }, { place: 'guide', title: 'End of the blog' },
];

/** The four reactions in the order of the buttons, zeros too; one place, or both added up. */
export const reactionRows = (counts: BlogReactionCount[], place?: GuideReactionPlace): BarRow[] =>
  GUIDE_REACTIONS.map((r) => ({
    key: r.id, label: r.label, emoji: r.emoji,
    n: counts.filter((c) => c.reaction === r.id && (!place || c.place === place)).reduce((s, c) => s + c.readers, 0),
  }));

export interface Unhappy { bad: number; total: number; confused: number; notHelpful: number }
/** Set when a blog has at least 3 "Still confused" or "Not helpful" and they are 3 in 10 reactions or more. */
export function unhappy(counts: BlogReactionCount[]): Unhappy | null {
  const rows = reactionRows(counts);
  const n = (id: string) => rows.find((r) => r.key === id)?.n ?? 0;
  const total = rows.reduce((s, r) => s + r.n, 0);
  const confused = n('confused');
  const notHelpful = n('not_helpful');
  const bad = confused + notHelpful;
  return bad >= 3 && bad / total >= 0.3 ? { bad, total, confused, notHelpful } : null;
}
/** "5 of 12 reactions: 3 Still confused, 2 Not helpful" */
export const unhappyText = (u: Unhappy) =>
  `${u.bad} of ${u.total} reactions: ${[u.confused && `${u.confused} Still confused`, u.notHelpful && `${u.notHelpful} Not helpful`].filter(Boolean).join(', ')}`;

/** What the reader pressed before writing a private note: a reaction, or an option of the need question. */
export function noteLabel(entry: GuideIndexEntry | undefined, choice: string | null, namesLoaded = true): { intro: string; emoji?: string; text: string } | null {
  if (!choice) return null;
  const r = GUIDE_REACTIONS.find((x) => x.id === choice);
  if (r) return { intro: 'They pressed', emoji: r.emoji, text: r.label };
  if (!namesLoaded) return null;
  return { intro: 'Takes most of their time:', text: entry?.need?.options.find((o) => o.id === choice)?.t ?? EARLIER };
}

/** The same across all blogs: the same words on two blogs are one row; every row names its blogs. */
export function allNeedRows(map: IndexMap, details: Array<Pick<BlogGuideDetail, 'slug' | 'needs'>>): BarRow[] {
  const by = new Map<string, { label: string; n: number; blogs: Set<string> }>();
  for (const d of details) {
    for (const r of needRows(map.get(d.slug), d.needs)) {
      if (r.n <= 0) continue;
      const k = r.label === EARLIER ? `${EARLIER}:${d.slug}` : r.label.trim().toLowerCase().replace(/\s+/g, ' ');
      const row = by.get(k) ?? { label: r.label, n: 0, blogs: new Set<string>() };
      row.n += r.n;
      row.blogs.add(d.slug);
      by.set(k, row);
    }
  }
  return ranked([...by].map(([key, r]) => {
    const [first, ...rest] = [...r.blogs];
    return { key, label: r.label, n: r.n, note: `${blogTitle(map, first!)}${rest.length ? ` and ${rest.length} more ${rest.length === 1 ? 'blog' : 'blogs'}` : ''}` };
  }));
}

// ---- the list of blogs ---------------------------------------------------

export type BlogSort = 'title' | 'published' | 'views' | 'engaged' | 'answers' | 'reactions' | 'pdfs' | 'comments' | 'responses';
export interface BlogRow extends BlogGuideRow { title: string; published: string }

const ZERO: BlogTotals = { views: 0, visitors: 0, engaged: 0, answers: 0, checksFinished: 0, paths: 0, needs: 0, pdfs: 0, shares: 0, comments: 0, responses: 0, reactions: 0 };

/** Every blog in the list, with zeros when nobody opened it, plus any the API knows that left the list. */
export function blogRows(index: GuideIndex | undefined, guides: BlogGuideRow[]): BlogRow[] {
  const map = indexMap(index);
  const counted = new Map(guides.map((g) => [g.slug, g]));
  const slugs = [...new Set([...map.keys(), ...counted.keys()])];
  return slugs.map((slug) => ({ ...ZERO, ...counted.get(slug), slug, title: blogTitle(map, slug), published: map.get(slug)?.published ?? '' }));
}

export function sortBlogs(rows: BlogRow[], by: BlogSort, dir: 'asc' | 'desc'): BlogRow[] {
  const s = dir === 'asc' ? 1 : -1;
  return [...rows].sort((a, b) => {
    const d = by === 'title' || by === 'published' ? a[by].localeCompare(b[by]) : a[by] - b[by];
    return d * s || b.views - a.views || a.title.localeCompare(b.title);
  });
}

export const mostUsed = (rows: BlogRow[], n: number) => sortBlogs(rows, 'engaged', 'desc').filter((r) => r.engaged > 0 || r.views > 0).slice(0, n);
