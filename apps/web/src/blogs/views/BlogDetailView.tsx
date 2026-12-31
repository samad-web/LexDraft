import { Link, useParams } from 'react-router-dom';
import type { BlogGuideDetail, GuideIndexEntry } from '@lexdraft/types';
import { fmtDay, plural } from '../format';
import { needRows, pathRows, PLACES, questionRows, reactionRows, scoreRows, unhappy, type BarRow } from '../names';
import { Bars, DaysPicker, Empty, LiveLink, LoadError, Loading, NamesMissing, Section, Stat, useDays } from '../parts';
import { useGuideDetail, useGuideIndex } from '../queries';
import { withDays } from '../routing';
import { LookNote } from './BlogsListView';
import { Reactions } from './OverviewView';

const some = (rows: BarRow[]) => rows.some((r) => r.n > 0);

/** The answers of one blog. Pure, so the tests can render it. `named` false: the names did not load, so only what needs none is shown. */
export function BlogDetail({ entry, d, named = true }: { entry: GuideIndexEntry | undefined; d: BlogGuideDetail; named?: boolean }) {
  const questions = questionRows(entry, d.answers);
  const score = scoreRows(entry, d.score);
  const path = pathRows(entry, d.pathEnds);
  const needs = needRows(entry, d.needs);
  const look = unhappy(d.reactions ?? []);
  const scored = score.reduce((s, r) => s + r.n, 0);
  return (
    <>
      {named && (
        <Section title="What takes most of their time" hint={entry?.need && <>The question on the page: “{entry.need.q}”</>}>
          {some(needs) ? <div className="bm-card"><Bars rows={needs} numbered /></div>
            : <Empty title={entry && !entry.need ? 'This blog does not ask this question' : 'Nobody picked an answer in these days'} />}
        </Section>
      )}
      <Section title="How readers feel">
        {look && <div className="bm-banner"><LookNote u={look} /></div>}
        <div className="bm-two">
          {PLACES.map((p) => (
            <div key={p.place}><h3>{p.title}</h3><Reactions rows={reactionRows(d.reactions ?? [], p.place)} /></div>
          ))}
        </div>
      </Section>
      <Section title="In these days">
        <dl className="bm-stats">
          <Stat label="Views" now={d.totals.views} /><Stat label="Took part" now={d.totals.engaged} />
          <Stat label="Answers" now={d.totals.answers} /><Stat label="Downloads" now={d.totals.pdfs} />
          <Stat label="Comments" now={d.totals.comments} /><Stat label="Private notes" now={d.totals.responses} />
        </dl>
      </Section>
      {named && (
        <Section title="How readers answered" hint="Only the first answer of each reader counts.">
          {questions.length === 0 ? <Empty title={entry && !entry.check ? 'This blog has no practice questions' : 'No answers in these days'} /> : (
            <ol className="bm-questions">
              {questions.map((q, i) => (
                <li key={q.key} className="bm-card">
                  <h3>{q.earlier ? q.label : `${i + 1}. ${q.label}`}</h3>
                  {q.earlier && <p className="bm-hint">This question was changed or removed since these readers answered.</p>}
                  <p className="bm-hint">{q.readers ? `${plural(q.readers, 'reader')} answered` : 'No answers yet'}</p>
                  <Bars rows={q.rows} />
                </li>
              ))}
            </ol>
          )}
        </Section>
      )}
      {(entry?.check || scored > 0) && (
        <Section title="How many they got right" hint={scored ? `${plural(scored, 'reader')} finished all the questions.` : undefined}>
          {scored ? <div className="bm-card"><Bars rows={score} /></div> : <Empty title="Nobody finished the questions in these days" />}
        </Section>
      )}
      {named && (entry?.path || some(path)) && (
        <Section title="Where the Yes / No path ended" hint={entry?.path?.title}>
          {some(path) ? <div className="bm-card"><Bars rows={path} /></div> : <Empty title="Nobody reached the end of the path in these days" />}
        </Section>
      )}
    </>
  );
}

export function BlogDetailView() {
  const { slug = '' } = useParams();
  const [days, setDays] = useDays();
  const detail = useGuideDetail(slug, days);
  const index = useGuideIndex();
  const entry = index.data?.guides.find((g) => g.slug === slug);
  return (
    <div className="bm-stack">
      <Link className="bm-back" to={withDays('/blogs/list', days)}><span aria-hidden>‹</span> All blogs</Link>
      <div className="bm-title">
        <h2>{entry?.title ?? slug}</h2>
        <div className="bm-meta">
          {entry && <span>Posted {fmtDay(entry.published)}</span>}
          <LiveLink slug={slug}>Open the page</LiveLink>
          <Link to={`/blogs/comments?slug=${encodeURIComponent(slug)}`}>Comments</Link>
          <Link to={`/blogs/responses?slug=${encodeURIComponent(slug)}`}>Private notes</Link>
        </div>
      </div>
      <DaysPicker days={days} onChange={setDays} />
      {detail.data && !index.isPending ? (
        <><NamesMissing error={index.error} onRetry={() => void index.refetch()} /><BlogDetail entry={entry} d={detail.data} named={!!index.data} /></>
      ) : detail.isError ? <LoadError error={detail.error} what="this blog" onRetry={() => void detail.refetch()} /> : <Loading rows={5} />}
    </div>
  );
}
