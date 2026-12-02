// court-mode-ai-queue (owner 2026-12-02): AI needs the internet. In court the
// advocate types the request; it is kept on the phone and never runs by itself.
// With signal, one tap opens the Draft page with the case and the request
// filled in — the normal questions and credit estimate follow. No credits are
// ever spent without the advocate.
import { create } from 'zustand';
import type { CourtStore } from './store';
import type { SavedCase } from './prepare';

export interface AiRequest { id: string; caseId: string; text: string; createdAt: number }
export const useAiRequests = create<{ count: number }>(() => ({ count: 0 }));

const keyOf = (id: string) => `ai-request:${id}`;

export async function listAiRequests(store: CourtStore, caseId?: string): Promise<AiRequest[]> {
  const items = (await store.list<AiRequest>('ai-request', caseId)).map((r) => r.value).sort((a, b) => a.createdAt - b.createdAt);
  if (caseId === undefined) useAiRequests.setState({ count: items.length });
  return items;
}

export async function addAiRequest(store: CourtStore, caseId: string, text: string): Promise<AiRequest> {
  const req: AiRequest = { id: crypto.randomUUID?.() ?? `${Date.now()}`, caseId, text: text.trim().slice(0, 4000), createdAt: Date.now() };
  await store.put({ key: keyOf(req.id), kind: 'ai-request', caseId, value: req });
  await listAiRequests(store);
  return req;
}

export async function removeAiRequest(store: CourtStore, id: string): Promise<void> {
  await store.remove([keyOf(id)]);
  await listAiRequests(store);
}

/** What the Draft page needs: the case (as "Draft for this case" sends it) + the request. */
export function draftNavState(c: SavedCase['case'], brief: string) {
  return {
    caseContext: { id: c.id, title: c.title, cnr: c.cnr, court: c.court, client: c.client, type: c.type, stage: c.stage },
    brief,
  };
}

/** A suggested paper for a hearing today, from its purpose. */
export function suggestPaper(purpose: string | undefined): string {
  const p = (purpose ?? '').toLowerCase();
  if (/argument|final hearing/.test(p)) return 'Written submissions';
  if (/evidence|cross|examination|witness/.test(p)) return 'List of witnesses';
  if (/bail/.test(p)) return 'Bail application';
  if (/counter|reply|objection/.test(p)) return 'Counter affidavit';
  return 'Adjournment memo';
}

export function suggestedBrief(paper: string, c: SavedCase['case'], hearing?: { date: string; time: string; court: string; purpose: string }): string {
  const when = hearing ? ` for the hearing on ${hearing.date}${hearing.time ? ` at ${hearing.time}` : ''}${hearing.purpose ? ` (${hearing.purpose})` : ''}` : '';
  return `${paper} in ${c.title}${c.court ? `, ${c.court}` : ''}${when}.`;
}
