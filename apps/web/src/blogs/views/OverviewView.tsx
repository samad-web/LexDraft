import { Link } from 'react-router-dom';
import { Icon } from '@lexdraft/ui';
import { num, plural } from '../format';
import { allNeedRows, blogRows, indexMap, mostUsed, reactionRows } from '../names';
import { Bars, DayChart, DaysPicker, Empty, LoadError, Loading, LongBars, NamesMissing, Section, Stat, useDays } from '../parts';
import { useGuideIndex, useOverview } from '../queries';
import { withDays, type Days } from '../routing';

/** What takes most of the readers' time, across every blog. */
export function AllNeeds({ days, first = 5 }: { days: Days; first?: number }) {
  const overview = useOverview(days);
  const index = useGuideIndex();
  if (overview.isError && !overview.data) return null; // the page already says so
  if (!overview.data || index.isPending) return <Loading rows={2} />;
  if (!index.data) return <Empty title="The names are missing">This list needs the names of the answers. Press “Load names again” above.</Empty>;
  const rows = allNeedRows(indexMap(index.data), overview.data.byGuide ?? []);
  return rows.length
    ? <div className="bm-card"><LongBars rows={rows} first={first} numbered unit={['time picked', 'times picked']} /></div>
    : <Empty title="Nobody picked an answer yet">When readers say what takes most of their time, it shows here.</Empty>;
}

export const NEEDS_TITLE = 'What takes most of their time';
export const NEEDS_HINT = 'Readers pick this on the blog page. The top rows are the best ideas for the next blogs and for DifAi itself.';

export function OverviewView() {
  const [days, setDays] = useDays();
  const overview = useOverview(days);
  const index = useGuideIndex();
  const o = overview.data;

  return (
    <div className="bm-stack">
      <DaysPicker days={days} onChange={setDays} />
      {!o ? (overview.isError ? <LoadError error={overview.error} what="the overview" onRetry={() => void overview.refetch()} /> : <Loading rows={5} />) : (
        <>
          <NamesMissing error={index.error} onRetry={() => void index.refetch()} />
          <Section title="Waiting for you">
            {o.waiting.comments + o.waiting.responses === 0
              ? <Empty title="Nothing is waiting">New comments and private notes show here.</Empty>
              : (
                <div className="bm-waiting">
                  <Link to="/blogs/comments"><b>{num(o.waiting.comments)}</b><span>{o.waiting.comments === 1 ? 'comment' : 'comments'} to approve</span><Icon name="chevron" size={16} aria-hidden /></Link>
                  <Link to="/blogs/responses"><b>{num(o.waiting.responses)}</b><span>private {o.waiting.responses === 1 ? 'note' : 'notes'} to read</span><Icon name="chevron" size={16} aria-hidden /></Link>
                </div>
              )}
          </Section>
          <Section title={`Last ${days} days`} hint={`“Took part” means the reader answered, pressed a button, downloaded or wrote something. The small text compares with the ${days} days before.`}>
            <dl className="bm-stats">
              <Stat label="Views" now={o.totals.views} before={o.previous.views} />
              <Stat label="Took part" now={o.totals.engaged} before={o.previous.engaged} />
              <Stat label="Answers" now={o.totals.answers} before={o.previous.answers} />
              <Stat label="Downloads" now={o.totals.pdfs} before={o.previous.pdfs} />
              <Stat label="Comments" now={o.totals.comments} before={o.previous.comments} />
              <Stat label="Private notes" now={o.totals.responses} before={o.previous.responses} />
            </dl>
          </Section>
          <Section title={NEEDS_TITLE} hint={NEEDS_HINT}><AllNeeds days={days} /></Section>
          <Section title="How readers feel" hint="The buttons after the test and at the end of each blog, over all blogs."><Reactions rows={reactionRows(o.reactions ?? [])} unit={['time', 'times']} /></Section>
          <Section title="Day by day"><DayChart byDay={o.byDay} /></Section>
          <Section title="Most used blogs" aside={<Link className="bm-back" to={withDays('/blogs/list', days)}>See all</Link>}>
            {index.isPending ? <Loading rows={2} /> : <MostUsed rows={mostUsed(blogRows(index.data, o.guides), 5)} days={days} />}
          </Section>
        </>
      )}
    </div>
  );
}

export function Reactions({ rows, unit }: { rows: ReturnType<typeof reactionRows>; unit?: [string, string] }) {
  if (!rows.some((r) => r.n > 0)) return <Empty title="Nobody pressed a reaction in these days" />;
  return <div className="bm-card"><Bars rows={rows} {...(unit ? { unit } : {})} /></div>;
}

function MostUsed({ rows, days }: { rows: ReturnType<typeof blogRows>; days: Days }) {
  if (!rows.length) return <Empty title="No visits in these days" />;
  return (
    <ol className="bm-list">
      {rows.map((r) => (
        <li key={r.slug}>
          <Link className="bm-row-link" to={withDays(`/blogs/list/${encodeURIComponent(r.slug)}`, days)}>
            <span><strong>{r.title}</strong><small>{plural(r.engaged, 'reader')} took part · {plural(r.views, 'view')}</small></span>
            <Icon name="chevron" size={16} aria-hidden />
          </Link>
        </li>
      ))}
    </ol>
  );
}
