// handwritten-notes: the reader's prompt rules, request shape and result clean-up.
import { describe, expect, it } from 'vitest';
import { cleanTranscript, countUnclear, HANDWRITING_SYSTEM, __test } from '../handwriting.service';

describe('handwriting reader', () => {
  it('never lets the model guess names, dates, amounts or sections', () => {
    expect(HANDWRITING_SYSTEM).toMatch(/\[unclear\]/);
    expect(HANDWRITING_SYSTEM).toMatch(/Never guess these/);
    expect(HANDWRITING_SYSTEM).toMatch(/Do not translate/);
    expect(HANDWRITING_SYSTEM).toMatch(/\| a \| b \|/); // column notes become the app's table form
  });

  it('counts [unclear] marks, with or without a best reading', () => {
    expect(countUnclear('PW2 [unclear] cross on [unclear: 15.01.2027] re Ex.P3')).toBe(2);
    expect(countUnclear('all clear')).toBe(0);
  });

  it('strips a code fence the model added anyway', () => {
    expect(cleanTranscript('```text\nNext date 15th\n```')).toBe('Next date 15th');
    expect(cleanTranscript('  plain  ')).toBe('plain');
  });

  it('blank pages (only page separators) count as nothing read, so nothing is charged', () => {
    expect(cleanTranscript('---\n\n---')).toBe('');
    expect(cleanTranscript('\n---\n')).toBe('');
    expect(cleanTranscript('Page one\n---\n')).toBe('Page one\n---');
  });

  it('the rules never allow a guess for names, dates, amounts or numbers', () => {
    expect(HANDWRITING_SYSTEM).toMatch(/name, date, amount, number, case number or section number that cannot be read with full confidence is written as \[unclear\], with no guess/);
    expect(HANDWRITING_SYSTEM).not.toMatch(/next date\)/);
  });

  it('labels pages only when there are several, image before nothing else', () => {
    const one = __test.blocksFor([{ mime: 'image/png', dataBase64: 'AAAA' }]);
    expect(one.map((b) => b.type)).toEqual(['image']);
    const two = __test.blocksFor([{ mime: 'image/png', dataBase64: 'AAAA' }, { mime: 'image/jpeg', dataBase64: 'BBBB' }]);
    expect(two.map((b) => b.type)).toEqual(['text', 'image', 'text', 'image']);
  });
});
