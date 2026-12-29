import { Link } from 'react-router-dom';
import { Icon } from '@lexdraft/ui';
import { isNotReady, useLiveNow } from './queries';
import { PlatformIcon } from './PlatformIcon';
import { fmtAgo, fmtNum } from './format';

/** "Live now" strip at the top of the Overview. Polls every 30 s while the tab is visible. */
export function LiveStrip() {
  const live = useLiveNow(30_000);
  const notReady = isNotReady(live.error);
  const d = live.data;

  return (
    <section className="acc-live card" aria-labelledby="acc-live-h">
      <div className="acc-live-head">
        <span className={`acc-pulse${d && d.usersOnline + d.visitorsOnline > 0 ? ' is-on' : ''}`} aria-hidden />
        <h2 id="acc-live-h" className="acc-live-title">Live now</h2>
        <span className="acc-live-sub">last 5 minutes{d ? ` · updated ${fmtAgo(d.at)}` : ''}</span>
        <span className="spacer" />
        <Link to="/admin/live" className="btn btn-sm no-underline">
          Live users <Icon name="arrow" size={14} />
        </Link>
      </div>
      {notReady ? (
        <p className="acc-live-empty">Live users appear here after the next update.</p>
      ) : live.isError ? (
        <p className="acc-live-empty" role="alert">Could not load live users.</p>
      ) : !d ? (
        <p className="acc-live-empty" aria-busy="true">Checking who is online…</p>
      ) : (
        <div className="acc-live-body">
          <div className="acc-live-counts">
            <div className="acc-live-count">
              <span className="acc-live-num">{fmtNum(d.usersOnline)}</span>
              <span className="acc-live-cap">{d.usersOnline === 1 ? 'user signed in' : 'users signed in'}</span>
            </div>
            <div className="acc-live-count">
              <span className="acc-live-num">{fmtNum(d.visitorsOnline)}</span>
              <span className="acc-live-cap">{d.visitorsOnline === 1 ? 'website visitor' : 'website visitors'}</span>
            </div>
          </div>
          {d.users.length === 0 ? (
            <p className="acc-live-empty">Nobody signed in right now.</p>
          ) : (
            <ul className="acc-live-people" aria-label="Signed in now">
              {d.users.slice(0, 6).map((u) => (
                <li key={u.userId} className="acc-live-person">
                  <span className="avatar" aria-hidden>{initials(u.name)}</span>
                  <span className="acc-live-who">
                    <span className="acc-live-name">{u.name}</span>
                    <span className="acc-live-where">
                      <PlatformIcon platform={u.platform} />
                      {[u.firmName, u.path ? pageName(u.path) : null].filter(Boolean).join(' · ')}
                    </span>
                  </span>
                </li>
              ))}
              {d.users.length > 6 && (
                <li className="acc-live-more"><Link to="/admin/live">+{d.users.length - 6} more</Link></li>
              )}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}

export const initials = (name: string) =>
  name.replace(/^(adv\.?|advocate)\s+/i, '').split(/\s+/).filter(Boolean).map((s) => s[0]!.toUpperCase()).slice(0, 2).join('') || '?';

/** /app/cases/123 → "Cases", /app/draft → "Draft". */
export function pageName(path: string): string {
  const seg = path.replace(/^\/(app|admin)\//, '').split(/[/?#]/)[0] ?? '';
  if (!seg || path === '/') return 'Home page';
  const s = seg.replace(/-/g, ' ');
  return s.charAt(0).toUpperCase() + s.slice(1);
}
