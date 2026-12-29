import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { WaFlow } from '@lexdraft/types';
import { Modal } from '@/components/Modal';
import { errorText, salesApi, salesKeys, useSalesMutation, useSalesSettings, type FlowTestFacts, type FlowTestStart } from '../sales-queries';
import { fmtDateTime } from './describe';

// "Test on my phone": the whole flow on your own number, now
// (POST /admin/sales/flows/:id/test-run, services/sales/flow-test.ts).
// Real WhatsApp messages; waits skipped; the run's steps update live below.

type Choice<T> = { label: string; value: T | undefined };
const ACCOUNT: Choice<FlowTestFacts['accountType']>[] = [
  { label: 'As the lead is', value: undefined }, { label: 'Solo advocate', value: 'advocate' }, { label: 'Chambers', value: 'chambers' },
  { label: 'Firm', value: 'firm' }, { label: 'Law student', value: 'student' },
];
const CAME_FROM: Choice<string>[] = [
  { label: 'As the lead is', value: undefined }, { label: 'Meta ads (Instagram / Facebook)', value: 'paid_social' },
  { label: 'Google ads', value: 'paid_search' }, { label: 'Google search', value: 'organic_search' }, { label: 'WhatsApp', value: 'whatsapp' },
  { label: 'Referral', value: 'referral' }, { label: 'Direct', value: 'direct' },
];
const TOPIC: Choice<string>[] = [{ label: 'As the lead is', value: undefined }, { label: 'Section 138 (cheque bounce)', value: 's138' }];
const DEMO: Choice<boolean>[] = [{ label: 'As the lead is', value: undefined }, { label: 'Has a demo booked', value: true }, { label: 'No demo', value: false }];
const DRAFTS: Choice<{ drafts: number; draftsSincePaid: number }>[] = [
  { label: 'As the lead is', value: undefined }, { label: 'No draft yet', value: { drafts: 0, draftsSincePaid: 0 } },
  { label: 'A draft before paying', value: { drafts: 1, draftsSincePaid: 0 } }, { label: 'A draft after paying', value: { drafts: 1, draftsSincePaid: 1 } },
];

function Pick<T>({ label, options, index, onChange }: { label: string; options: Choice<T>[]; index: number; onChange: (i: number) => void }) {
  return (
    <label className="col" style={{ gap: 4, fontSize: 13, flex: '1 1 180px' }}>{label}
      <select className="input" value={index} onChange={(e) => onChange(Number(e.target.value))}>
        {options.map((o, i) => <option key={o.label} value={i}>{o.label}</option>)}
      </select>
    </label>
  );
}

const ENDED = new Set(['COMPLETED', 'STOPPED', 'FAILED']);

export function FlowTestDialog({ flow, onClose }: { flow: WaFlow; onClose: () => void }) {
  const settings = useSalesSettings();
  const [phone, setPhone] = useState(settings.data?.testPhone ?? '');
  const [own, setOwn] = useState(false);
  const [account, setAccount] = useState(0);
  const [cameFrom, setCameFrom] = useState(0);
  const [topic, setTopic] = useState(0);
  const [demo, setDemo] = useState(0);
  const [drafts, setDrafts] = useState(0);
  const [replyWait, setReplyWait] = useState(90);
  const [error, setError] = useState<string | null>(null);
  const [started, setStarted] = useState<FlowTestStart | null>(null);
  const start = useSalesMutation((b: Parameters<typeof salesApi.testFlow>[1]) => salesApi.testFlow(flow.id, b), [salesKeys.runs(flow.id)]);

  const runs = useQuery({
    queryKey: salesKeys.runs(flow.id), queryFn: () => salesApi.runs(flow.id), enabled: !!started,
    refetchInterval: (q) => (ENDED.has(q.state.data?.find((r) => r.id === started?.runId)?.status ?? '') ? false : 3000),
  });
  const run = runs.data?.find((r) => r.id === started?.runId) ?? null;
  const done = !!run && ENDED.has(run.status);
  const steps = useQuery({
    queryKey: salesKeys.runSteps(started?.runId ?? ''), queryFn: () => salesApi.runSteps(started!.runId), enabled: !!started,
    // Keeps polling while open: the delivery check adds "not delivered" lines after the run ends.
    refetchInterval: done ? 5000 : 3000,
  });

  function facts(): FlowTestFacts {
    const f: FlowTestFacts = {};
    if (ACCOUNT[account]!.value !== undefined) f.accountType = ACCOUNT[account]!.value;
    if (CAME_FROM[cameFrom]!.value !== undefined) f.channel = CAME_FROM[cameFrom]!.value;
    if (TOPIC[topic]!.value !== undefined) f.topic = TOPIC[topic]!.value;
    if (DEMO[demo]!.value !== undefined) f.hasDemo = DEMO[demo]!.value;
    const d = DRAFTS[drafts]!.value;
    if (d) { f.drafts = d.drafts; f.draftsSincePaid = d.draftsSincePaid; }
    return f;
  }

  return (
    <Modal open onClose={onClose} title={`Test on my phone: ${flow.name}`} width={560}
      onSubmit={(e) => {
        e.preventDefault();
        setError(null);
        start.mutate({ phone: phone.trim(), ownNumber: true, facts: facts(), replyWaitSeconds: replyWait }, {
          onSuccess: (r) => setStarted(r),
          onError: (err) => setError(errorText(err, 'Test not started')),
        });
      }}
      footer={<>
        <button type="button" className="btn" onClick={onClose}>{started ? 'Close (the test carries on)' : 'Cancel'}</button>
        {!started && (
          <button type="submit" className="btn btn-primary" disabled={start.isPending || !own || phone.trim().length < 8}>
            {start.isPending ? 'Starting…' : 'Start the test'}
          </button>
        )}
      </>}>
      {!started ? (
        <div className="col" style={{ gap: 12 }}>
          <p className="body-sm" style={{ margin: 0 }}>
            Runs this flow from start to finish now, with real WhatsApp messages. Waits are skipped, and messages go one after another, day or night.
          </p>
          <label className="col" style={{ gap: 4, fontSize: 13 }}>Your WhatsApp number
            <input className="input" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+91 98765 43210" />
          </label>
          <fieldset className="col" style={{ gap: 8, border: 0, padding: 0, margin: 0 }}>
            <legend style={{ fontSize: 13, fontWeight: 600, marginBottom: 4 }}>Which path to test</legend>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              <Pick label="Office" options={ACCOUNT} index={account} onChange={setAccount} />
              <Pick label="Came from" options={CAME_FROM} index={cameFrom} onChange={setCameFrom} />
              <Pick label="Interested in" options={TOPIC} index={topic} onChange={setTopic} />
              <Pick label="Demo" options={DEMO} index={demo} onChange={setDemo} />
              <Pick label="Drafts" options={DRAFTS} index={drafts} onChange={setDrafts} />
            </div>
          </fieldset>
          <label className="col" style={{ gap: 4, fontSize: 13, maxWidth: 260 }}>Time to tap a reply button (seconds)
            <input className="input" type="number" min={0} max={300} value={replyWait} onChange={(e) => setReplyWait(Math.min(300, Math.max(0, Number(e.target.value) || 0)))} />
          </label>
          <p className="muted" style={{ fontSize: 12, margin: 0 }}>
            When a message with reply buttons arrives, tap one within that time to test the answer; otherwise the flow takes its “no reply” path.
            Tapping “Stop promotions” really stops tips for this number.
          </p>
          <label style={{ fontSize: 13 }}>
            <input type="checkbox" checked={own} onChange={(e) => setOwn(e.target.checked)} /> This is my own number. Record my yes to WhatsApp tips for it.
          </label>
          {error && <p role="alert" className="body-sm" style={{ margin: 0, fontWeight: 600 }}>{error}</p>}
        </div>
      ) : (
        <div className="col" style={{ gap: 10 }} aria-live="polite">
          <p className="body-sm" style={{ margin: 0 }}>
            Testing on lead <strong>{started.leadCode}</strong>{started.leadCreated ? ' (a new test lead)' : ''}.{' '}
            {done ? <>Finished: <strong>{run!.status.toLowerCase()}</strong>{run!.stopReason ? ` (${run!.stopReason})` : ''}.</> : 'Running… watch your phone.'}
          </p>
          <ol style={{ margin: 0, paddingLeft: 18, fontSize: 12, maxHeight: 320, overflow: 'auto' }}>
            {(steps.data ?? []).map((s) => (
              <li key={s.id}>{s.nodeType.replace('_', ' ')}: {s.outcome}{s.detail && !s.detail.startsWith('{') ? ` (${s.detail})` : ''} <span className="muted">{fmtDateTime(s.createdAt)}</span></li>
            ))}
          </ol>
          <p className="muted" style={{ fontSize: 12, margin: 0 }}>The test also shows under “Leads in this flow”. Closing this window does not stop it.</p>
        </div>
      )}
    </Modal>
  );
}
