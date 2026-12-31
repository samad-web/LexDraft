import { describe, expect, it } from 'vitest';
import { GUIDE_REACTIONS } from '@lexdraft/types';
import { CommentInput, EVENT_MAX_BYTES, ResponseInput, SLUG, cleanBody, cleanLine, parseGuideEvent, trapped } from '../guide-input';

// build-docs/features/blog-manager.md: what readers send is checked and cleaned before anything is stored.

const base = { vid: '3f0c7f0e-1111-4222-8333-444455556666', sid: 's_1', slug: 'zero-fir-bnss' };
const parse = (o: object) => parseGuideEvent(JSON.stringify({ ...base, ...o }));

describe('parseGuideEvent', () => {
  it('keeps the fields of each kind and nothing else', () => {
    expect(parse({ kind: 'check', q: 'abc', choice: 'x1', ok: false })).toEqual({ ...base, kind: 'check', q: 'abc', choice: 'x1', ok: false });
    expect(parse({ kind: 'check_done', choice: '03', q: 'zz', ok: true })).toEqual({ ...base, kind: 'check_done', q: null, choice: '3', ok: null });
    expect(parse({ kind: 'path', choice: 'apply_late' })?.choice).toBe('apply_late');
    expect(parse({ kind: 'need', choice: 'k9' })?.choice).toBe('k9');
    expect(parse({ kind: 'pdf', choice: 'guide+notes+guide+other' })?.choice).toBe('guide+notes');
    expect(parse({ kind: 'share', choice: 'x' })).toEqual({ ...base, kind: 'share', q: null, choice: null, ok: null });
    expect(parse({ kind: 'share', email: 'a@b.test' })).not.toHaveProperty('email');
  });
  it('takes every reaction button of the contract, in both places', () => {
    for (const { id } of GUIDE_REACTIONS) {
      for (const q of ['check', 'guide']) expect(parse({ kind: 'reaction', q, choice: id, ok: true })).toEqual({ ...base, kind: 'reaction', q, choice: id, ok: null });
    }
  });
  it.each([
    ['check without a question', { kind: 'check', choice: 'x', ok: true }],
    ['check without right or wrong', { kind: 'check', q: 'a', choice: 'x' }],
    ['a score that is not a number', { kind: 'check_done', choice: 'many' }],
    ['path without an ending', { kind: 'path' }],
    ['an unknown kind', { kind: 'heartbeat' }],
    ['a slug with a path', { kind: 'share', slug: '../admin' }],
    ['an id with spaces or markup', { kind: 'need', choice: '<b>x</b>' }],
    ['an id that is too long', { kind: 'need', choice: 'a'.repeat(41) }],
    ['no visitor', { kind: 'share', vid: '' }],
    ['an unknown reaction', { kind: 'reaction', q: 'guide', choice: 'angry' }],
    ['a reaction that is an object property name', { kind: 'reaction', q: 'guide', choice: 'constructor' }],
    ['a reaction in an unknown place', { kind: 'reaction', q: 'top', choice: 'love' }],
    ['a reaction without a place', { kind: 'reaction', choice: 'love' }],
    ['a place without a reaction', { kind: 'reaction', q: 'check' }],
  ])('refuses %s', (_n, o) => { expect(parse(o)).toBeNull(); });
  it('refuses junk and big bodies', () => {
    for (const b of ['', 'null', '[]', '{', '"x"', undefined, null, 7]) expect(parseGuideEvent(b)).toBeNull();
    expect(parseGuideEvent(JSON.stringify({ ...base, kind: 'share', pad: 'x'.repeat(EVENT_MAX_BYTES) }))).toBeNull();
  });
});

describe('reader text', () => {
  it('strips control characters and hidden marks, keeps line breaks and Indian scripts', () => {
    expect(cleanLine('  A\u0000sha\n\tRao\u202E  ')).toBe('A sha Rao');
    expect(cleanBody('one \r\ntwo\u0007\u200B\n\n\n\n three\u001b[31m')).toBe('one\ntwo\n\n three [31m');
    expect(cleanBody('\u0915\u094D\u200D\u0937 நீதிமன்றம்')).toBe('\u0915\u094D\u200D\u0937 நீதிமன்றம்');
    expect(cleanBody('<b>hi</b> & bye')).toBe('<b>hi</b> & bye'); // stored as typed, escaped where it is shown
  });
  it('checks the length after the clean-up', () => {
    const ok = { name: 'Asha', body: 'Is this right?' };
    expect(CommentInput.parse(ok)).toEqual(ok);
    expect(CommentInput.safeParse({ ...ok, name: ' A\u0000 ' }).success).toBe(false);
    expect(CommentInput.safeParse({ ...ok, name: 'a'.repeat(61) }).success).toBe(false);
    expect(CommentInput.safeParse({ ...ok, body: '\u200B\u200B\u200B\u200B\u200B\u200B' }).success).toBe(false);
    expect(CommentInput.safeParse({ ...ok, body: 'a'.repeat(1500) }).success).toBe(true);
    expect(CommentInput.safeParse({ ...ok, body: 'a'.repeat(1501) }).success).toBe(false);
    expect(CommentInput.safeParse({ ...ok, body: { $gt: '' } }).success).toBe(false);
  });
  it('drops a malformed visitor id or option instead of refusing the text', () => {
    expect(CommentInput.parse({ name: 'Asha', body: 'Hello there', vid: 'v1' })).toEqual({ name: 'Asha', body: 'Hello there' });
    expect(ResponseInput.parse({ body: 'Hello there', choice: 'a b', vid: 'v1' })).toEqual({ body: 'Hello there', choice: undefined });
    for (const choice of ['confused', 'not_helpful']) expect(ResponseInput.parse({ body: 'Hello there', choice }).choice).toBe(choice);
  });
  it('sees the trap field', () => {
    expect(trapped({ website: 'http://spam.test' })).toBe(true);
    for (const b of [{ website: '' }, { website: '  ' }, {}, null, undefined, 'x']) expect(trapped(b)).toBe(false);
  });
  it('slugs', () => {
    expect(SLUG.test('police-statements-sections-180-181-bnss')).toBe(true);
    for (const s of ['ab', 'Abc', 'a_b_c', 'a/b', 'a'.repeat(121), 'abc\n']) expect(SLUG.test(s)).toBe(false);
  });
});
