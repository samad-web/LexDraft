/**
 * The Stop button while a draft streams, and the plain note once it was
 * stopped. A deliberate stop is not carried on in the background and only the
 * words already shown are charged (POST /drafting/cancel, then the connection
 * is dropped: useStreamDraft().stop).
 *
 * Sits in the drafting screen's document header (a wrapping flex row); the
 * note takes a line of its own.
 */
export interface DraftStopStream {
  isStreaming: boolean;
  stopping?: boolean;
  stopped?: boolean;
  text: string;
  stop: () => Promise<void>;
}

export const STOPPED_NOTE = 'You stopped this draft. Only the part shown here was charged.';
export const STOPPED_EMPTY_NOTE = 'You stopped this draft before any of it appeared.';

export function DraftStopControl({ stream }: { stream: DraftStopStream }) {
  if (stream.isStreaming) {
    return (
      <button
        type="button"
        className="btn btn-sm btn-ghost"
        onClick={() => { void stream.stop(); }}
        disabled={Boolean(stream.stopping)}
        title="Stop writing this draft. You keep the part already shown and pay only for that."
      >
        {stream.stopping ? 'Stopping…' : 'Stop'}
      </button>
    );
  }
  if (stream.stopped) {
    return (
      <div
        role="status"
        style={{ flexBasis: '100%', fontSize: 13, lineHeight: 1.5, color: 'var(--text-secondary)' }}
      >
        {stream.text.trim() ? STOPPED_NOTE : STOPPED_EMPTY_NOTE}
      </div>
    );
  }
  return null;
}
