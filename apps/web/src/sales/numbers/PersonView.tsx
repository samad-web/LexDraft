import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import type { SalesMe, SalesNumbers, SalesViewerRole } from '@lexdraft/types';
import { useUIStore } from '@/store/ui';
import { errorText } from '../api';
import { AvailabilityEditor } from '../calendar/AvailabilityEditor';
import { Loading, LoadError } from '../components/bits';
import { isManager } from '../format';
import { useSalesViewer } from '../queries';
import { usePreferences, useNumbers, useSetMorningEmail } from './numbers-api';
import { fmtRange, periodRange, type PeriodKey } from './numbers-format';
import { Breakdowns, PeriodPicker, StatTiles } from './NumbersParts';

// One person's page (Phase 2): /sales/me (anyone) and /sales/team/:userId
// (managers). Their numbers for a period, working hours and time off
// (AvailabilityEditor), and the morning email switch on their own page.

const ROLE_LABEL: Record<SalesViewerRole, string> = { rep: 'Sales', manager: 'Sales manager', owner: 'Owner' };

/** The 8:30 email on or off (sales staff only). */
export function MorningEmailSwitch() {
  const prefs = usePreferences(true);
  const set = useSetMorningEmail();
  const showToast = useUIStore((s) => s.showToast);
  if (prefs.isPending) return null;
  if (prefs.isError) return <LoadError error={prefs.error} retry={() => void prefs.refetch()} />;
  const teamOff = prefs.data.teamMorningEmail === false;
  const on = !teamOff && (set.isPending ? !!set.variables : prefs.data.morningEmail);
  return (
    <div className="sl-stack" style={{ gap: 6 }}>
      <button type="button" role="switch" aria-checked={on} className="sl-switch" disabled={teamOff || set.isPending}
        aria-describedby={teamOff ? 'sl-morning-team-off' : undefined}
        onClick={() => set.mutate(!on, { onError: (err) => showToast({ type: 'vermillion', text: errorText(err, 'Could not change it.') }) })}>
        <span>Morning email at 8:30</span>
        <span className="sl-switch-track" aria-hidden />
      </button>
      {teamOff
        ? <p id="sl-morning-team-off" className="sl-num-hint" style={{ margin: 0 }}>Morning emails are turned off for the whole team by the owner.</p>
        : <p className="sl-num-hint" style={{ margin: 0 }}>Your meetings, tasks and follow-ups for the day, on your working days.</p>}
    </div>
  );
}

/** The page itself; `userId` is whose page it is. Exported for the tests. */
export function PersonPage({ me, userId, initial = 'month' }: { me: SalesMe; userId: string; initial?: PeriodKey }) {
  const mine = userId === me.id;
  const [period, setPeriod] = useState<PeriodKey>(initial);
  const range = periodRange(period);
  // Always one person: a manager's own page is about them, not the team.
  const q = useNumbers(range.from, range.to, userId);
  const data: SalesNumbers | undefined = q.data;
  const person = data?.people.find((p) => p.userId === userId);
  const known = mine ? { name: me.name, role: me.role } : me.team.find((t) => t.id === userId);
  const name = person?.name ?? known?.name ?? '';
  const role = person?.role ?? known?.role;

  return (
    <div className="sl-stack sl-person">
      {!mine && <Link to="/sales/team" className="sl-num-back">← Team</Link>}
      <header className="sl-person-head">
        <h1 className="sl-person-name">{name || (q.isPending ? ' ' : 'Person')}</h1>
        {role && <span className="sl-pill">{ROLE_LABEL[role]}</span>}
      </header>

      <section aria-labelledby="sl-person-numbers">
        <h2 id="sl-person-numbers" className="sl-section-title">{mine ? 'My numbers' : 'Numbers'} <span className="sl-num-range">{fmtRange(range.from, range.to)}</span></h2>
        <PeriodPicker value={period} onChange={setPeriod} />
        {q.isPending ? <Loading /> : q.isError ? <LoadError error={q.error} retry={() => void q.refetch()} /> : (
          <>
            <StatTiles row={person ?? q.data.total} />
            <Breakdowns data={q.data} />
          </>
        )}
      </section>

      <section aria-labelledby="sl-person-hours">
        <h2 id="sl-person-hours" className="sl-section-title">Working hours and time off</h2>
        <AvailabilityEditor userId={userId} canEdit={mine || isManager(me.role)} />
      </section>

      {mine && me.role !== 'owner' && (
        <section aria-labelledby="sl-person-email">
          <h2 id="sl-person-email" className="sl-section-title">Email</h2>
          <MorningEmailSwitch />
        </section>
      )}
    </div>
  );
}

export function PersonView() {
  const me = useSalesViewer();
  const { userId } = useParams<{ userId?: string }>();
  if (!me) return <Loading />;
  return <PersonPage key={userId ?? me.id} me={me} userId={userId ?? me.id} />;
}
