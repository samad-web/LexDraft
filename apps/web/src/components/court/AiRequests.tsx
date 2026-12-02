import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNet } from '@/lib/connectivity';
import { useAuthStore } from '@/store/auth';
import { getStore } from '@/lib/court/store';
import type { SavedCase } from '@/lib/court/prepare';
import {
  draftNavState, listAiRequests, removeAiRequest, suggestPaper, suggestedBrief, useAiRequests, type AiRequest,
} from '@/lib/court/ai-requests';

// court-mode-ai-queue: drafting requests written in court, and suggested papers
// for today's hearings. Both open the Draft page filled in — one tap, with the
// normal questions and credit estimate. Nothing runs or costs credits by itself.

function useOpenDraft() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  return async (c: SavedCase['case'], brief: string, requestId?: string) => {
    const store = await getStore();
    if (store && requestId) await removeAiRequest(store, requestId);
    await qc.invalidateQueries({ queryKey: ['court', 'ai-requests'] });
    navigate('/app/draft', { state: draftNavState(c, brief) });
  };
}

/** The requests written in court for one case (Court Mode case page). */
export function CaseAiRequests({ caseId, savedCase }: { caseId: string; savedCase: SavedCase['case'] }) {
  const qc = useQueryClient();
  const offline = useNet((s) => s.status === 'offline');
  const open = useOpenDraft();
  const items = useQuery({
    queryKey: ['court', 'ai-requests', caseId],
    networkMode: 'always',
    queryFn: async () => { const st = await getStore(); return st ? listAiRequests(st, caseId) : []; },
  });
  if (!items.data?.length) return null;
  return (
    <ul className="col" style={{ gap: 6, margin: '12px 0 0', padding: 0, listStyle: 'none' }}>
      {items.data.map((r: AiRequest) => (
        <li key={r.id} className="row" style={{ justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
          <span className="body-sm" style={{ minWidth: 0, overflowWrap: 'anywhere' }}>AI request: {r.text.slice(0, 80)} · <strong>{offline ? 'Draft it when you have signal' : 'Ready to draft'}</strong></span>
          <span className="row" style={{ gap: 6 }}>
            <button type="button" className="btn btn-sm btn-primary" disabled={offline} onClick={() => void open(savedCase, r.text, r.id)}>Draft now</button>
            <button type="button" className="btn btn-sm" onClick={() => void getStore().then((st) => st && removeAiRequest(st, r.id)).then(() => qc.invalidateQueries({ queryKey: ['court', 'ai-requests'] }))}>Delete</button>
          </span>
        </li>
      ))}
    </ul>
  );
}

/** Suggested paper for a hearing today (Court Mode board). */
export function SuggestedPaper({ c, hearing }: { c: SavedCase['case']; hearing?: { date: string; time: string; court: string; purpose: string } }) {
  const offline = useNet((s) => s.status === 'offline');
  const open = useOpenDraft();
  const paper = suggestPaper(hearing?.purpose);
  return (
    <div className="row" style={{ justifyContent: 'space-between', gap: 8, padding: '6px 14px 0' }}>
      <span className="body-sm muted">Suggested: {paper}</span>
      <button type="button" className="btn btn-sm" disabled={offline} title={offline ? 'Needs internet' : undefined}
        onClick={() => void open(c, suggestedBrief(paper, c, hearing))}>Draft now</button>
    </div>
  );
}

/** App-wide: once there is signal, remind about requests written in court. */
export function AiRequestsBar() {
  const online = useNet((s) => s.status === 'online');
  const signedIn = useAuthStore((s) => !!s.token);
  const count = useAiRequests((s) => s.count);
  const navigate = useNavigate();
  useEffect(() => { if (signedIn) void getStore().then((st) => st && listAiRequests(st)); }, [signedIn]);
  if (!online || !signedIn || count === 0) return null;
  const openFirst = async () => {
    const st = await getStore();
    const [first] = st ? await listAiRequests(st) : [];
    if (first) navigate(`/app/court/${first.caseId}`);
  };
  return (
    <div role="status" aria-live="polite" className="row" style={{ justifyContent: 'center', gap: 10, padding: '6px 16px', background: 'var(--bg-surface-2)', fontSize: 13 }}>
      <span>{count} drafting request{count === 1 ? '' : 's'} from court</span>
      <button type="button" className="btn btn-sm" onClick={() => void openFirst()}>Open</button>
    </div>
  );
}
