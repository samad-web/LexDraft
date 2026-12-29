import { useCallback, useEffect, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { noteWork } from '@/lib/work-guard';

// Minimal Web Speech API surface — progressive enhancement. Browsers that lack
// it report `supported: false` and the hook no-ops.
type SpeechRecognitionLike = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((e: {
    resultIndex?: number;
    results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal?: boolean }>;
  }) => void) | null;
  onerror: ((e?: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
};

function getRecognitionCtor(): (new () => SpeechRecognitionLike) | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: new () => SpeechRecognitionLike;
    webkitSpeechRecognition?: new () => SpeechRecognitionLike;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

/**
 * Android app: the device recogniser returns one phrase per start(), so keep
 * restarting until the advocate taps stop (wantRef cleared). A silence
 * timeout ("no match") just restarts; repeated other failures give up rather
 * than loop. Exported for tests.
 */
export async function listenNative(
  lang: string,
  wantRef: { current: boolean },
  onResult: (text: string) => void,
): Promise<void> {
  const { SpeechRecognition } = await import('@capacitor-community/speech-recognition');
  const perm = await SpeechRecognition.requestPermissions().catch(() => null);
  if (perm?.speechRecognition !== 'granted') return;
  let failures = 0;
  while (wantRef.current && failures < 3) {
    try {
      const { matches } = await SpeechRecognition.start({
        language: lang, maxResults: 1, partialResults: false, popup: false,
      });
      failures = 0;
      const text = matches?.[0]?.trim();
      if (text && wantRef.current) onResult(text);
    } catch (err) {
      if (!/no match|didn't understand|speech timeout/i.test(String((err as Error)?.message ?? err))) failures += 1;
    }
  }
}

/** What the advocate should do when the browser's recogniser fails. Shown under
 *  the mic button (2026-12-27: dictation "not working" gave no sign of why). */
export function dictationErrorMessage(code: string | undefined, lang: string): string | null {
  switch (code) {
    case 'not-allowed':
    case 'service-not-allowed':
      return 'The microphone is blocked for this site. Click the icon left of the address bar, allow Microphone, then try again.';
    case 'audio-capture':
      return 'No microphone was found. Check that one is connected and that Windows allows your browser to use it (Settings → Privacy → Microphone).';
    case 'network':
      return 'Voice typing could not reach the browser\'s speech service. Check your internet connection and try again, in Chrome or Edge.';
    case 'language-not-supported':
      return `This browser cannot listen in this language (${lang}). Please type instead.`;
    default:
      return null; // no-speech, aborted: nothing to fix, keep listening
  }
}

/** Ends in a row with no phrase heard before dictation gives up, so a failing
 *  recogniser cannot restart for ever behind a "Listening…" button. */
const MAX_EMPTY_RESTARTS = 5;

/**
 * Browser (Web Speech API) session: continuous; restarted when the browser ends
 * it on its own, until the advocate stops (wantRef cleared), an error that a
 * restart cannot fix, or MAX_EMPTY_RESTARTS ends in a row with nothing heard.
 * Exported for tests.
 */
export function listenWeb(
  Ctor: new () => SpeechRecognitionLike,
  lang: string,
  wantRef: { current: boolean },
  recRef: { current: SpeechRecognitionLike | null },
  cb: { onResult: (text: string) => void; onError: (message: string) => void; onIdle: () => void },
): void {
  let emptyEnds = 0; // sessions in a row that ended with nothing heard
  let heard = false;
  const launch = () => {
    heard = false;
    const rec = new Ctor();
    rec.lang = lang;
    rec.interimResults = false;
    rec.continuous = true;
    rec.onresult = (ev) => {
      for (let i = ev.resultIndex ?? 0; i < ev.results.length; i += 1) {
        const r = ev.results[i];
        if (!r || r.isFinal === false) continue;
        const transcript = (r[0]?.transcript ?? '').trim();
        if (transcript) { heard = true; cb.onResult(transcript); }
      }
    };
    rec.onerror = (e) => {
      // Mic refused, no mic, no speech service, language not available:
      // restarting cannot help, so stop and say what to do.
      const message = dictationErrorMessage(e?.error, lang);
      if (message) {
        wantRef.current = false;
        cb.onError(message);
      }
    };
    rec.onend = () => {
      if (recRef.current !== rec) return; // superseded or stopped
      emptyEnds = heard ? 0 : emptyEnds + 1;
      if (wantRef.current && emptyEnds >= MAX_EMPTY_RESTARTS) {
        wantRef.current = false;
        cb.onError('Nothing was heard. Check the microphone, then tap Dictate and speak again.');
      }
      if (wantRef.current) {
        // The browser ended the session on its own (silence, timeout) -
        // pick straight back up so only the advocate's tap stops it.
        try { launch(); return; } catch { wantRef.current = false; }
      }
      recRef.current = null;
      cb.onIdle();
    };
    recRef.current = rec;
    rec.start();
  };
  try {
    launch();
  } catch {
    wantRef.current = false;
    recRef.current = null;
    cb.onIdle();
    cb.onError('Voice typing could not start in this browser. Please type instead, or try Chrome or Edge.');
  }
}

export interface Dictation {
  supported: boolean;
  listening: boolean;
  /** Why the last attempt stopped, in plain words; null when all is well. */
  error: string | null;
  /** Start dictating; `onResult` fires with each finished phrase until `stop()`. */
  start: (onResult: (text: string) => void) => void;
  stop: () => void;
  /** Start if idle, stop if already listening. */
  toggle: (onResult: (text: string) => void) => void;
}

/**
 * Shared voice-dictation hook (used by the Diary assistant bar, the Draft
 * panels, case notes and the new-case form). One active session at a time.
 * Defaults to the en-IN locale, which suits Indian-English legal dictation.
 *
 * Manual stop only: recognition runs in continuous mode and, because browsers
 * still end a session on their own after a pause or a network blip, it is
 * restarted automatically until the advocate taps stop. Each finished phrase
 * is delivered as it is recognised, so text appears while they keep talking.
 */
export function useDictation(lang = 'en-IN'): Dictation {
  const [listening, setListening] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const recRef = useRef<SpeechRecognitionLike | null>(null);
  // True while the advocate wants to keep listening; cleared only by stop().
  const wantRef = useRef(false);
  // The Android WebView has no Web Speech API; the app uses the device's own
  // recogniser through a Capacitor plugin instead.
  const native = Capacitor.isNativePlatform();
  const supported = native || getRecognitionCtor() !== null;

  const stop = useCallback(() => {
    wantRef.current = false;
    const rec = recRef.current;
    recRef.current = null;
    setListening(false);
    try { rec?.stop(); } catch { /* already stopped */ }
    if (native) void import('@capacitor-community/speech-recognition').then(({ SpeechRecognition }) => SpeechRecognition.stop()).catch(() => {});
  }, [native]);

  // Stop any in-flight recognition when the consumer unmounts.
  useEffect(() => () => {
    wantRef.current = false;
    try { recRef.current?.stop(); } catch { /* already stopped */ }
  }, []);

  const start = useCallback(
    (onResultIn: (text: string) => void) => {
      // Dictated text is work in progress: DifAi won't switch pages by itself (court-offline).
      const onResult = (text: string) => { noteWork(); onResultIn(text); };
      if (native) {
        stop();
        wantRef.current = true;
        setListening(true);
        void listenNative(lang, wantRef, onResult).finally(() => {
          wantRef.current = false;
          setListening(false);
        });
        return;
      }
      const Ctor = getRecognitionCtor();
      if (!Ctor) return;
      // Only one session at a time - end any previous one first.
      stop();
      wantRef.current = true;
      setError(null);
      setListening(true);
      listenWeb(Ctor, lang, wantRef, recRef, {
        onResult,
        onError: setError,
        onIdle: () => setListening(false),
      });
    },
    [lang, native, stop],
  );

  const toggle = useCallback(
    (onResult: (text: string) => void) => {
      if (listening) {
        stop();
        return;
      }
      start(onResult);
    },
    [listening, start, stop],
  );

  return { supported, listening, error, start, stop, toggle };
}
