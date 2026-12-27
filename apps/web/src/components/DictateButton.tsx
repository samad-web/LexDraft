import { useState } from 'react';
import { Icon } from '@lexdraft/ui';
import { useDictation } from '@/hooks/useDictation';
import { DRAFT_LANGUAGES } from '@/lib/draftLanguages';

// The speaking language is the advocate's own, not the draft's (owner 2026-12-27:
// someone speaking Tamil may want an English draft). The browser recogniser needs
// it named, so a small picker sits beside the button and is remembered.
const SPEECH_KEY = 'difai.dictationLang';
const readSpeechLang = (): string => {
  try { return localStorage.getItem(SPEECH_KEY) || 'en-IN'; } catch { return 'en-IN'; }
};

// =============================================================================
// DictateButton - small mic toggle that speaks into a text field.
//
// Shared across the new-client and new-case forms (and anywhere a free-text
// field benefits from voice entry). Each final transcript is passed to
// onTranscript; the caller decides whether to append or replace. Hidden
// entirely on browsers without the Web Speech API so there's never a dead
// control. `mode='append'` (the default) is best for notes; `mode='replace'`
// suits short single-value fields like a name.
// =============================================================================

interface DictateButtonProps {
  /** Fires with the final transcript text. */
  onTranscript: (text: string) => void;
  /** Optional label; defaults to "Dictate". */
  label?: string;
  /** Small by default so it sits inline next to a field label. */
  size?: 'sm' | 'md';
  /** Show a speaking-language picker beside the button (remembered on this
   *  device). Without it the button listens in Indian English. */
  chooseLanguage?: boolean;
}

export function DictateButton({ onTranscript, label = 'Dictate', size = 'sm', chooseLanguage = false }: DictateButtonProps) {
  const [speechLang, setSpeechLang] = useState(chooseLanguage ? readSpeechLang : () => 'en-IN');
  const dictation = useDictation(speechLang);
  if (!dictation.supported) return null;
  const langName = DRAFT_LANGUAGES.find((l) => l.speech === speechLang)?.native ?? speechLang;

  return (
    <>
    <button
      type="button"
      className={`btn ${size === 'sm' ? 'btn-sm' : ''}${dictation.listening ? ' btn-primary' : ''}`}
      onClick={() => dictation.toggle(onTranscript)}
      aria-pressed={dictation.listening}
      title={dictation.listening ? 'Stop dictation' : `${label} (voice input, listens in ${langName})`}
      style={{ flexShrink: 0 }}
    >
      <Icon name="mic" size={12} />
      {dictation.listening ? 'Listening… tap to stop' : label}
    </button>
    {chooseLanguage && (
      <select
        className="input"
        aria-label="Language you will speak"
        title="Language you will speak. Tamil also picks up English words."
        value={speechLang}
        disabled={dictation.listening}
        onChange={(e) => {
          setSpeechLang(e.target.value);
          try { localStorage.setItem(SPEECH_KEY, e.target.value); } catch { /* private mode */ }
        }}
        style={{ width: 'auto', flexShrink: 0, height: 'var(--btn-sm-h, 32px)', minHeight: 0, paddingTop: 0, paddingBottom: 0, fontSize: 13 }}
      >
        {DRAFT_LANGUAGES.map((l) => <option key={l.speech} value={l.speech}>{l.native}</option>)}
      </select>
    )}
    {dictation.error && (
      <span role="alert" className="muted" style={{ fontSize: 12, color: 'var(--danger, #b42318)', maxWidth: 360 }}>
        {dictation.error}
      </span>
    )}
    </>
  );
}
