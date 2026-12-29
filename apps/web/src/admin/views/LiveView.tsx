import { Link } from 'react-router-dom';
import { isNotReady, useLiveNow } from '../analytics/queries';
import { BarList, KpiSkeleton, KpiTile, LoadFailed, NotReady, Section, TableCard } from '../analytics/parts';
import { PlatformIcon } from '../analytics/PlatformIcon';
import { initials, pageName } from '../analytics/LiveStrip';
import { channelLabel, platformLabel } from '../analytics/channels';
import { fmtAgo, fmtNum } from '../analytics/format';

/** Live users (/admin/live): who is on DifAi in the last 5 minutes. Refreshes every 15 s while visible. */
export function LiveView() {
  const q = useLiveNow(15_000);
  const d = q.data;
  const byPlatform = d ? countBy(d.users.map((u) => u.platform)) : [];

  return (
    <div className="acc-page">
      <header className="acc-page-head">
        <div className="eyebrow">Right now</div>
        <h1 className="heading-xl">Live users</h1>
        <p className="acc-page-desc">Everyone using DifAi in the last 5 minutes, on the website and in the Android and iPhone apps. Updates by itself every 15 seconds.</p>
      </header>

      {isNotReady(q.error) ? <NotReady title="Live users appear after the next update" /> : q.isError ? <LoadFailed what="live users" onRetry={() => void q.refetch()} /> : !d ? <KpiSkeleton count={3} /> : (
        <>
          <div className="acc-kpis">
            <KpiTile label="Signed in now" icon="pulse" value={fmtNum(d.usersOnline)} note={`updated ${fmtAgo(d.at)}`} />
            <KpiTile label="Website visitors" icon="globe" value={fmtNum(d.visitorsOnline)} note="not signed in" />
            {byPlatform.map((p) => (
              <KpiTile key={p.key} label={platformLabel(p.key)} icon={p.key === 'web' ? 'monitor' : 'phone'} value={fmtNum(p.count)} note="signed in" />
            ))}
          </div>

          <Section id="lv-users" title="Who is signed in">
            <TableCard
              title={`${fmtNum(d.users.length)} ${d.users.length === 1 ? 'person' : 'people'}`}
              csv={{ filename: `difai-live-${d.at.slice(0, 16).replace(/[:T]/g, '-')}`, headers: ['Name', 'Email', 'Firm', 'Platform', 'Page', 'Last seen'], rows: d.users, toRow: (u) => [u.name, u.email, u.firmName ?? '', platformLabel(u.platform), u.path ?? '', u.lastSeenAt] }}
            >
              {d.users.length === 0 ? <div className="acc-empty">Nobody is signed in right now.</div> : (
                <table className="tbl acc-tbl">
                  <thead>
                    <tr>
                      <th scope="col">Person</th>
                      <th scope="col">Firm</th>
                      <th scope="col">Using</th>
                      <th scope="col">On page</th>
                      <th scope="col">Last seen</th>
                    </tr>
                  </thead>
                  <tbody>
                    {d.users.map((u) => (
                      <tr key={u.userId}>
                        <td>
                          <div className="acc-person">
                            <span className="avatar" aria-hidden>{initials(u.name)}</span>
                            <span>
                              <Link to={`/admin/users?q=${encodeURIComponent(u.email)}`} className="acc-cell-title">{u.name}</Link>
                              <span className="acc-cell-sub">{u.email}</span>
                            </span>
                          </div>
                        </td>
                        <td>{u.firmName ?? '—'}</td>
                        <td><PlatformIcon platform={u.platform} withText /></td>
                        <td>{u.path ? <span title={u.path}>{pageName(u.path)}</span> : '—'}</td>
                        <td className="tabular">{fmtAgo(u.lastSeenAt)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </TableCard>
          </Section>

          <Section id="lv-more" title="What they are looking at">
            <div className="acc-grid-2">
              <div className="card acc-tablecard">
                <div className="acc-tablecard-head"><h3 className="acc-card-title">Pages open now</h3></div>
                <BarList label="Pages open now" empty="No pages open." format={fmtNum} rows={d.pages.map((p) => ({ key: p.path, label: <span className="mono acc-path">{p.path}</span>, value: p.count }))} />
              </div>
              <div className="card acc-tablecard">
                <div className="acc-tablecard-head"><h3 className="acc-card-title">Visitors came from</h3></div>
                <BarList label="Live visitors by channel" empty="No visitors right now." format={fmtNum} rows={d.channels.map((c) => ({ key: c.channel, label: channelLabel(c.channel), value: c.count }))} />
              </div>
            </div>
          </Section>
        </>
      )}
    </div>
  );
}

function countBy(keys: string[]): Array<{ key: string; count: number }> {
  const m = new Map<string, number>();
  for (const k of keys) m.set(k, (m.get(k) ?? 0) + 1);
  return [...m.entries()].map(([key, count]) => ({ key, count })).sort((a, b) => b.count - a.count);
}
