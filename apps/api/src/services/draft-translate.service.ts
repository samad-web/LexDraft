// =============================================================================
// Drafting in Indian languages (build-docs/features/regional-languages.md).
//
// Every draft is finished in ENGLISH first, so every existing check (invented
// particulars, citations, amounts) runs on English text. This is the last step:
// the finished document's lines are translated by the drafting model, each line
// is checked (no AI) to keep its numbers, [placeholders] and table shape, and the
// translation is written back into the court .docx line for line (engine
// apply-edits), so layout and tables are unchanged.
//
//   - A second model pass reviews each translated line against its English and
//     corrects a line that adds, drops or changes meaning or uses a wrong legal
//     term (2026-12-26: a Tamil heading gained "not the Madras High Court" and
//     "custody" became "copyright", which the no-AI check cannot see).
//   - The translator uses the State's legal word list (lib/legal-glossary.ts).
//   - A line that fails the checks stays English, with a note.
//   - High Court / Supreme Court filings are English only (Art. 348): such a
//     document is not translated and says so.
//   - Translated lines are cached per document, so a re-render (a live edit,
//     reopening the draft) translates only lines that changed.
//   - Charged once per document and language: ½ credit a page (user, 2026-11-16).
// =============================================================================

import type { IntakeDraft, IntakeState } from '@lexdraft/types';
import { env } from '../env';
import { claudeComplete } from '../lib/anthropic-client';
import { countWords, translateCredits } from '../lib/credit-costs';
import { glossaryPrompt } from '../lib/legal-glossary';
import { logger } from '../logger';
import { aiUsageService } from './ai-usage.service';
import { CreditsExhaustedError, creditService } from './credit.service';
import { db } from '../db/client';
import { engineClient } from './engine-client.service';

export const DRAFT_LANGUAGES = {
  EN: { name: 'English', native: 'English' },
  HI: { name: 'Hindi', native: 'हिन्दी' },
  TA: { name: 'Tamil', native: 'தமிழ்' },
  TE: { name: 'Telugu', native: 'తెలుగు' },
  KN: { name: 'Kannada', native: 'ಕನ್ನಡ' },
  ML: { name: 'Malayalam', native: 'മലയാളം' },
  MR: { name: 'Marathi', native: 'मराठी' },
  GU: { name: 'Gujarati', native: 'ગુજરાતી' },
  BN: { name: 'Bengali', native: 'বাংলা' },
  PA: { name: 'Punjabi', native: 'ਪੰਜਾਬੀ' },
  OR: { name: 'Odia', native: 'ଓଡ଼ିଆ' },
  AS: { name: 'Assamese', native: 'অসমীয়া' },
} as const;
export type DraftLang = keyof typeof DRAFT_LANGUAGES;
export const DRAFT_LANG_CODES = Object.keys(DRAFT_LANGUAGES) as [DraftLang, ...DraftLang[]];

interface Ctx { firmId: string | null; userId: string | null }

const BATCH = 25;        // lines per model call
const PARALLEL = 4;      // model calls at once
const HEADING_LINES = 12; // where the court is named

/** High Court / Supreme Court documents are filed in English only (Art. 348). */
export function englishOnlyForum(lines: string[]): boolean {
  return lines.slice(0, HEADING_LINES).some((l) => /\b(HIGH\s+COURT|SUPREME\s+COURT)\b/i.test(l));
}

const NUMBER = /\d[\d,./-]*\d|\d/g;
const PLACEHOLDER = /\[[^\]\n]+\]/g;
const isRow = (l: string) => /^\s*\|.*\|.*\|\s*$/.test(l);
const cellCount = (l: string) => l.trim().slice(1, -1).split('|').length;

/** "No. 128 of 2026" is commonly written "128/2026" in the translation: the same
 *  case number (2026-12-26 test: core paragraphs stayed English over this). */
const ofYear = (s: string) => s.replace(/(\d+)\s+of\s+(\d{4})\b/gi, '$1/$2');

/** No AI: the translation keeps every figure and [placeholder] of the English line,
 *  writes no new figure, and a table row stays a row with the same cells. */
export function keepsInvariants(src: string, out: string): boolean {
  if (!out.trim()) return false;
  const nums = (s: string) => (s.match(NUMBER) ?? []).sort().join(' ');
  if (nums(src) !== nums(out) && nums(ofYear(src)) !== nums(out)) return false;
  for (const ph of src.match(PLACEHOLDER) ?? []) if (!out.includes(ph)) return false;
  if (isRow(src) !== isRow(out)) return false;
  return !isRow(src) || cellCount(src) === cellCount(out);
}

// A High Court / Supreme Court in the translation that the English line never
// names is an addition (2026-12-26: "IN THE FAMILY COURT, COIMBATORE" came back
// as "not the Madras High Court; Family Court, Coimbatore").
const HIGHER_COURT: Partial<Record<DraftLang, RegExp>> = {
  TA: /உயர்\s?நீதிமன்ற|உச்ச\s?நீதிமன்ற/,
  HI: /उच्च\s?न्यायालय|उच्चतम\s?न्यायालय|सर्वोच्च\s?न्यायालय/,
};
export function addsHigherCourt(src: string, out: string, lang: DraftLang): boolean {
  const re = HIGHER_COURT[lang];
  return !!re && re.test(out) && !/\b(HIGH|SUPREME)\s+COURT\b/i.test(src);
}

/** Every no-AI check a translated line must pass. */
export const acceptable = (src: string, out: string, lang: DraftLang): boolean =>
  keepsInvariants(src, out) && !addsHigherCourt(src, out, lang);

/** A line with no words outside brackets has nothing to translate. */
const needsTranslation = (l: string) => /\p{L}{2,}/u.test(l.replace(PLACEHOLDER, ''));

// Translated lines per document+language (English line -> translation). In-process
// and bounded; losing it only means re-translating (the charge is per document).
const cache = new Map<string, Map<string, string>>();
const CACHE_DOCS = 300;
function cacheFor(key: string): Map<string, string> {
  let c = cache.get(key);
  if (!c) {
    if (cache.size >= CACHE_DOCS) cache.delete(cache.keys().next().value as string);
    c = new Map();
    cache.set(key, c);
  }
  return c;
}

function systemPrompt(lang: DraftLang): string {
  const { name, native } = DRAFT_LANGUAGES[lang];
  return `You translate an Indian legal document, line by line, from English into ${name} (${native}), in the formal register used in courts, tribunals and government offices where ${name} is the official language.

Return ONLY a JSON array of strings: one translation per input line, same count, same order.

Keep EXACTLY as written in the English line:
- every number, date and amount (05.01.2026, Rs. 3,00,000/-, No. 262/2026), in Latin digits;
- every text in square brackets, e.g. [name of child to be provided];
- names of Acts, Codes and Sanhitas, and section / article / order / rule references (Section 138 of the Negotiable Instruments Act, 1881; Article 226);
- case names and citations;
- names of persons, firms, banks and places as written;
- paragraph numbers and labels at the start of a line ("1.", "(a)", "A.");
- the digit of an ordinal: "1st respondent" keeps the 1.
A line of the form "| a | b |" is a table row: return it as a row with the same number of cells, translating only the words in each cell.
Translate everything else fully: headings (including the court's designation), averments, the prayer, the verification. Use standard legal ${name} terms, the same term every time.
Translate ONLY what the line says. Never add a word, clause, explanation or clarification that is not in the English line: for example never say which court a document is or is not for. Drop nothing, no notes.
Keep the meaning exact: an attempt stays an attempt, a shop or office is not a residence, a negation stays a negation, who did what to whom stays the same.${glossaryPrompt(lang)}`;
}

function reviewPrompt(lang: DraftLang): string {
  const { name, native } = DRAFT_LANGUAGES[lang];
  return `You check a translation of an Indian legal document from English into ${name} (${native}), line by line.

Input: a JSON array of objects {"i": number, "en": the English line, "tr": its ${name} translation}.

Flag a line ONLY if its translation:
- adds anything that is not in the English line (a word, a clause, an explanation, which court it is or is not for);
- drops anything that is in the English line;
- changes the meaning (who did what to whom, an attempt shown as done, a shop or office shown as a residence, a lost or added negation, a changed relief);
- uses a wrong legal term (for example a word meaning copyright where custody of a child is meant, or a word meaning "in support of" where a deed is executed "in favour of" a person);
- leaves an English word untranslated that has a ${name} term in the list below.
Do not flag style, word order, or a choice between two correct terms, and never narrow a term the English leaves open (father's or husband's name stays both).

For each flagged line give a corrected ${name} translation that keeps every number, date, amount, text in square brackets, Act and section name, and person or place name exactly as in the English line.

Return ONLY a JSON array: [{"i": number, "fix": "corrected translation"}], or [] when every line is correct.${glossaryPrompt(lang)}`;
}

function parseArray(text: string, n: number): string[] | null {
  const a = text.indexOf('[');
  const b = text.lastIndexOf(']');
  if (a < 0 || b <= a) return null;
  try {
    const arr = JSON.parse(text.slice(a, b + 1)) as unknown;
    return Array.isArray(arr) && arr.length === n && arr.every((s) => typeof s === 'string') ? (arr as string[]) : null;
  } catch {
    return null;
  }
}

async function translateBatch(lines: string[], lang: DraftLang, ctx: Ctx): Promise<string[] | null> {
  const r = await claudeComplete({
    system: systemPrompt(lang),
    user: JSON.stringify(lines),
    maxTokens: 16_000,
  });
  aiUsageService.recordAsync({
    firmId: ctx.firmId, userId: ctx.userId, feature: 'drafting',
    provider: 'anthropic', model: env.ANTHROPIC_MODEL, tokensIn: r.tokensIn, tokensOut: r.tokensOut,
  });
  return parseArray(r.text, lines.length);
}

function parseFixes(text: string, n: number): Map<number, string> | null {
  const a = text.indexOf('[');
  const b = text.lastIndexOf(']');
  if (a < 0 || b <= a) return null;
  const raw = text.slice(a, b + 1);
  // The model sometimes answers with two arrays ("[...]\n[...]"): if the answer
  // does not read as one, try joining them (only then, as "] [" can sit in a fix).
  const read = (): unknown => {
    try { return JSON.parse(raw); } catch {
      return JSON.parse(raw.replace(/\]\s*\[/g, ',').replace(/\[\s*,/g, '[').replace(/,\s*\]/g, ']'));
    }
  };
  try {
    const arr = read();
    if (!Array.isArray(arr)) return null;
    const fixes = new Map<number, string>();
    for (const f of arr as Array<{ i?: unknown; fix?: unknown }>) {
      if (typeof f?.i === 'number' && f.i >= 0 && f.i < n) fixes.set(f.i, typeof f.fix === 'string' ? f.fix : '');
    }
    return fixes;
  } catch {
    return null;
  }
}

/** Second pass: line index -> corrected translation for the lines found wrong. */
async function reviewBatch(pairs: Array<[string, string]>, lang: DraftLang, ctx: Ctx): Promise<Map<number, string> | null> {
  const r = await claudeComplete({
    system: reviewPrompt(lang),
    user: JSON.stringify(pairs.map(([en, tr], i) => ({ i, en, tr }))),
    maxTokens: 16_000,
  });
  aiUsageService.recordAsync({
    firmId: ctx.firmId, userId: ctx.userId, feature: 'drafting',
    provider: 'anthropic', model: env.ANTHROPIC_MODEL, tokensIn: r.tokensIn, tokensOut: r.tokensOut,
  });
  const fixes = parseFixes(r.text, pairs.length);
  if (!fixes) logger.warn({ lang, lines: pairs.length }, 'draft-translate: review answer unreadable; checked lines kept');
  return fixes;
}

/** Review translated lines; returns the ones accepted (a flagged line only with a
 *  corrected translation that passes the no-AI checks). If the review itself
 *  fails, the lines that passed the no-AI checks are accepted, as before it. */
async function reviewLines(
  pairs: Array<[string, string]>, lang: DraftLang, ctx: Ctx,
): Promise<Array<[string, string]>> {
  const batches: Array<Array<[string, string]>> = [];
  for (let i = 0; i < pairs.length; i += BATCH) batches.push(pairs.slice(i, i + BATCH));
  const fixes = await inParallel(batches.map((b) => () => reviewBatch(b, lang, ctx).catch((err) => {
    logger.warn({ err, lang }, 'draft-translate: review failed; checked lines kept');
    return null;
  })), PARALLEL);
  const out: Array<[string, string]> = [];
  batches.forEach((b, k) => b.forEach(([src, tr], j) => {
    const f = fixes[k];
    if (!f || !f.has(j)) { out.push([src, tr]); return; }
    const fix = f.get(j)!.trim();
    if (fix && acceptable(src, fix, lang)) out.push([src, fix]);
  }));
  return out;
}

async function inParallel<T>(jobs: Array<() => Promise<T>>, limit: number): Promise<T[]> {
  const out: T[] = new Array(jobs.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(limit, jobs.length) }, async () => {
    while (next < jobs.length) {
      const i = next++;
      out[i] = await jobs[i]!();
    }
  }));
  return out;
}

/** Translate `lines` (cache first); each attempt is checked (no AI) then reviewed;
 *  a line that fails twice stays English. */
export async function translateLines(
  key: string, lines: string[], lang: DraftLang, ctx: Ctx,
): Promise<{ lines: string[]; keptEnglish: number }> {
  const known = cacheFor(key);
  let todo = [...new Set(lines.filter((l) => needsTranslation(l) && !known.has(l)))];
  for (let attempt = 0; attempt < 2 && todo.length; attempt += 1) {
    const batches: string[][] = [];
    for (let i = 0; i < todo.length; i += BATCH) batches.push(todo.slice(i, i + BATCH));
    const results = await inParallel(batches.map((b) => () => translateBatch(b, lang, ctx).catch((err) => {
      logger.warn({ err, lang }, 'draft-translate: batch failed');
      return null;
    })), PARALLEL);
    const checked: Array<[string, string]> = [];
    batches.forEach((b, i) => b.forEach((src, j) => {
      const out = results[i]?.[j];
      if (out !== undefined && acceptable(src, out, lang)) checked.push([src, out.trim()]);
    }));
    for (const [src, tr] of await reviewLines(checked, lang, ctx)) known.set(src, tr);
    todo = todo.filter((l) => !known.has(l));
  }
  return {
    lines: lines.map((l) => known.get(l) ?? l),
    keptEnglish: new Set(todo).size,
  };
}

/** One draft (or its companion) -> translated draft, Word file rewritten in place. */
async function translateDraft(
  key: string, draft: IntakeDraft, lang: DraftLang, ctx: Ctx,
): Promise<{ draft: IntakeDraft; keptEnglish: number } | null> {
  const src = draft.blocks.map((b) => b.text);
  const t = await translateLines(key, src, lang, ctx);
  let docxBase64 = draft.docxBase64;
  if (docxBase64) {
    docxBase64 = await engineClient.applyEdits(docxBase64, t.lines).catch((err) => {
      logger.warn({ err }, 'draft-translate: Word write-back failed');
      return null;
    });
    if (!docxBase64) return null; // preview and Word file must match: keep English
  }
  return {
    draft: { ...draft, docxBase64, blocks: draft.blocks.map((b, i) => ({ ...b, text: t.lines[i] ?? b.text })) },
    keptEnglish: t.keptEnglish,
  };
}

/**
 * The charge key for one document + language. Paid once: reopening and live
 * edits reuse the paid key, so they are free. A translation that failed was
 * refunded (code review item 24); the next try is then a new attempt with its
 * own key (`#2`, `#3`, ...) and is charged again - else a refunded key would
 * make every later translation of that document free.
 */
async function translateRefKey(key: string): Promise<{ refKey: string; paid: boolean }> {
  const base = `translate:${key}`;
  const sql = db();
  if (!sql) return { refKey: base, paid: false };
  const rows = await sql<{ ref_key: string; refunded: boolean }[]>`
    select s.ref_key, exists (select 1 from credit_ledger r where r.ref_key = 'refund:' || s.ref_key) as refunded
    from credit_ledger s
    where s.kind = 'spend' and (s.ref_key = ${base} or left(s.ref_key, ${base.length + 1}) = ${`${base}#`})`;
  const live = rows.find((r) => !r.refunded);
  if (live) return { refKey: live.ref_key, paid: true };
  return { refKey: rows.length ? `${base}#${rows.length + 1}` : base, paid: false };
}

const note = (state: IntakeState, text: string): IntakeState =>
  ({ ...state, draftNotes: [...(state.draftNotes ?? []), text] });

export const draftTranslateService = {
  /** The generated intake draft in `lang` (English returns it unchanged). */
  async intake(ctx: Ctx, state: IntakeState, lang: DraftLang | null | undefined): Promise<IntakeState> {
    if (!lang || lang === 'EN' || state.status !== 'generated' || !state.draft) return state;
    const { name } = DRAFT_LANGUAGES[lang];
    const lines = state.draft.blocks.map((b) => b.text);
    if (englishOnlyForum(lines)) {
      return note(state, `This document is for the High Court or the Supreme Court, where filings must be in English, so it is drafted in English and not in ${name}.`);
    }
    const key = `${state.matterId}:${state.docLabel}:${lang}`;
    let refKey: string;
    let paidBefore: boolean;
    try {
      // Once per document and language, ½ credit a page; later
      // re-renders (live edits, reopening) only translate changed lines.
      const words = countWords([...lines, ...(state.companionDraft?.blocks ?? []).map((b) => b.text)].join('\n'));
      ({ refKey, paid: paidBefore } = await translateRefKey(key));
      await creditService.charge(ctx, 'revise', translateCredits(words), refKey, { kind: 'translate', lang });
    } catch (err) {
      if (err instanceof CreditsExhaustedError) {
        return note(state, `Not enough AI credits to translate this document into ${name}; it is shown in English.`);
      }
      throw err;
    }
    // No translation delivered (it failed or threw, incl. a model timeout): the
    // credits this call took come back and the document stays in English
    // (review item 24). A translation paid earlier (reopening) is not touched.
    const refund = async () => {
      if (paidBefore) return;
      await creditService.refund(refKey)
        .catch((err: unknown) => logger.error({ err, refKey }, 'draft-translate: refund failed'));
    };
    try {
      const main = await translateDraft(key, state.draft, lang, ctx);
      if (!main) {
        await refund();
        return note(state, `The ${name} version could not be built, so the document is shown in English. Please try again.`);
      }
      let out: IntakeState = { ...state, draft: main.draft };
      let kept = main.keptEnglish;
      if (state.companionDraft) {
        const comp = await translateDraft(`${key}:companion`, state.companionDraft, lang, ctx);
        if (comp) {
          out = { ...out, companionDraft: { ...state.companionDraft, ...comp.draft } };
          kept += comp.keptEnglish;
        }
      }
      return kept
        ? note(out, `${kept} line${kept === 1 ? '' : 's'} stayed in English because the ${name} version changed a figure, a [placeholder] or the meaning. Please translate ${kept === 1 ? 'it' : 'them'} by hand.`)
        : out;
    } catch (err) {
      logger.warn({ err, lang }, 'draft-translate: failed; English kept');
      await refund();
      return note(state, `The ${name} version could not be built, so the document is shown in English. Please try again.`);
    }
  },
};
