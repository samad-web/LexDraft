import { useState } from 'react';
import type { GuideIndex } from '@lexdraft/types';
import { fmtDay, fmtWhen, plural, todayKey, weekday } from '../format';
import { Empty, LiveLink, LoadError, Loading, Section } from '../parts';
import { postingDays, slotText, type PostingDay } from '../posting';
import { useGuideIndex } from '../queries';

const PAGE = 14;

function Slot({ label, n, target, d }: { label: string; n: number; target: number; d: PostingDay }) {
  return <span data-short={(!d.sunday && !d.today && n < target) || undefined}>{label} <b>{slotText(n, target, d)}</b></span>;
}

export function PostingTable({ days, target }: { days: PostingDay[]; target: GuideIndex['target'] }) {
  return (
    <ul className="bm-list">
      {days.map((d) => (
        <li key={d.day} className="bm-card bm-day" data-off={(d.sunday && !d.total) || undefined}>
          <div className="bm-day-top">
            <h3>{fmtDay(d.day)} <small>{d.today ? `Today, ${weekday(d.day)}` : weekday(d.day)}</small></h3>
            <strong>{d.sunday && !d.total ? 'Day off' : `${d.total} posted`}</strong>
          </div>
          {d.slots && !(d.sunday && !d.total) && (
            <div className="bm-slots">
              <Slot label="Morning" n={d.morning} target={target.morning} d={d} />
              <Slot label="Evening" n={d.evening} target={target.evening} d={d} />
              {d.unknown > 0 && <span>Time not known <b>{d.unknown}</b></span>}
            </div>
          )}
          {d.total > 0 && (
            <details className="bm-more" open={d.today}>
              <summary>{plural(d.total, 'page')}</summary>
              <ul className="bm-links">
                {d.guides.map((g) => <li key={g.slug}><LiveLink slug={g.slug}>{g.title}</LiveLink>{d.slots && g.slot && <small>{g.slot === 'morning' ? 'Morning' : 'Evening'}</small>}</li>)}
              </ul>
            </details>
          )}
        </li>
      ))}
    </ul>
  );
}

export function PostingView() {
  const index = useGuideIndex();
  const [count, setCount] = useState(PAGE);
  if (!index.data) return index.isError ? <LoadError error={index.error} what="the list of blogs" onRetry={() => void index.refetch()} /> : <Loading rows={5} />;
  const target = { morning: index.data.target?.morning ?? 0, evening: index.data.target?.evening ?? 0 };
  const days = postingDays(index.data, todayKey());
  if (!index.data.guides.length) return <Empty title="No blogs yet" />;
  const noSlots = days.slice(0, count).some((d) => !d.slots);
  return (
    <div className="bm-stack">
      <Section title={`Target: ${target.morning} in the morning, ${target.evening} in the evening`}
        hint={<>Sundays are days off. {noSlots && 'For older days only the total is known. '}List made {fmtWhen(index.data.built)}.</>}>
        <PostingTable days={days.slice(0, count)} target={target} />
        {days.length > count && <button type="button" className="btn btn-block" onClick={() => setCount((n) => n + PAGE)}>Show older days</button>}
      </Section>
    </div>
  );
}
