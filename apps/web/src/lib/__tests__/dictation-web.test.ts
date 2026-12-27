import { beforeEach, describe, expect, it, vi } from 'vitest';

// Browser dictation (Web Speech API), 2026-12-27: Dictate "not working" gave no
// sign of why, could restart for ever behind "Listening…", and always listened in
// English (the speaking language is now picked beside the button). The recogniser is faked: each instance records its language and the
// test drives its events.
vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: () => false } }));

const { listenWeb, dictationErrorMessage } = await import('@/hooks/useDictation');
const { DRAFT_LANGUAGES } = await import('@/lib/draftLanguages');

type Ev = { resultIndex?: number; results: Array<Array<{ transcript: string }> & { isFinal?: boolean }> };
class FakeRec {
  static made: FakeRec[] = [];
  lang = '';
  interimResults = true;
  continuous = false;
  started = false;
  onresult: ((e: Ev) => void) | null = null;
  onerror: ((e?: { error?: string }) => void) | null = null;
  onend: (() => void) | null = null;
  constructor() { FakeRec.made.push(this); }
  start() { this.started = true; }
  stop() {}
  say(text: string) { const r = Object.assign([{ transcript: text }], { isFinal: true }); this.onresult?.({ resultIndex: 0, results: [r] }); }
  fail(error: string) { this.onerror?.({ error }); this.onend?.(); }
  end() { this.onend?.(); }
}

const last = () => FakeRec.made[FakeRec.made.length - 1]!;
let heard: string[];
let errors: string[];
let idle: number;
const want = { current: true };
const rec = { current: null as unknown as FakeRec | null };
const go = (lang = 'en-IN') => listenWeb(FakeRec as never, lang, want, rec as never, {
  onResult: (t) => heard.push(t), onError: (m) => errors.push(m), onIdle: () => { idle += 1; },
});

beforeEach(() => {
  FakeRec.made = []; heard = []; errors = []; idle = 0;
  want.current = true; rec.current = null;
});

describe('browser dictation', () => {
  it('listens in the language asked for, and passes each phrase on', () => {
    go('ta-IN');
    expect(last().lang).toBe('ta-IN');
    expect(last().continuous).toBe(true);
    last().say('காசோலை திரும்பி வந்தது');
    expect(heard).toEqual(['காசோலை திரும்பி வந்தது']);
  });

  it('a blocked microphone stops and says how to allow it', () => {
    go();
    last().fail('not-allowed');
    expect(errors[0]).toMatch(/microphone is blocked/i);
    expect(idle).toBe(1);
    expect(FakeRec.made).toHaveLength(1); // no restart
  });

  it('no speech service (network) stops instead of restarting for ever', () => {
    go();
    last().fail('network');
    expect(errors[0]).toMatch(/speech service/);
    expect(FakeRec.made).toHaveLength(1);
  });

  it('silence restarts, but five empty sessions in a row stop with a message', () => {
    go();
    for (let i = 0; i < 4; i += 1) last().end();
    expect(FakeRec.made).toHaveLength(5); // restarted 4 times
    expect(errors).toEqual([]);
    last().end();
    expect(errors[0]).toMatch(/Nothing was heard/);
    expect(idle).toBe(1);
  });

  it('a session that heard something resets the count', () => {
    go();
    for (let i = 0; i < 4; i += 1) last().end();
    last().say('hello');
    last().end();
    for (let i = 0; i < 4; i += 1) last().end();
    expect(errors).toEqual([]);
    expect(idle).toBe(0);
  });

  it('the advocate stopping ends it quietly', () => {
    go();
    want.current = false;
    rec.current = null; // what the hook's stop() does
    last().end();
    expect(errors).toEqual([]);
    expect(FakeRec.made).toHaveLength(1);
  });

  it('no-speech and aborted are not errors to show', () => {
    expect(dictationErrorMessage('no-speech', 'en-IN')).toBeNull();
    expect(dictationErrorMessage('aborted', 'en-IN')).toBeNull();
    expect(dictationErrorMessage('language-not-supported', 'as-IN')).toMatch(/as-IN/);
  });

  it('every draft language has a speech code for the speaking-language picker', () => {
    expect(DRAFT_LANGUAGES.map((l) => l.speech)).toEqual(
      ['en-IN', 'hi-IN', 'ta-IN', 'te-IN', 'kn-IN', 'ml-IN', 'mr-IN', 'gu-IN', 'bn-IN', 'pa-IN', 'or-IN', 'as-IN']);
  });
});
