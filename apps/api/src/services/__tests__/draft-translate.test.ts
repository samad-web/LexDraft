import { beforeEach, describe, expect, it, vi } from 'vitest';

// regional-languages (build-docs/features/regional-languages.md): the finished
// English draft is translated line by line; figures, [placeholders] and table rows
// are checked (no AI); HC/SC drafts stay English; charged once per document.
const calls: string[][] = [];
let reply: (lines: string[]) => string[] = (lines) => lines.map((l) => `TA:${l}`);
// The review pass (second model call): pairs in, [{i, fix}] out; [] = all correct.
type Pair = { i: number; en: string; tr: string };
const reviews: Pair[][] = [];
const systems: string[] = [];
let review: (pairs: Pair[]) => unknown = () => [];
vi.mock('../../lib/anthropic-client', () => ({
  claudeComplete: async ({ system, user }: { system: string; user: string }) => {
    systems.push(system);
    if (system.startsWith('You check a translation')) {
      const pairs = JSON.parse(user) as Pair[];
      reviews.push(pairs);
      const r = review(pairs);
      if (r instanceof Error) throw r;
      return { text: typeof r === 'string' ? r : JSON.stringify(r), tokensIn: 0, tokensOut: 0 };
    }
    const lines = JSON.parse(user) as string[];
    calls.push(lines);
    return { text: JSON.stringify(reply(lines)), tokensIn: 0, tokensOut: 0 };
  },
}));
const charges: string[] = [];
const amounts: number[] = [];
const refunds: string[] = [];
vi.mock('../credit.service', () => ({
  CreditsExhaustedError: class extends Error {},
  creditService: {
    charge: async (_c: unknown, _a: string, n: number, ref: string) => { charges.push(ref); amounts.push(n); return {}; },
    refund: async (ref: string) => { refunds.push(ref); },
  },
}));
let applyEdits: (lines: string[]) => Promise<string | null> = async () => 'DOCX-TA';
const written: string[][] = [];
vi.mock('../engine-client.service', () => ({
  engineClient: { applyEdits: async (_d: string, lines: string[]) => { written.push(lines); return applyEdits(lines); } },
}));
vi.mock('../ai-usage.service', () => ({ aiUsageService: { recordAsync: () => {} } }));

import type { IntakeState } from '@lexdraft/types';
import { addsHigherCourt, draftTranslateService, englishOnlyForum, keepsInvariants, translateLines } from '../draft-translate.service';
import { FILING_WORDS } from '../intake.service';
import { translateCredits } from '../../lib/credit-costs';

const ctx = { firmId: 'f1', userId: 'u1' };
const state = (lines: string[], matterId = 'm1'): IntakeState => ({
  matterId, docLabel: 'Written statement', status: 'generated',
  draft: { blocks: lines.map((text, i) => ({ key: `p${i}`, text })), signals: { review_banner: '', unverified_marker: '' }, unfilledSlots: [], docxBase64: 'DOCX-EN' },
} as unknown as IntakeState);

beforeEach(() => {
  calls.length = 0; charges.length = 0; amounts.length = 0; written.length = 0; refunds.length = 0;
  applyEdits = async () => 'DOCX-TA';
  reviews.length = 0; systems.length = 0;
  reply = (lines) => lines.map((l) => `TA:${l}`);
  review = () => [];
});

describe('regional languages', () => {
  // Code review item 24: a translation the advocate never gets is not charged.
  it('a translation that cannot be built (Word write-back fails) is refunded; the draft stays English', async () => {
    applyEdits = async () => null;
    const out = await draftTranslateService.intake(ctx, state(['1. The plaintiff paid.'], 'm-fail1'), 'TA');
    expect(charges).toEqual(['translate:m-fail1:Written statement:TA']);
    expect(refunds).toEqual(['translate:m-fail1:Written statement:TA']);
    expect(out.draft!.blocks[0]!.text).toBe('1. The plaintiff paid.');
    expect(out.draftNotes!.join(' ')).toMatch(/could not be built/);
  });

  it('a translation whose model call throws (e.g. a timeout) is refunded; the draft stays English', async () => {
    reply = () => { throw new Error('Request timed out.'); };
    applyEdits = async () => { throw new Error('engine timeout'); };
    const out = await draftTranslateService.intake(ctx, state(['1. The defendant denies.'], 'm-fail2'), 'TA');
    expect(refunds).toEqual(['translate:m-fail2:Written statement:TA']);
    expect(out.draft!.blocks[0]!.text).toBe('1. The defendant denies.');
  });

  it('invariants: figures, [placeholders] and table cells must survive', () => {
    expect(keepsInvariants('Rs. 3,00,000/- paid on 05.01.2026 [place to be provided]', 'ரூ. 3,00,000/- 05.01.2026 அன்று [place to be provided]')).toBe(true);
    expect(keepsInvariants('Rs. 3,00,000/- paid', 'ரூ. 30,000/- செலுத்தப்பட்டது')).toBe(false); // amount changed
    expect(keepsInvariants('[name to be provided] appeared', '[பெயர்] ஆஜரானார்')).toBe(false); // placeholder translated
    expect(keepsInvariants('| 1 | Xerox |', '| 1 | நகல் |')).toBe(true);
    expect(keepsInvariants('| 1 | Xerox |', '| 1 நகல் |')).toBe(false); // row broken
  });

  it('High Court / Supreme Court documents stay English with a note (Art. 348)', async () => {
    expect(englishOnlyForum(['IN THE HIGH COURT OF JUDICATURE AT MADRAS', 'W.P. No. 1 of 2026'])).toBe(true);
    const out = await draftTranslateService.intake(ctx, state(['IN THE HIGH COURT OF JUDICATURE AT MADRAS', '1. The facts.']), 'TA');
    expect(out.draft!.blocks[1]!.text).toBe('1. The facts.');
    expect(out.draftNotes!.join(' ')).toMatch(/must be in English/);
    expect(calls).toEqual([]);
    expect(charges).toEqual([]);
  });

  it('a district-court draft is translated, written into the Word file, charged once', async () => {
    const lines = ['IN THE COURT OF THE DISTRICT MUNSIF, MELUR', '1. The plaintiff paid Rs. 50,000/- on 01.02.2026.', '[place to be provided]'];
    const out = await draftTranslateService.intake(ctx, state(lines), 'TA');
    expect(out.draft!.blocks.map((b) => b.text)).toEqual([`TA:${lines[0]}`, `TA:${lines[1]}`, lines[2]]); // bracket-only line untouched
    expect(out.draft!.docxBase64).toBe('DOCX-TA');
    expect(written[0]).toEqual(out.draft!.blocks.map((b) => b.text));
    await draftTranslateService.intake(ctx, state(lines), 'TA');
    expect(charges).toEqual(['translate:m1:Written statement:TA', 'translate:m1:Written statement:TA']); // same ref: one charge
    expect(calls).toHaveLength(1); // second render: all from cache, no model call
  });

  it('price: ½ credit per 400-word page, minimum ½ (user, 2026-11-16)', async () => {
    const page = Array.from({ length: 400 }, (_, i) => 'word' + i).join(' ');
    await draftTranslateService.intake(ctx, state(['IN THE COURT OF X', page, page, page], 'm-price'), 'TA'); // 3 pages + 5 words
    expect(amounts).toEqual([2]); // 3.01 pages x ½ = 1.51 -> rounded up to the half: 2
    expect(translateCredits(10)).toBe(0.5);
    expect(translateCredits(800)).toBe(1);
  });

  it('only changed lines are sent again (live edit)', async () => {
    await translateLines('k-live', ['1. First para.', '2. Second para.'], 'HI', ctx);
    calls.length = 0;
    await translateLines('k-live', ['1. First para.', '2. Second para, edited.'], 'HI', ctx);
    expect(calls).toEqual([['2. Second para, edited.']]);
  });

  it('a line whose figure changes is retried, then kept in English with a note', async () => {
    reply = (lines) => lines.map((l) => l.includes('50,000') ? l.replace('50,000', '5,000') : `TA:${l}`);
    const out = await draftTranslateService.intake(ctx, state(['IN THE COURT OF THE SUB JUDGE, MADURAI', '2. Rs. 50,000/- was lent.'], 'm2'), 'TA');
    expect(out.draft!.blocks[1]!.text).toBe('2. Rs. 50,000/- was lent.');
    expect(out.draftNotes!.join(' ')).toMatch(/1 line stayed in English/);
    expect(calls.filter((c) => c.includes('2. Rs. 50,000/- was lent.'))).toHaveLength(2); // one retry
  });

  it('English, or a draft not yet generated, is returned unchanged', async () => {
    const s = state(['IN THE COURT OF X', '1. Facts.']);
    expect(await draftTranslateService.intake(ctx, s, 'EN')).toBe(s);
    expect(await draftTranslateService.intake(ctx, { ...s, status: 'gathering' } as IntakeState, 'TA')).toEqual({ ...s, status: 'gathering' });
    expect(calls).toEqual([]);
  });

  // ─── 2026-12-26: fixes from the 84-format Tamil test ───────────────────────
  it('"No. 128 of 2026" may be written 128/2026; a swapped date is still caught', () => {
    expect(keepsInvariants('I.A. No. 128 of 2026 filed by the 1st respondent', 'இடைமனு எண் 128/2026, 1-வது எதிர்மனுதாரர்')).toBe(true);
    expect(keepsInvariants('notice dated 05.01.2026', '01.05.2026 தேதியிட்ட அறிவிப்பு')).toBe(false);
    expect(keepsInvariants('No. 128 of 2026', 'எண் 129/2026')).toBe(false);
  });

  it('a High Court the English never names is an addition: retried, then English', async () => {
    expect(addsHigherCourt('IN THE FAMILY COURT, COIMBATORE', 'சென்னை உயர் நீதிமன்றம் அல்ல; குடும்ப நல நீதிமன்றம், Coimbatore', 'TA')).toBe(true);
    expect(addsHigherCourt('IN THE HIGH COURT OF JUDICATURE AT MADRAS', 'சென்னை உயர் நீதிமன்றம்', 'TA')).toBe(false);
    expect(addsHigherCourt('IN THE FAMILY COURT, COIMBATORE', 'குடும்ப நல நீதிமன்றம், Coimbatore', 'TA')).toBe(false);
    reply = (lines) => lines.map((l) => (l.includes('FAMILY COURT') ? `சென்னை உயர் நீதிமன்றம் அல்ல; ${l}` : `TA:${l}`));
    const out = await draftTranslateService.intake(ctx, state(['IN THE FAMILY COURT, COIMBATORE', '1. The facts.'], 'm-hc'), 'TA');
    expect(out.draft!.blocks[0]!.text).toBe('IN THE FAMILY COURT, COIMBATORE');
    expect(out.draft!.blocks[1]!.text).toBe('TA:1. The facts.');
    expect(out.draftNotes!.join(' ')).toMatch(/1 line stayed in English/);
  });

  it('the review corrects a line whose meaning changed', async () => {
    review = (pairs) => pairs.filter((p) => p.en.includes('Custody')).map((p) => ({ i: p.i, fix: '(b) குழந்தையின் பாதுகாவல்: Divya.' }));
    const out = await translateLines('k-rev', ['(b) Custody: Divya.', '1. Facts.'], 'TA', ctx);
    expect(out.lines).toEqual(['(b) குழந்தையின் பாதுகாவல்: Divya.', 'TA:1. Facts.']);
    expect(out.keptEnglish).toBe(0);
    expect(reviews[0]!.map((p) => p.tr)).toEqual(['TA:(b) Custody: Divya.', 'TA:1. Facts.']);
  });

  it('a flagged line whose fix breaks a figure is retried, then kept English', async () => {
    review = (pairs) => pairs.filter((p) => p.en.includes('50,000')).map((p) => ({ i: p.i, fix: 'ரூ. 5,000/-' }));
    const out = await translateLines('k-rev2', ['2. Rs. 50,000/- was lent.', '3. Facts.'], 'TA', ctx);
    expect(out.lines).toEqual(['2. Rs. 50,000/- was lent.', 'TA:3. Facts.']);
    expect(out.keptEnglish).toBe(1);
    expect(calls.filter((c) => c.includes('2. Rs. 50,000/- was lent.'))).toHaveLength(2);
  });

  it('a review answered as two arrays is still read; "] [" inside a fix is left alone', async () => {
    review = () => '[]\n[{"i": 0, "fix": "(b) குழந்தையின் பாதுகாவல்: Divya."}]';
    const a = await translateLines('k-two', ['(b) Custody: Divya.'], 'TA', ctx);
    expect(a.lines).toEqual(['(b) குழந்தையின் பாதுகாவல்: Divya.']);
    review = (pairs) => [{ i: pairs[0]!.i, fix: '[name to be provided] [address to be provided] வசிப்பவர்' }];
    const b = await translateLines('k-ph', ['[name to be provided] [address to be provided] residing'], 'TA', ctx);
    expect(b.lines).toEqual(['[name to be provided] [address to be provided] வசிப்பவர்']);
  });

  it('the word list carries "in favour of" and service of notice', async () => {
    await translateLines('k-gl3', ['SALE DEED IN FAVOUR OF X'], 'TA', ctx);
    expect(systems[0]).toMatch(/never ஆதரவாக/);
    expect(systems[0]).toMatch(/சார்வு/);
  });

  it('if the review call fails, lines that passed the no-AI checks are kept', async () => {
    review = () => new Error('model down');
    const out = await translateLines('k-rev3', ['1. Facts.'], 'TA', ctx);
    expect(out.lines).toEqual(['TA:1. Facts.']);
  });

  it('Tamil gets the legal word list in both prompts; a language without one gets none', async () => {
    await translateLines('k-gl', ['1. Custody of the child.'], 'TA', ctx);
    expect(systems).toHaveLength(2);
    for (const sys of systems) expect(sys).toMatch(/வரம்புரை/);
    systems.length = 0;
    await translateLines('k-gl2', ['1. Custody of the child.'], 'TE', ctx);
    expect(systems.some((x) => /வரம்புரை/.test(x))).toBe(false);
  });

  it('a filing date written in Tamil (or Hindi / Telugu) counts as a filing sentence', () => {
    expect(FILING_WORDS.test('தாக்கல் 22.12.2026, இடம் சென்னை')).toBe(true);
    expect(FILING_WORDS.test('தாக்கல் செய்யப்பட்ட நாள் 21.12.2026')).toBe(true);
    expect(FILING_WORDS.test('दाखिल 21.12.2026')).toBe(true);
    expect(FILING_WORDS.test('దాఖలు తేదీ 21.12.2026')).toBe(true);
    expect(FILING_WORDS.test('Filing date 21.12.2026')).toBe(true);
    expect(FILING_WORDS.test('காசோலை தேதி 10.03.2026')).toBe(false);
    expect(FILING_WORDS.test('Cheque dated 10.03.2026')).toBe(false);
  });
});
