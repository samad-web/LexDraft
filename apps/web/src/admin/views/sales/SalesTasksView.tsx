import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Skeleton } from '@lexdraft/ui';
import { useUIStore } from '@/store/ui';
import { LEAD_VIEWS, errorText, salesApi, useSalesMeta, useSalesMutation, useTasks } from '../../sales-queries';
import { fmtDateTime } from '../../sales/describe';
import { SalesHeader } from '../../sales/SalesHeader';

// Open follow-up tasks: made by automations, flows or by hand.

export default function SalesTasksView() {
  const [mine, setMine] = useState(false);
  const [showDone, setShowDone] = useState(false);
  const tasks = useTasks(mine, showDone);
  const meta = useSalesMeta();
  const showToast = useUIStore((s) => s.showToast);
  const toggle = useSalesMutation((b: { id: string; done: boolean }) => salesApi.setTaskDone(b.id, b.done), LEAD_VIEWS);
  const now = Date.now();
  const who = (id: string | null) => (id ? meta.data?.team.find((m) => m.id === id)?.name ?? 'Someone' : 'Nobody');

  return (
    <div className="col" style={{ gap: 20 }}>
      <SalesHeader title="Tasks" intro="Calls and follow-ups to do. Tick a task when it is done."
        actions={<>
          <label style={{ fontSize: 13, display: 'flex', gap: 6, alignItems: 'center' }}>
            <input type="checkbox" checked={mine} onChange={(e) => setMine(e.target.checked)} /> Mine only
          </label>
          <label style={{ fontSize: 13, display: 'flex', gap: 6, alignItems: 'center' }}>
            <input type="checkbox" checked={showDone} onChange={(e) => setShowDone(e.target.checked)} /> Show done
          </label>
        </>} />
      {tasks.isLoading ? (
        <div className="col">{Array.from({ length: 5 }, (_, i) => <Skeleton key={i} height={52} />)}</div>
      ) : tasks.isError ? (
        <p role="alert" className="body-sm">{errorText(tasks.error, 'Couldn’t load the tasks.')}</p>
      ) : (tasks.data ?? []).length === 0 ? (
        <p className="muted body-sm">Nothing to do right now.</p>
      ) : (
        <ul className="card" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
          {tasks.data!.map((t) => {
            const late = !t.done && new Date(t.dueAt).getTime() < now;
            return (
              <li key={t.id} style={{ display: 'flex', gap: 12, alignItems: 'center', padding: '10px 14px', borderBottom: '1px solid var(--border-subtle)' }}>
                <input type="checkbox" aria-label={`Done: ${t.title}`} checked={t.done}
                  onChange={(e) => toggle.mutate({ id: t.id, done: e.target.checked }, { onError: (err) => showToast({ type: 'vermillion', text: errorText(err, 'Couldn’t save') }) })} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 14, textDecoration: t.done ? 'line-through' : undefined }}>{t.title}</div>
                  <div className="muted" style={{ fontSize: 12 }}>
                    {late ? <strong style={{ color: 'var(--text-primary)' }}>Late · </strong> : null}
                    Due {fmtDateTime(t.dueAt)}{t.priority === 'HIGH' ? ' · high priority' : ''} · {who(t.assignedToId)}
                  </div>
                </div>
                {t.leadId && <Link className="btn btn-ghost btn-sm" to={`/admin/sales?lead=${t.leadId}`}>{t.leadName ?? 'Open lead'}</Link>}
                {!t.leadId && t.firmId && <Link className="btn btn-ghost btn-sm" to={`/admin/firms/${t.firmId}`}>Open firm</Link>}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
