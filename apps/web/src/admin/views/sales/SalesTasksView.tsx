import { useState } from 'react';
import { Skeleton } from '@lexdraft/ui';
import { errorText, useSalesMeta, useTasks } from '../../sales-queries';
import { SalesHeader } from '../../sales/SalesHeader';
import { TaskItem } from './LeadPanel';

// Open follow-up tasks: made by automations, flows (Manual steps) or by hand.

export default function SalesTasksView() {
  const [mine, setMine] = useState(false);
  const [showDone, setShowDone] = useState(false);
  const tasks = useTasks(mine, showDone);
  const meta = useSalesMeta();
  const all = tasks.data ?? [];
  const manual = all.filter((t) => t.kind === 'MANUAL_MESSAGE' && !t.done);
  const other = all.filter((t) => !manual.includes(t));
  const who = (id: string | null) => (id ? meta.data?.team.find((m) => m.id === id)?.name ?? 'Someone' : 'Nobody');

  return (
    <div className="col" style={{ gap: 20 }}>
      <SalesHeader title="Tasks" intro="Calls, follow-ups and WhatsApp messages to send by hand. Tick a task when it is done."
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
        <>
          {/* The server sends at most 300 tasks (pipeline.service listTasks). */}
          {all.length >= 300 && <p className="muted body-sm" role="note">Showing the first 300 tasks (soonest due first); the counts are of these.</p>}
          {manual.length > 0 && (
            <section className="card" style={{ padding: '6px 14px' }} aria-label="Messages to send by hand">
              <h2 style={{ fontSize: 14, fontWeight: 600, margin: '8px 0 0' }}>Send by hand ({manual.length})</h2>
              <p className="muted" style={{ fontSize: 12, margin: '2px 0 0' }}>A flow’s Manual step: open WhatsApp, send the message from your phone, then mark it sent. The flow carries on.</p>
              <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
                {manual.map((t) => <TaskItem key={t.id} task={t} assignee={who(t.assignedToId)} leadLink />)}
              </ul>
            </section>
          )}
          {other.length > 0 && (
            <section className="card" style={{ padding: '6px 14px' }} aria-label="Tasks">
              <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
                {other.map((t) => <TaskItem key={t.id} task={t} assignee={who(t.assignedToId)} leadLink />)}
              </ul>
            </section>
          )}
        </>
      )}
    </div>
  );
}
