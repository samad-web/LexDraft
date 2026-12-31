import crypto from 'node:crypto';
import type { DraftLock, IntakeDraft, IntakeState } from '@lexdraft/types';
import { countWords, WORDS_PER_CREDIT } from '../lib/credit-costs';
import { ConflictError } from '../lib/errors';
import { logger } from '../logger';
import { creditService, type CreditCtx } from './credit.service';
import { engineClient } from './engine-client.service';
import type { ClientWatch } from '../lib/client-watch';

/** A plain-text / pipeline draft is not saved anywhere: if the advocate never
 *  received it (closed the tab, the gateway timed out), its charge is given
 *  back (code review item 24). Intake drafts are saved in the matter instead,
 *  so they keep their charge and reopen from My drafts. */
function refundIfUndelivered(client: ClientWatch | undefined, draftKey: string): void {
  client?.onGone(() => {
    void creditService.refundDraft(draftKey)
      .catch((err) => logger.error({ err, draftKey }, 'draft refund after a lost client failed'));
  });
}

// =============================================================================
// Drafted pages beyond the credit balance are LOCKED (features/ai-credits.md).
// The cut happens here, server-side, before anything is sent: the browser only
// ever gets the paid pages (JSON blocks, .docx and text alike). The full
// intake draft stays in the matter on the server; a plain-text draft's full
// text is kept in metered_drafts.payload until it is unlocked.
// =============================================================================

/** Every cut copy carries this, so a locked draft is recognised wherever it goes. */
export const LOCK_MARKER = '[The rest of this draft is locked';

/** 409 draft_locked: a cut (locked) draft can't be saved, signed or filed. */
export function assertNotLocked(...texts: Array<string | null | undefined>): void {
  if (texts.some((t) => t?.includes(LOCK_MARKER))) {
    throw new ConflictError('Part of this draft is locked. Unlock it from Plan & Billing before saving, signing or filing it.', { code: 'draft_locked' });
  }
}

export function lockNotice(credits: number): string {
  const n = credits === 1 ? '1 credit' : `${credits} credits`;
  // No "from Plan & Billing": this text also shows inside the iPhone app,
  // which has no billing page (App Store 3.1.1); the draft's Unlock card
  // unlocks it in place on the website and in the app.
  return `${LOCK_MARKER}: about ${Math.ceil(credits)} more page${Math.ceil(credits) === 1 ? '' : 's'}. Unlock it with ${n}.]`;
}

/** Keeps whole blocks while they fit in `paidWords`; always at least one cut. */
export function cutBlocks<T extends { text: string }>(blocks: T[], paidWords: number): { kept: T[]; cutAt: number | null } {
  let used = 0;
  for (let i = 0; i < blocks.length; i++) {
    used += countWords(blocks[i]!.text);
    if (used > paidWords) return { kept: blocks.slice(0, i), cutAt: i };
  }
  return { kept: blocks, cutAt: null };
}

/** Plain text cut at the last paragraph break that fits (else a word boundary). */
export function cutText(text: string, paidWords: number): { text: string; cut: boolean } {
  if (countWords(text) <= paidWords) return { text, cut: false };
  const paras = text.split(/(\n\s*\n)/);
  let out = '';
  let used = 0;
  for (const p of paras) {
    const w = countWords(p);
    if (used + w > paidWords) break;
    out += p;
    used += w;
  }
  if (!out.trim()) out = (text.match(/\S+\s*/g) ?? []).slice(0, Math.max(0, Math.floor(paidWords))).join('');
  return { text: out.trimEnd(), cut: true };
}

/** A record of drafted blocks (pipeline output), cut in key order. */
export function cutRecord(rec: Record<string, string>, paidWords: number): { rec: Record<string, string>; cut: boolean } {
  const entries = Object.entries(rec);
  const { kept, cutAt } = cutBlocks(entries.map(([key, text]) => ({ key, text })), paidWords);
  return { rec: Object.fromEntries(kept.map((b) => [b.key, b.text])), cut: cutAt !== null };
}

const blockWords = (d: IntakeDraft | null | undefined) => (d ? d.blocks.reduce((n, b) => n + countWords(b.text), 0) : 0);

/** The client copy of an intake draft with only `paidWords` visible. */
async function cutIntakeDraft<D extends IntakeDraft>(draft: D, paidWords: number, notice: string): Promise<D> {
  const { kept, cutAt } = cutBlocks(draft.blocks, paidWords);
  if (cutAt === null) return draft;
  let docxBase64: string | null = null;
  if (draft.docxBase64 && engineClient.enabled) {
    // Same paragraph count as the engine file: paid text kept, the notice in
    // the first locked paragraph, the rest emptied. Unmatched -> no .docx at all
    // (the client exports from the cut blocks), never the full file.
    const paragraphs = draft.blocks.map((b, i) => (i < cutAt ? b.text : i === cutAt ? notice : ''));
    docxBase64 = await engineClient.applyEdits(draft.docxBase64, paragraphs).catch((err) => {
      logger.warn({ err }, 'locked draft: docx cut failed, sending no docx');
      return null;
    });
  }
  return { ...draft, blocks: [...kept, { key: '__locked__', text: notice }], docxBase64, unfilledSlots: [] };
}

/** A streamed draft's meter (see draftMeterService.stream). */
export interface StreamMeter {
  /** A chunk that is sent to the advocate now. Returns the text to send. */
  push: (chunk: string) => string;
  /** A chunk generated after the client left (a background draft): kept, not sent. */
  hold: (chunk: string) => void;
  /** Charges the whole stream once (the advocate got all of it). */
  finish: (send: (event: string, data: unknown) => void) => Promise<void>;
  /** Charges only the words already sent; never throws. */
  abandon: () => Promise<void>;
  /** The background draft takes over the charge: this meter charges nothing
   *  more. Returns the full text. */
  handOver: () => string;
}

export const draftMeterService = {
  /** Charges an intake draft's pages (once per matter + document) and cuts
   *  what the balance doesn't cover. Every intake response goes through here. */
  async intake(ctx: CreditCtx, state: IntakeState): Promise<IntakeState> {
    if (state.status !== 'generated' || !state.draft) return state;
    const draftKey = `intake:${state.matterId}:${state.docLabel}`;
    const primaryWords = blockWords(state.draft);
    const words = primaryWords + blockWords(state.companionDraft);
    const m = await creditService.meterDraft(ctx, draftKey, words);
    if (m.lockedCredits <= 0) return state;
    const lock: DraftLock = { draftKey, lockedCredits: m.lockedCredits };
    const notice = lockNotice(m.lockedCredits);
    const draft = await cutIntakeDraft(state.draft, m.paidWords, notice);
    const leftForCompanion = Math.max(0, m.paidWords - primaryWords);
    const companionDraft = state.companionDraft
      ? (draft !== state.draft || leftForCompanion <= 0
        ? null // primary already cut: the companion is wholly locked
        : await cutIntakeDraft(state.companionDraft, leftForCompanion, notice))
      : state.companionDraft;
    return { ...state, draft, companionDraft, locked: lock };
  },

  /** A plain-text draft: charged by its pages, cut at the balance; the full
   *  text is held server-side for unlock. */
  async text(ctx: CreditCtx, text: string, opts: { client?: ClientWatch } = {}): Promise<{ text: string; locked?: DraftLock }> {
    const draftKey = `text:${crypto.randomUUID()}`;
    const words = countWords(text);
    if (words === 0) return { text };
    const m = await creditService.meterDraft(ctx, draftKey, words, { text });
    refundIfUndelivered(opts.client, draftKey);
    if (m.lockedCredits <= 0) return { text };
    const cut = cutText(text, m.paidWords);
    return { text: `${cut.text}\n\n${lockNotice(m.lockedCredits)}`, locked: { draftKey, lockedCredits: m.lockedCredits } };
  },

  /** A streamed draft (credits-not-pages.md): the text streams in full (the
   *  route checked the estimate first); `finish` charges it, and a shortfall
   *  is absorbed because the advocate has already seen the text. */
  async stream(ctx: CreditCtx, opts: { client?: ClientWatch } = {}): Promise<StreamMeter> {
    let full = '';
    let sent = '';
    let abandoned = false;
    return {
      /** The advocate stopped the stream (closed the tab, pressed stop, or the
       *  gateway gave up) after part of the draft reached them: charge the
       *  words already sent, so reading a draft and leaving just before the
       *  end is not free. A stream that fails on our side never calls this
       *  and charges nothing. Never throws. */
      async abandon() {
        if (abandoned) return;
        abandoned = true;
        const words = countWords(sent);
        if (words === 0) return;
        await creditService
          .meterDraft(ctx, `text:${crypto.randomUUID()}`, words, null, { delivered: true })
          .catch((err) => logger.error({ err }, 'charging a stopped draft stream failed'));
      },
      push(chunk) {
        full += chunk;
        sent += chunk;
        return chunk;
      },
      hold(chunk) {
        full += chunk;
      },
      handOver() {
        abandoned = true;
        return full;
      },
      async finish() {
        const words = countWords(full);
        if (words === 0) return;
        // The route calls this only while the client is still there. The
        // words have already been streamed to the advocate, so a connection
        // lost before `done` arrives does not give the charge back.
        abandoned = true;
        await creditService.meterDraft(ctx, `text:${crypto.randomUUID()}`, words, null, { delivered: true });
      },
    };
  },

  /** Pipeline / auto-draft result: cut its drafted blocks. Nothing to charge
   *  when the model produced no text (the orchestrator never throws). */
  async pipeline<P extends { draft: Record<string, string> } | null>(ctx: CreditCtx, p: P, opts: { client?: ClientWatch } = {}): Promise<P & { locked?: DraftLock }> {
    if (!p || !Object.values(p.draft).some((t) => countWords(t) > 0)) return p as P & { locked?: DraftLock };
    const out = await draftMeterService.record(ctx, p.draft, opts);
    return { ...p, draft: out.rec, ...(out.locked ? { locked: out.locked } : {}) };
  },

  /** Pipeline output (blocks by key). */
  async record(ctx: CreditCtx, rec: Record<string, string>, opts: { client?: ClientWatch } = {}): Promise<{ rec: Record<string, string>; locked?: DraftLock }> {
    const draftKey = `text:${crypto.randomUUID()}`;
    const words = Object.values(rec).reduce((n, t) => n + countWords(t), 0);
    const m = await creditService.meterDraft(ctx, draftKey, words, { rec });
    refundIfUndelivered(opts.client, draftKey);
    if (m.lockedCredits <= 0) return { rec };
    const cut = cutRecord(rec, m.paidWords);
    return { rec: { ...cut.rec, __locked__: lockNotice(m.lockedCredits) }, locked: { draftKey, lockedCredits: m.lockedCredits } };
  },
};
