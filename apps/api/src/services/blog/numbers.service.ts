/**
 * The numbers of the blog manager (build-docs/features/blog-manager.md).
 *
 * Days are Asia/Kolkata; the period ends now and the one before has the same
 * number of days. Visits come from web_events (type page_view, path '/<slug>').
 * As in the admin analytics, DifAi's own people are left out (internalUser: the
 * views of their account and everything from a browser linked to it).
 *
 * A reader = a visitor id. For the check, its score, the path and the need,
 * only a reader's first answer ever to that question on that guide counts.
 * PDF downloads and shares are counted each time. For the reaction buttons a
 * reader's last press in each place (under the test, end of the blog) counts.
 */
import type { BlogGuideDetail, BlogGuideRow, BlogOverview, BlogReactionCount, BlogTotals } from '@lexdraft/types';
import { db } from '../../db/client';
import { addDays, istMidnight, istToday } from '../../lib/analytics-period';
import { HttpError } from '../../lib/errors';
import { internalLists, internalUser } from '../../lib/internal-accounts';
import { guideSlugs } from './guide-index';

type Sql = NonNullable<ReturnType<typeof db>>;

export const zeroTotals = (): BlogTotals => ({
  views: 0, visitors: 0, engaged: 0, answers: 0, checksFinished: 0, paths: 0, needs: 0, pdfs: 0, shares: 0, comments: 0, responses: 0, reactions: 0,
});

function database(): Sql {
  const sql = db();
  if (!sql) throw new HttpError(503, 'This is not available right now. Try again in a few minutes.', { code: 'unavailable', expose: true });
  return sql;
}

interface Span { start: Date; cur: Date; end: Date; dates: string[] }

/** `days` India days ending today, and as many before them. */
export function spanOf(days: number, today = istToday()): Span {
  const from = addDays(today, 1 - days);
  return {
    start: istMidnight(addDays(from, -days)), cur: istMidnight(from), end: istMidnight(addDays(today, 1)),
    dates: Array.from({ length: days }, (_, i) => addDays(from, i)),
  };
}

/** Browsers that have been signed in as one of DifAi's own accounts. */
async function ownVisitors(sql: Sql): Promise<string[]> {
  const rows = await sql<{ vid: string }[]>`
    with own as materialized (select u.id from users u where ${internalUser(sql, 'u', internalLists())})
    select distinct s.vid from web_sessions s join own on own.id = s.user_id`;
  return rows.map((r) => r.vid);
}

/** Not an answer to a question this reader had already answered. On guide_events `e`. */
const firstAnswer = (sql: Sql) => sql`not exists (
  select 1 from guide_events p where p.vid = e.vid and p.slug = e.slug and p.kind = e.kind and coalesce(p.q, '') = coalesce(e.q, '') and p.id < e.id)`;

/** The reader did not change this reaction later. On guide_events `e`. */
const lastReaction = (sql: Sql) => sql`not exists (
  select 1 from guide_events p where p.vid = e.vid and p.slug = e.slug and p.kind = e.kind and coalesce(p.q, '') = coalesce(e.q, '') and p.id > e.id)`;

/** Readers per place and reaction, over these guides, from the start of the period. */
const reactionsOf = (sql: Sql, slugs: string[], own: string[], s: Span) => sql<BlogReactionCount[]>`
  select e.q as place, e.choice as reaction, count(distinct e.vid)::int as readers from guide_events e
  where e.kind = 'reaction' and e.slug = any(${slugs}::text[]) and e.at >= ${s.cur} and e.at < ${s.end}
    and e.vid <> all(${own}::text[]) and ${lastReaction(sql)}
  group by e.q, e.choice order by e.q, readers desc, e.choice`;

/** What takes readers' time, and how they felt, blog by blog: only blogs with an answer in the period. */
async function byGuide(sql: Sql, slugs: string[], own: string[], s: Span): Promise<BlogOverview['byGuide']> {
  const rows = await sql<{ slug: string; kind: 'need' | 'reaction'; q: string | null; choice: string; readers: number }[]>`
    select e.slug, e.kind, e.q, e.choice, count(distinct e.vid)::int as readers from guide_events e
    where e.kind in ('need', 'reaction') and e.choice is not null and e.slug = any(${slugs}::text[]) and e.at >= ${s.cur} and e.at < ${s.end}
      and e.vid <> all(${own}::text[]) and case when e.kind = 'reaction' then ${lastReaction(sql)} else ${firstAnswer(sql)} end
    group by e.slug, e.kind, e.q, e.choice order by e.slug, readers desc, e.q, e.choice limit 20000`;
  const out = new Map<string, BlogOverview['byGuide'][number]>();
  for (const r of rows) {
    const g = out.get(r.slug) ?? { slug: r.slug, needs: [], reactions: [] };
    out.set(r.slug, g);
    if (r.kind === 'need') g.needs.push({ choice: r.choice, readers: r.readers });
    else g.reactions.push({ place: r.q, reaction: r.choice, readers: r.readers } as BlogReactionCount);
  }
  return [...out.values()];
}

/** Rows are totals of a period, or of one guide / one day in it (the grouping sets below). */
interface Group { cur: boolean; slug: string | null; day: string | null }

async function groups(sql: Sql, slugs: string[], own: string[], s: Span) {
  const inSpan = (col: string) => sql`${sql(col)} >= ${s.start} and ${sql(col)} < ${s.end}`;
  const sets = sql`group by grouping sets ((cur), (cur, slug), (cur, day))`;
  const cut = (col: string) => sql`${sql(col)} >= ${s.cur} as cur, to_char(${sql(col)} at time zone 'Asia/Kolkata', 'YYYY-MM-DD') as day`;
  return Promise.all([
    sql<(Group & { views: number; visitors: number })[]>`
      with v as (
        select substr(w.path, 2) as slug, w.vid, ${cut('w.at')} from web_events w
        where w.type = 'page_view' and w.path = any(${slugs.map((x) => `/${x}`)}::text[]) and ${inSpan('w.at')}
          and w.vid <> all(${own}::text[]))
      select cur, slug, day, count(*)::int as views, count(distinct vid)::int as visitors from v ${sets}`,
    sql<(Group & { engaged: number })[]>`
      with a as (
        select slug, vid, ${cut('at')} from guide_events where slug = any(${slugs}::text[]) and ${inSpan('at')}
        union all
        select slug, vid, ${cut('created_at')} from guide_comments where vid is not null and slug = any(${slugs}::text[]) and ${inSpan('created_at')}
        union all
        select slug, vid, ${cut('created_at')} from guide_responses where vid is not null and slug = any(${slugs}::text[]) and ${inSpan('created_at')})
      select cur, slug, day, count(distinct vid)::int as engaged from a where vid <> all(${own}::text[]) ${sets}`,
    sql<(Group & Pick<BlogTotals, 'answers' | 'checksFinished' | 'paths' | 'needs' | 'pdfs' | 'shares' | 'reactions'>)[]>`
      with e as (
        select e.slug, e.vid, e.kind, ${cut('e.at')} from guide_events e
        where e.slug = any(${slugs}::text[]) and ${inSpan('e.at')} and e.vid <> all(${own}::text[])
          and case when e.kind in ('pdf', 'share') then true when e.kind = 'reaction' then ${lastReaction(sql)} else ${firstAnswer(sql)} end)
      select cur, slug, day,
             (count(*) filter (where kind = 'check'))::int as answers,
             (count(*) filter (where kind = 'check_done'))::int as "checksFinished",
             (count(*) filter (where kind = 'path'))::int as paths,
             (count(*) filter (where kind = 'need'))::int as needs,
             (count(*) filter (where kind = 'pdf'))::int as pdfs,
             (count(*) filter (where kind = 'share'))::int as shares,
             (count(distinct vid) filter (where kind = 'reaction'))::int as reactions
      from e ${sets}`,
    sql<(Group & Pick<BlogTotals, 'comments' | 'responses'>)[]>`
      with t as (
        select slug, vid, 'c' as type, ${cut('created_at')} from guide_comments where slug = any(${slugs}::text[]) and ${inSpan('created_at')}
        union all
        select slug, vid, 'r' as type, ${cut('created_at')} from guide_responses where slug = any(${slugs}::text[]) and ${inSpan('created_at')})
      select cur, slug, day, (count(*) filter (where type = 'c'))::int as comments, (count(*) filter (where type = 'r'))::int as responses
      from t where vid is null or vid <> all(${own}::text[]) ${sets}`,
  ]);
}

function fold(rows: Awaited<ReturnType<typeof groups>>) {
  const totals = zeroTotals(), previous = zeroTotals();
  const guides = new Map<string, BlogGuideRow>();
  const days = new Map<string, BlogTotals>();
  for (const set of rows) {
    for (const { cur, slug, day, ...n } of set) {
      if (slug === null && day === null) Object.assign(cur ? totals : previous, n);
      else if (!cur) continue;
      else if (slug !== null) guides.set(slug, Object.assign(guides.get(slug) ?? { slug, ...zeroTotals() }, n));
      else days.set(day!, Object.assign(days.get(day!) ?? zeroTotals(), n));
    }
  }
  return { totals, previous, guides, days };
}

/** The guides from the website's list; if it could not be read, those readers did something on in this span. */
async function slugsFor(sql: Sql, s: Span): Promise<string[]> {
  const known = await guideSlugs();
  if (known) return known;
  const rows = await sql<{ slug: string }[]>`
    select slug from guide_events where at >= ${s.start} and at < ${s.end}
    union select slug from guide_comments where created_at >= ${s.start} and created_at < ${s.end}
    union select slug from guide_responses where created_at >= ${s.start} and created_at < ${s.end}
    limit 5000`;
  return rows.map((r) => r.slug);
}

export const blogNumbers = {
  async overview(days: number): Promise<BlogOverview> {
    const sql = database();
    const s = spanOf(days);
    const [slugs, own, [waiting]] = await Promise.all([
      slugsFor(sql, s),
      ownVisitors(sql),
      sql<{ comments: number; responses: number }[]>`
        select (select count(*) from guide_comments where status = 'pending')::int as comments,
               (select count(*) from guide_responses where done_at is null)::int as responses`,
    ]);
    const [rows, reactions, perGuide] = await Promise.all([groups(sql, slugs, own, s), reactionsOf(sql, slugs, own, s), byGuide(sql, slugs, own, s)]);
    const f = fold(rows);
    return {
      days, totals: f.totals, previous: f.previous,
      byDay: s.dates.map((day) => {
        const d = f.days.get(day);
        return { day, views: d?.views ?? 0, engaged: d?.engaged ?? 0, answers: d?.answers ?? 0 };
      }),
      guides: [...f.guides.values()].sort((a, b) => b.views - a.views || b.engaged - a.engaged || a.slug.localeCompare(b.slug)),
      waiting: waiting!, reactions: [...reactions], byGuide: perGuide,
    };
  },

  async guide(slug: string, days: number): Promise<BlogGuideDetail> {
    const sql = database();
    const s = spanOf(days);
    // No comparison here: the span starts with the period itself.
    s.start = s.cur;
    const own = await ownVisitors(sql);
    const [g, reactions, rows] = await Promise.all([
      groups(sql, [slug], own, s),
      reactionsOf(sql, [slug], own, s),
      sql<{ kind: 'check' | 'check_done' | 'path' | 'need'; q: string | null; choice: string; readers: number; ok: boolean | null }[]>`
        select e.kind, e.q, e.choice, count(*)::int as readers, mode() within group (order by e.ok) as ok
        from guide_events e
        where e.slug = ${slug} and e.at >= ${s.cur} and e.at < ${s.end} and e.kind in ('check', 'check_done', 'path', 'need')
          and e.choice is not null and e.vid <> all(${own}::text[]) and ${firstAnswer(sql)}
        group by e.kind, e.q, e.choice order by readers desc, e.choice limit 1000`,
    ]);
    const of = (kind: string) => rows.filter((r) => r.kind === kind);
    return {
      slug, days, totals: fold(g).totals,
      answers: of('check').map((r) => ({ q: r.q ?? '', choice: r.choice, readers: r.readers, ok: !!r.ok })),
      score: of('check_done').map((r) => ({ right: Number(r.choice), readers: r.readers })).sort((a, b) => a.right - b.right),
      pathEnds: of('path').map((r) => ({ end: r.choice, readers: r.readers })),
      needs: of('need').map((r) => ({ choice: r.choice, readers: r.readers })),
      reactions: [...reactions],
    };
  },
};
