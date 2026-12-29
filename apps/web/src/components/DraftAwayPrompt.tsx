import { useEffect, useRef } from 'react';
import { Icon } from '@lexdraft/ui';
import { useAwayDrafts, useDismissAwayDraft } from '@/hooks/useDrafting';

/**
 * "Your <doc type> draft finished while you were away. Open it." A draft whose
 * connection dropped (closed tab, lost signal) finishes on the server and is
 * saved to My drafts; this offers it on the drafting page until it is opened
 * or dismissed (both mark its bell notification read).
 */
export function DraftAwayPrompt({ openDraftId, onOpen }: {
  /** The draft on screen now: it is not offered, and counts as seen. */
  openDraftId: string | null;
  /** Opens the saved draft; false when the advocate chose not to. */
  onOpen: (draftId: string) => boolean;
}) {
  const away = useAwayDrafts();
  const dismiss = useDismissAwayDraft();
  const seen = useRef(new Set<string>());
  const items = away.data?.items ?? [];

  const markSeen = (notificationId: string) => {
    if (seen.current.has(notificationId)) return;
    seen.current.add(notificationId);
    dismiss.mutate(notificationId);
  };

  // Opened another way (the bell, a push): no need to offer it again.
  const openHit = items.find((i) => i.draftId === openDraftId);
  useEffect(() => {
    if (openHit) markSeen(openHit.notificationId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openHit?.notificationId]);

  const item = items.find((i) => i.draftId !== openDraftId && !seen.current.has(i.notificationId));
  if (!item) return null;
  return (
    <div
      className="card"
      role="status"
      style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 14px', flexWrap: 'wrap' }}
    >
      <Icon name="draft" size={14} />
      <span className="body-sm" style={{ flex: '1 1 220px' }}>
        Your {item.docType} draft finished while you were away.
      </span>
      <button
        className="btn btn-sm btn-primary"
        type="button"
        onClick={() => { if (onOpen(item.draftId)) markSeen(item.notificationId); }}
      >
        Open it
      </button>
      <button
        className="btn btn-sm btn-ghost"
        type="button"
        aria-label="Dismiss"
        title="Dismiss"
        onClick={() => markSeen(item.notificationId)}
      >
        <Icon name="close" size={12} />
      </button>
    </div>
  );
}
