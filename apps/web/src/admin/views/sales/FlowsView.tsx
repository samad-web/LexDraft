import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Skeleton } from '@lexdraft/ui';
import type { WaFlow } from '@lexdraft/types';
import { Modal } from '@/components/Modal';
import { useUIStore } from '@/store/ui';
import { errorText, problemsFrom, salesApi, salesKeys, useFlows, useSalesMutation } from '../../sales-queries';
import { fmtDateTime } from '../../sales/describe';
import { Switch } from '../../sales/editors';
import { SalesHeader } from '../../sales/SalesHeader';
import '../../sales/sales-ux.css';

// WhatsApp flows: step-by-step conversations (send, wait, ask, branch).

export default function FlowsView() {
  const flows = useFlows();
  const [adding, setAdding] = useState(false);

  return (
    <div className="col" style={{ gap: 20 }}>
      <SalesHeader title="WhatsApp flows"
        intro="A flow is a WhatsApp conversation in steps: send a message, wait, ask a question and follow the answer. It stops by itself when the lead pays, is lost, or says STOP."
        actions={<button type="button" className="btn btn-primary btn-sm" onClick={() => setAdding(true)}>New flow</button>} />
      {flows.isLoading ? (
        <div className="col">{Array.from({ length: 3 }, (_, i) => <Skeleton key={i} height={100} />)}</div>
      ) : flows.isError ? (
        <p role="alert" className="body-sm">{errorText(flows.error, 'Couldn’t load the flows.')}</p>
      ) : (flows.data ?? []).length === 0 ? (
        <p className="muted body-sm">No flows yet.</p>
      ) : (
        <div className="col stagger" style={{ gap: 12 }}>
          {flows.data!.map((f) => <FlowCard key={f.id} flow={f} />)}
        </div>
      )}
      {adding && <NewFlowModal onClose={() => setAdding(false)} />}
    </div>
  );
}

function FlowCard({ flow }: { flow: WaFlow }) {
  const showToast = useUIStore((s) => s.showToast);
  const [problems, setProblems] = useState<string[]>([]);
  const toggle = useSalesMutation((active: boolean) => salesApi.updateFlow(flow.id, { active }), [salesKeys.flows, salesKeys.flow(flow.id)]);
  const s = flow.stats;
  const steps = flow.graph.nodes.length;

  return (
    <article className="card" style={{ padding: 16, opacity: flow.active ? 1 : 0.8 }}>
      <div className="sales-card-head" style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <h2 style={{ fontSize: 15, fontWeight: 600, margin: 0 }}><Link to={`/admin/sales/wireflow?flow=${flow.id}`}>{flow.name}</Link></h2>
          {flow.description && <p className="muted" style={{ fontSize: 12, margin: '2px 0 0' }}>{flow.description}</p>}
        </div>
        <Switch on={flow.active} name={flow.name} disabled={toggle.isPending}
          onToggle={() => {
            setProblems([]);
            toggle.mutate(!flow.active, {
              onError: (err) => {
                const list = problemsFrom(err);
                if (list.length) setProblems(list);
                else showToast({ type: 'vermillion', text: errorText(err, 'Couldn’t change the flow') });
              },
            });
          }} />
        <Link className="btn btn-sm" to={`/admin/sales/wireflow?flow=${flow.id}`}>Open nodes</Link>
      </div>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 10 }}>
        <span className="badge">{steps} step{steps === 1 ? '' : 's'}</span>
        <span className="badge">{s.active} running</span>
        <span className="badge">{s.waiting} waiting for a reply</span>
        <span className="badge">{s.completed} finished</span>
        <span className="badge">{s.stopped} stopped</span>
        {s.failed > 0 && <span className="badge">{s.failed} failed</span>}
      </div>
      <p className="muted" style={{ fontSize: 11, margin: '8px 0 0' }}>Changed {fmtDateTime(flow.updatedAt)}</p>
      {problems.length > 0 && <ProblemList problems={problems} />}
    </article>
  );
}

/** What to fix before a flow can be switched on. */
export function ProblemList({ problems }: { problems: string[] }) {
  return (
    <div role="alert" style={{ marginTop: 10, padding: '8px 12px', border: '1px dashed var(--border-strong)', borderRadius: 'var(--radius-sm)', fontSize: 13 }}>
      <strong>Fix this first:</strong>
      <ul style={{ margin: '4px 0 0', paddingLeft: 18 }}>{problems.map((p, i) => <li key={i}>{p}</li>)}</ul>
    </div>
  );
}

/** Name a new flow; it is made switched off with only a Start node. */
export function NewFlowModal({ onClose, onCreated }: { onClose: () => void; onCreated?: (flow: WaFlow) => void }) {
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [error, setError] = useState<string | null>(null);
  const create = useSalesMutation((b: { name: string; description: string | null }) => salesApi.createFlow(b), [salesKeys.flows]);

  return (
    <Modal open onClose={onClose} title="New WhatsApp flow" width={480}
      onSubmit={(e) => {
        e.preventDefault();
        if (name.trim().length < 3) { setError('Give it a name of at least 3 letters.'); return; }
        create.mutate({ name: name.trim(), description: description.trim() || null }, {
          onSuccess: (f) => (onCreated ? onCreated(f) : navigate(`/admin/sales/wireflow?flow=${f.id}`)),
          onError: (err) => setError(errorText(err, 'Couldn’t make the flow')),
        });
      }}
      footer={<>
        <button type="button" className="btn" onClick={onClose}>Cancel</button>
        <button type="submit" className="btn btn-primary" disabled={create.isPending}>Make it</button>
      </>}>
      <div className="col" style={{ gap: 12 }}>
        <label className="col" style={{ gap: 4, fontSize: 13 }}>Name
          <input className="input" autoFocus value={name} maxLength={120} onChange={(e) => setName(e.target.value)} placeholder="Welcome new sign-ups" />
        </label>
        <label className="col" style={{ gap: 4, fontSize: 13 }}>What it is for (optional)
          <input className="input" value={description} maxLength={500} onChange={(e) => setDescription(e.target.value)} />
        </label>
        <p className="muted" style={{ fontSize: 12, margin: 0 }}>It starts switched off, with only a Start node. Add the next nodes with +.</p>
        {error && <p role="alert" className="body-sm" style={{ margin: 0, fontWeight: 600 }}>{error}</p>}
      </div>
    </Modal>
  );
}
