import { Link } from 'react-router-dom';
import type { SalesStaffMember } from '@lexdraft/types';
import { Loading, LoadError } from '../components/bits';
import { LANGUAGES } from '../calendar/LanguageSelect';
import { fmtWhen } from '../format';
import { TeamNumbers } from '../numbers/NumbersParts';
import { useTeam } from '../queries';

/** 'ta' -> 'Tamil' (the calendar part's list); unknown codes in capitals. */
export const languageName = (code: string) => LANGUAGES.find((l) => l.code === code.toLowerCase())?.label ?? code.toUpperCase();

const STATUS: Record<SalesStaffMember['status'], string> = { invited: 'Invited', active: 'Active', paused: 'Paused', removed: 'Removed' };

export function TeamList({ people }: { people: SalesStaffMember[] }) {
  const list = people.filter((p) => p.status !== 'removed');
  if (!list.length) return <div className="sl-card sl-empty">No one on the team yet. The owner adds people in the admin console.</div>;
  return (
    <ul className="sl-team sl-list" aria-label="Team">
      {list.map((p) => (
        <li key={p.id}>
          <Link to={`/sales/team/${p.id}`} className="sl-card sl-team-link">
            <div className="sl-row-title">{p.name}</div>
            <div className="sl-meta">
              <span>{p.role === 'manager' ? 'Manager' : 'Sales'}</span>
              {p.status !== 'active' ? <span className="sl-pill">{STATUS[p.status]}</span> : <span className={`sl-pill${p.available ? ' sl-pill-ink' : ''}`}>{p.available ? 'Available' : 'Away'}</span>}
              {p.city && <span>{p.city}</span>}
              {p.languages.length > 0 && <span>{p.languages.map(languageName).join(', ')}</span>}
            </div>
            <div className="sl-stats">
              <div><b>{p.openLeads}</b>Open deals</div>
              <div><b>{p.pendingAccept}</b>To accept</div>
              <div><b>{p.meetingsToday}</b>Meetings today</div>
            </div>
            <div className="body-xs" style={{ marginTop: 8 }}>{p.lastSeenAt ? `Last seen ${fmtWhen(p.lastSeenAt)}` : 'Not signed in yet'}{p.mfaEnrolled ? '' : ' · two-step login not set up'}</div>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** Managers: the team's numbers, then who is on the team and how loaded they are. */
export function TeamView() {
  const q = useTeam(true);
  return (
    <div className="sl-stack">
      <div className="sl-page-head sl-num-head">
        <Link to="/sales/me" className="btn no-underline sl-num-mypage">My page</Link>
      </div>
      <TeamNumbers />
      <section aria-labelledby="sl-team-people">
        <h2 id="sl-team-people" className="sl-section-title">People</h2>
        {q.isPending ? <Loading /> : q.isError ? <LoadError error={q.error} retry={() => void q.refetch()} /> : <TeamList people={q.data} />}
      </section>
    </div>
  );
}
