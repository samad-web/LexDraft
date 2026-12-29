// =============================================================================
// handwriting.service — read an advocate's handwritten notes into text
// (features/handwritten-notes.md, owner 2026-12-29).
//
// Pages come from the pen pad (Apple Pencil / stylus / finger on an iPad or
// phone) or a photo of paper notes. Claude reads them as images and returns a
// faithful transcription the advocate checks and edits before it is used: it
// goes into the Draft box or is saved as a case note, which AI drafting already
// reads. Nothing is stored here.
//
// Local OCR (tesseract, image-ocr.ts) reads print only, not handwriting, so
// this is a model call (credits: CREDIT_COSTS.handwriting_read per page).
// Words the model can't read are marked [unclear] instead of guessed: names,
// dates, amounts and section numbers in legal notes must never be invented.
// =============================================================================

import type Anthropic from '@anthropic-ai/sdk';
import { env } from '../env';
import { logger } from '../logger';
import { usageFrom, withKeys } from '../lib/anthropic-client';
import { claudeCodeComplete, devViaClaudeCode } from '../lib/claude-code-dev';
import type { NormalizedUsage } from '../lib/llm-usage';

export const HANDWRITING_MAX_PAGES = 6;
/** Claude's image limit is 5 MB per image. */
export const HANDWRITING_MAX_PAGE_BYTES = 5 * 1024 * 1024;
export const HANDWRITING_MEDIA = ['image/png', 'image/jpeg', 'image/webp'] as const;
export type HandwritingMedia = (typeof HANDWRITING_MEDIA)[number];

export interface HandwritingPage { mime: HandwritingMedia; dataBase64: string }
export interface HandwritingResult {
  text: string;
  /** How many [unclear] marks the text has: the advocate checks those first. */
  unclear: number;
  pages: number;
  usage: NormalizedUsage & { model: string };
}

export class HandwritingReadError extends Error {
  constructor(message: string, public status = 422) {
    super(message);
    this.name = 'HandwritingReadError';
  }
}

export const HANDWRITING_SYSTEM = `You transcribe handwritten notes written by an Indian advocate: court notes, client meeting notes, points for a draft, case facts, lists of dates and documents.

Write out exactly what is written, nothing more:
- Keep the advocate's own words, spelling of names and abbreviations (PW1, Ex.P3, u/s, r/w, O.39 R.1, CC No., IA, CMP). Do not expand, correct, summarise or add anything.
- Keep the language as written: English, Tamil, Hindi or a mix. Do not translate.
- Keep the layout: one line per written line, lists as lists, headings as their own lines. Notes written in columns (date | event, document | page, witness | point) become a table, one row per line, written as "| a | b |" with the first row as headings when there is one.
- A drawn arrow is written as →. Add no words of your own.
- Crossed-out words are left out.
- A name, date, amount, number, case number or section number that cannot be read with full confidence is written as [unclear], with no guess. Never guess these.
- Any other word that cannot be read with confidence is written as [unclear], or as [unclear: likely word] when one reading is clearly most likely.
- A page with no writing: reply with an empty line.

Reply with the transcription only: no introduction, no comments, no code fences. Separate pages with a line containing only "---".`;

/** Count of [unclear] / [unclear: …] marks. */
export function countUnclear(text: string): number {
  return (text.match(/\[unclear(?::[^\]]*)?\]/gi) ?? []).length;
}

/** The model sometimes wraps the answer in a fence despite the instruction. */
export function cleanTranscript(text: string): string {
  const t = text.replace(/^\s*```[a-z]*\s*\n?/i, '').replace(/\n?```\s*$/i, '').trim();
  // Only page separators (blank pages): nothing was read, so nothing is charged.
  return /^(?:\s*-{3,}\s*)*$/.test(t) ? '' : t;
}

function blocksFor(pages: HandwritingPage[]): Anthropic.Beta.Messages.BetaContentBlockParam[] {
  return pages.flatMap((p, i) => [
    ...(pages.length > 1 ? [{ type: 'text' as const, text: `Page ${i + 1}:` }] : []),
    { type: 'image' as const, source: { type: 'base64' as const, media_type: p.mime, data: p.dataBase64 } },
  ]);
}

const READ_FAILED = 'The handwriting could not be read just now. Please try again in a minute.';

export const handwritingService = {
  async read(input: { pages: HandwritingPage[]; hint?: string }): Promise<HandwritingResult> {
    const pages = input.pages;
    if (!pages.length) throw new HandwritingReadError('Write something on the page first.');
    if (pages.length > HANDWRITING_MAX_PAGES) throw new HandwritingReadError(`At most ${HANDWRITING_MAX_PAGES} pages at a time.`);
    const model = env.ANTHROPIC_MODEL;
    const ask = `Transcribe the handwritten ${pages.length === 1 ? 'page' : `${pages.length} pages`} above.`
      + (input.hint ? `\nContext: ${input.hint.slice(0, 500)}\nUse the context only to recognise a name or term that is written clearly on the page. Never put a name or term from the context into the transcription unless it is written there.` : '');
    const blocks = blocksFor(pages);

    let text: string;
    let usage: NormalizedUsage;
    if (devViaClaudeCode()) {
      // Development only: the developer's own Claude Code login, not metered.
      const out = await claudeCodeComplete({ model, system: HANDWRITING_SYSTEM, user: ask, attachments: blocks.filter((b) => b.type === 'image') });
      text = out.text;
      usage = out;
    } else {
      if (!env.ANTHROPIC_API_KEY) throw new HandwritingReadError('Handwriting reading is not configured (no AI key).', 503);
      const message = await withKeys((c) => c.beta.messages.create({
        model,
        max_tokens: 16_000,
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
        system: HANDWRITING_SYSTEM,
        messages: [{ role: 'user', content: [...blocks, { type: 'text', text: ask }] }],
      })).catch((err: unknown) => {
        // The provider's own text (billing, keys) is never shown to the advocate.
        logger.error({ err }, 'handwriting: AI read failed');
        throw new HandwritingReadError(READ_FAILED, 503);
      });
      if (message.stop_reason === 'refusal') throw new HandwritingReadError('These pages could not be read. Try writing again or a clearer photo.');
      if (message.stop_reason === 'max_tokens') throw new HandwritingReadError('Too much writing to read in one go. Read fewer pages at a time.');
      text = message.content
        .filter((b): b is Anthropic.Beta.Messages.BetaTextBlock => b.type === 'text')
        .map((b) => b.text)
        .join('');
      usage = usageFrom(message.usage as unknown as Anthropic.Usage);
    }
    const clean = cleanTranscript(text);
    return { text: clean, unclear: countUnclear(clean), pages: pages.length, usage: { ...usage, model } };
  },
};

/** Exported for tests: the request body this service builds. */
export const __test = { blocksFor };
