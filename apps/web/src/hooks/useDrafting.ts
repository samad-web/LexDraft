import { useCallback, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  DraftLock,
  DraftRequest,
  DraftResponse,
  DraftPipelineRequest,
  DraftPipelineResponse,
  AutoDraftRequest,
  AutoDraftResponse,
  DraftChatRequest,
  DraftChatResponse,
  ExtractDraftFieldsRequest,
  ExtractDraftFieldsResponse,
} from '@lexdraft/types';
import { api, apiClient } from '@/lib/api';
import { useAuthStore } from '@/store/auth';
import { useUIStore } from '@/store/ui';

export type LlmProvider = 'xai' | 'anthropic';

/**
 * The one-input auto draft: the advocate gives only a plain-language brief
 * (typed or dictated). The server decides the document type, resolves BNS/BNSS
 * sections, and drafts it — no tab-picking, no form. Returns the triage decision
 * plus the grounded pipeline result.
 */
export function useAutoDraft() {
  return useMutation({
    mutationFn: (req: AutoDraftRequest) =>
      api.post<AutoDraftResponse>('/drafting/auto', req),
  });
}

/**
 * Conversational drafting chat. The advocate talks in plain words; the server
 * routes intent (greeting / question / off-topic / ready-to-draft), replies
 * naturally, and only runs the grounded drafting engine when there's a real
 * matter. Returns the reply plus an optional grounded draft.
 */
export function useDraftChat() {
  return useMutation({
    mutationFn: (req: DraftChatRequest) =>
      api.post<DraftChatResponse>('/drafting/chat', req),
  });
}

/** A draft that finished on the server after the advocate left (closed tab,
 *  lost signal) and was saved to My drafts; not opened yet. */
export interface AwayDraft {
  notificationId: string;
  draftId: string;
  docType: string;
  finishedAt: string;
}

/** Drafts that finished in the background since the advocate left. */
export function useAwayDrafts() {
  return useQuery({
    queryKey: ['drafting', 'away'],
    queryFn: () => api.get<{ items: AwayDraft[] }>('/drafting/away'),
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
  });
}

/** Marks a finished-while-away draft seen (its bell notification read). */
export function useDismissAwayDraft() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (notificationId: string) => api.post(`/notifications/${notificationId}/read`),
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: ['drafting', 'away'] });
      void qc.invalidateQueries({ queryKey: ['notifications'] });
    },
  });
}

/** A section hit from the offence-KB search (for the add/swap-section control). */
export interface KbSectionHit {
  id: string;
  citation: string;
  offenceName: string;
  law: string;
  section: string;
  sectionTitle: string;
  verified: boolean;
  status: string;
}

/** Search the offence knowledge base for sections to add/swap by hand. */
export function useKbSectionSearch() {
  return useMutation({
    mutationFn: (q: string) =>
      api.get<{ items: KbSectionHit[] }>(`/drafting/kb/search?q=${encodeURIComponent(q)}`),
  });
}

/**
 * Runs the grounded four-stage pipeline (reason -> BNS/BNSS sections -> draft
 * -> audit). The advocate types/dictates a plain-language matter and gets back
 * KB-grounded sections, drafted blocks, and a self-audit verdict. Export must
 * be disabled while `data.blocked` is true.
 */
export function usePipelineDraft() {
  return useMutation({
    mutationFn: (req: DraftPipelineRequest) =>
      api.post<DraftPipelineResponse>('/drafting/pipeline', req),
  });
}

export function useGenerateDraft() {
  return useMutation({
    mutationFn: (req: DraftRequest & { provider?: LlmProvider }) =>
      api.post<DraftResponse>('/drafting/generate', req),
  });
}

/** Extract structured field values from a free-form (typed/dictated) brief. */
export function useExtractDraftFields() {
  return useMutation({
    mutationFn: (req: ExtractDraftFieldsRequest) =>
      api.post<ExtractDraftFieldsResponse>('/drafting/extract-fields', req),
  });
}

/** A pipeline stage reported by the drafting agent (plan/draft/review/refine). */
export interface DraftStageInfo {
  stage: 'plan' | 'draft' | 'review' | 'refine' | 'done';
  label: string;
  detail?: string;
}

interface StreamState {
  text: string;
  isStreaming: boolean;
  error: string | null;
  data: DraftResponse | null;
  /** Latest agent stage, or null for the single-shot (non-agent) path. */
  stage: DraftStageInfo | null;
  /** Stop pressed; waiting for the server to take the cancel. */
  stopping?: boolean;
  /** The advocate stopped this draft: `text` is the part they got (and paid for). */
  stopped?: boolean;
}

const INITIAL: StreamState = { text: '', isStreaming: false, error: null, data: null, stage: null };

/** One draft run in flight: its id (for an explicit cancel) and its connection. */
export interface StreamRun { id: string; controller: AbortController }

/**
 * A deliberate Stop: tell the server first (so the draft is not carried on in
 * the background and only the words already sent are charged), then drop the
 * connection. Waits at most `waitMs` for the cancel; offline, the server sees
 * a lost connection instead.
 */
export async function stopRun(
  run: StreamRun,
  cancel: (runId: string) => Promise<unknown>,
  waitMs = 3000,
): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      cancel(run.id),
      new Promise((r) => { timer = setTimeout(r, waitMs); }),
    ]);
  } catch { /* offline: the server sees a lost connection instead */ }
  finally { if (timer) clearTimeout(timer); }
  run.controller.abort();
}

/**
 * Streams generation deltas from the API. State updates on every chunk so the
 * preview can show the document being written in real time.
 */
/** A uuid for one draft run (crypto.randomUUID is missing on old webviews). */
export function newRunId(): string {
  const c = globalThis.crypto;
  if (c && typeof c.randomUUID === 'function') return c.randomUUID();
  const b = new Uint8Array(16);
  if (c && typeof c.getRandomValues === 'function') c.getRandomValues(b);
  else for (let i = 0; i < 16; i++) b[i] = Math.floor(Math.random() * 256);
  b[6] = (b[6]! & 0x0f) | 0x40;
  b[8] = (b[8]! & 0x3f) | 0x80;
  const h = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

export function useStreamDraft() {
  const [state, setState] = useState<StreamState>(INITIAL);
  // The run in flight: its id (for an explicit cancel) and its connection.
  const runRef = useRef<StreamRun | null>(null);

  const reset = useCallback(() => setState(INITIAL), []);

  /** Populate the preview from a saved draft without making an API call. */
  const seed = useCallback((data: DraftResponse) => {
    setState({ text: data.text, isStreaming: false, error: null, data, stage: null });
  }, []);

  const generate = useCallback(
    async (
      req: DraftRequest & { provider?: LlmProvider },
      opts?: { agent?: boolean },
    ) => {
    setState({ text: '', isStreaming: true, error: null, data: null, stage: null });
    // If the connection drops (closed tab, lost signal) the server finishes
    // the draft in the background and saves it to My drafts; a Stop sends
    // this run id to /drafting/cancel first, so a deliberate stop is not
    // carried on.
    const run: StreamRun = { id: newRunId(), controller: new AbortController() };
    runRef.current = run;
    const baseURL = apiClient.defaults.baseURL ?? '';
    const token = useAuthStore.getState().token;
    // Agent mode runs the plan→draft→review→refine pipeline; the default path
    // is the single-shot stream. Both share the same SSE event contract.
    const endpoint = opts?.agent ? '/api/drafting/agent/stream' : '/api/drafting/generate/stream';

    let response: Response;
    try {
      response = await fetch(`${baseURL}${endpoint}`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          ...(token ? { authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ ...req, runId: run.id }),
        signal: run.controller.signal,
      });
    } catch (err) {
      if (run.controller.signal.aborted) return; // stopped on purpose
      setState({
        text: '',
        isStreaming: false,
        error: err instanceof Error ? err.message : 'Network error',
        data: null,
        stage: null,
      });
      return;
    }

    if (!response.ok || !response.body) {
      const msg = await response.text().catch(() => '');
      // Out of AI credits: the same sheet the axios interceptor opens.
      if (response.status === 402) {
        try {
          const j = JSON.parse(msg) as { code?: string; details?: { balance?: number; needed?: number; resetsAt?: string } };
          if (j.code === 'credits_exhausted') {
            useUIStore.getState().showCapPrompt({
              kind: 'credits', cap: Number(j.details?.balance ?? 0), used: Number(j.details?.needed ?? 1),
              ...(j.details?.resetsAt ? { resetsAt: j.details.resetsAt } : {}), planTier: null,
            });
          }
        } catch { /* not JSON */ }
      }
      setState({
        text: '',
        isStreaming: false,
        error: msg || `Request failed (${response.status})`,
        data: null,
        stage: null,
      });
      return;
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let acc = '';
    let locked: DraftLock | undefined;

    // Standard streaming-reader pattern; loop exits on `done`.
    // eslint-disable-next-line no-constant-condition
    while (true) {
      let chunk: ReadableStreamReadResult<Uint8Array>;
      try {
        chunk = await reader.read();
      } catch (err) {
        if (run.controller.signal.aborted) break; // stopped on purpose
        throw err;
      }
      const { value, done } = chunk;
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      let sep = buffer.indexOf('\n\n');
      while (sep !== -1) {
        const frame = buffer.slice(0, sep);
        buffer = buffer.slice(sep + 2);
        sep = buffer.indexOf('\n\n');

        let event = 'message';
        let data = '';
        for (const line of frame.split('\n')) {
          if (line.startsWith('event:')) event = line.slice(6).trim();
          else if (line.startsWith('data:')) data += line.slice(5).trim();
        }
        if (!data) continue;

        try {
          const payload = JSON.parse(data);
          if (event === 'delta' && typeof payload.text === 'string') {
            acc += payload.text;
            setState((prev) => ({ ...prev, text: acc }));
          } else if (event === 'stage' && typeof payload.stage === 'string') {
            // Agent-only progress event. Clear it on the terminal 'done' stage
            // so the stage chip disappears once the document is final.
            setState((prev) => ({
              ...prev,
              stage: payload.stage === 'done' ? null : (payload as DraftStageInfo),
            }));
          } else if (event === 'locked' && typeof payload.draftKey === 'string') {
            // Pages past the credit balance were held back on the server.
            locked = { draftKey: payload.draftKey, lockedCredits: Number(payload.lockedCredits) };
            acc += `\n\n${String(payload.notice ?? '')}`;
            setState((prev) => ({ ...prev, text: acc }));
          } else if (event === 'done') {
            setState({
              text: acc,
              isStreaming: false,
              error: null,
              data: { docType: req.docType, text: acc, generatedAt: payload.generatedAt, ...(locked ? { locked } : {}) },
              stage: null,
            });
          } else if (event === 'cancelled') {
            setState((prev) => ({ ...prev, isStreaming: false, stage: null }));
          } else if (event === 'error') {
            setState({
              text: acc,
              isStreaming: false,
              error: typeof payload.message === 'string' ? payload.message : 'Generation failed',
              data: null,
              stage: null,
            });
          }
        } catch {
          // ignore malformed frames
        }
      }
    }
  }, []);

  /**
   * Stop the draft on purpose (the Stop button): not carried on in the
   * background; the words already shown are charged. Tells the server first,
   * then drops the connection. The partial text stays on screen.
   */
  const stop = useCallback(async () => {
    const run = runRef.current;
    if (!run) return;
    runRef.current = null;
    setState((prev) => (prev.isStreaming ? { ...prev, stopping: true } : prev));
    await stopRun(run, (runId) => api.post('/drafting/cancel', { runId }));
    // A new draft started meanwhile: leave its state alone.
    if (runRef.current) return;
    // A draft that finished while the cancel was on its way is a whole draft.
    setState((prev) => (prev.data
      ? { ...prev, stopping: false }
      : { ...prev, isStreaming: false, stage: null, stopping: false, stopped: true }));
  }, []);

  return { ...state, generate, reset, seed, stop };
}
