import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Icon } from '@lexdraft/ui';
import type { BlogOverview } from '@lexdraft/types';
import { fmtDay, num } from '../format';
import { blogRows, sortBlogs, unhappy, unhappyText, type BlogRow, type BlogSort, type Unhappy } from '../names';
import { DaysPicker, Empty, LoadError, Loading, NamesMissing, Section, useDays } from '../parts';
import { useGuideIndex, useOverview } from '../queries';
import { withDays, type Days } from '../routing';
import { AllNeeds, NEEDS_HINT, NEEDS_TITLE } from './OverviewView';

const NUMBERS: Array<{ key: Exclude<BlogSort, 'title' | 'published'>; label: string }> = [
  { key: 'views', label: 'Views' }, { key: 'engaged', label: 'Took part' }, { key: 'answers', label: 'Answers' },
  { key: 'reactions', label: 'Reactions' },
  { key: 'pdfs', label: 'Downloads' }, { key: 'comments', label: 'Comments' }, { key: 'responses', label: 'Notes' },
];
const COLUMNS: Array<{ key: BlogSort; label: string }> = [{ key: 'title', label: 'Blog' }, ...NUMBERS, { key: 'published', label: 'Posted' }];
const firstDir = (key: BlogSort) => (key === 'title' ? 'asc' as const : 'desc' as const);
const PAGE = 20;

/** Blogs many readers did not get on with, the largest number first. */
export const needALook = (byGuide: Array<Pick<BlogOverview['byGuide'][number], 'slug' | 'reactions'>>) =>
  new Map(byGuide.flatMap((d) => { const u = unhappy(d.reactions ?? []); return u ? [[d.slug, u] as const] : []; }).sort((a, b) => b[1].bad - a[1].bad));

export function BlogsTable({ rows, look, days, sort, dir, onSort }: { rows: BlogRow[]; look: Map<string, Unhappy>; days: Days; sort: BlogSort; dir: 'asc' | 'desc'; onSort: (k: BlogSort) => void }) {
  // The roles are written out because phones lay the rows out as cards, which drops a table's own roles.
  return (
    <table className="bm-table" role="table">
      <caption className="bm-sr">All blogs, last {days} days</caption>
      <thead role="rowgroup"><tr role="row">
        {COLUMNS.map((c) => (
          <th key={c.key} role="columnheader" scope="col" aria-sort={sort === c.key ? (dir === 'asc' ? 'ascending' : 'descending') : 'none'}>
            <button type="button" onClick={() => onSort(c.key)}>{c.label}<span aria-hidden>{sort === c.key ? (dir === 'asc' ? ' ▲' : ' ▼') : ''}</span></button>
          </th>
        ))}
      </tr></thead>
      <tbody role="rowgroup">
        {rows.map((r) => (
          <tr key={r.slug} role="row">
            <th role="rowheader" scope="row"><Link to={withDays(`/blogs/list/${encodeURIComponent(r.slug)}`, days)}>{r.title}</Link>{look.has(r.slug) && <LookNote u={look.get(r.slug)!} />}</th>
            {NUMBERS.map((c) => <td key={c.key} role="cell" data-label={c.label} data-zero={r[c.key] === 0 || undefined}>{num(r[c.key])}</td>)}
            <td role="cell" data-label="Posted" className="bm-posted">{r.published ? fmtDay(r.published) : 'Not in the list now'}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export const LookNote = ({ u }: { u: Unhappy }) => (
  <span className="bm-look"><Icon name="flag" size={13} aria-hidden /><span><strong>Needs a look.</strong> {unhappyText(u)}</span></span>
);

export function BlogsListView() {
  const [days, setDays] = useDays();
  const overview = useOverview(days);
  const index = useGuideIndex();
  const look = useMemo(() => needALook(overview.data?.byGuide ?? []), [overview.data]);
  const [sort, setSort] = useState<BlogSort>('engaged');
  const [dir, setDir] = useState<'asc' | 'desc'>('desc');
  const [find, setFind] = useState('');
  const [all, setAll] = useState(false);
  const onSort = (k: BlogSort) => { setDir(k === sort ? (dir === 'asc' ? 'desc' : 'asc') : firstDir(k)); setSort(k); };

  const rows = useMemo(() => blogRows(index.data, overview.data?.guides ?? []), [index.data, overview.data]);
  const q = find.trim().toLowerCase();
  const found = sortBlogs(rows.filter((r) => !q || r.title.toLowerCase().includes(q) || r.slug.includes(q)), sort, dir);
  const shown = all ? found : found.slice(0, PAGE);

  return (
    <div className="bm-stack">
      <DaysPicker days={days} onChange={setDays} />
      {!overview.data && overview.isError ? <LoadError error={overview.error} what="the blogs" onRetry={() => void overview.refetch()} />
        : !overview.data || index.isPending ? <Loading rows={5} /> : (
          <>
            <NamesMissing error={index.error} onRetry={() => void index.refetch()} />
            <Section title={NEEDS_TITLE} hint={NEEDS_HINT}><AllNeeds days={days} first={3} /></Section>
            {look.size > 0 && (
              <Section title={look.size === 1 ? '1 blog needs a look' : `${look.size} blogs need a look`} hint="Many readers pressed “Still confused” or “Not helpful” there.">
                <ul className="bm-list">
                  {[...look].map(([slug, u]) => (
                    <li key={slug}>
                      <Link className="bm-row-link" to={withDays(`/blogs/list/${encodeURIComponent(slug)}`, days)}>
                        <span><strong>{rows.find((r) => r.slug === slug)?.title ?? slug}</strong><small>{unhappyText(u)}</small></span>
                        <Icon name="chevron" size={16} aria-hidden />
                      </Link>
                    </li>
                  ))}
                </ul>
              </Section>
            )}
            <Section title="All blogs" hint="Open a blog to see how readers answered.">
              <div className="bm-filters">
                <div className="bm-field"><label htmlFor="blogs-find">Find a blog</label>
                  <input id="blogs-find" className="input" type="search" value={find} onChange={(e) => setFind(e.target.value)} placeholder="Part of the title" /></div>
                <div className="bm-field bm-phone-only"><label htmlFor="blogs-sort">Sort by</label>
                  <select id="blogs-sort" className="input" value={sort} onChange={(e) => { const k = e.target.value as BlogSort; setSort(k); setDir(firstDir(k)); }}>
                    {COLUMNS.map((c) => <option key={c.key} value={c.key}>{c.key === 'title' ? 'Title, A to Z' : c.key === 'published' ? 'Newest first' : `${c.label}, most first`}</option>)}
                  </select></div>
              </div>
              {found.length === 0
                ? <Empty title={q ? 'No blog with these words' : 'No blogs yet'} />
                : <BlogsTable rows={shown} look={look} days={days} sort={sort} dir={dir} onSort={onSort} />}
              {found.length > PAGE && <button type="button" className="btn btn-block" onClick={() => setAll((v) => !v)}>{all ? 'Show fewer' : `Show all ${found.length} blogs`}</button>}
            </Section>
          </>
        )}
    </div>
  );
}
