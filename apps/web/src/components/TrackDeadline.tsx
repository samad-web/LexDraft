import { useState } from 'react';
import { useCreateLimitation, type CreateLimitationInput } from '@/hooks/useLimitations';
import { useCan } from '@/hooks/useFirmAdmin';
import { useCases } from '@/hooks/useCases';
import { useNet } from '@/lib/connectivity';
import { useUIStore } from '@/store/ui';
import { CasePicker, type CasePick, type PickedCase } from '@/components/CasePicker';

/**
 * Owner 2026-12-30: "it should mention which case we are tracking the
 * limitation for". Under a calculator result: pick the case and save the
 * deadline to the tracker list for that case, with the statute basis.
 */

/** What the calculator worked out, ready to save. */
export interface TrackDraft {
  /** Filing type label, or the matter type. */
  filingType: string;
  /** ISO YYYY-MM-DD. */
  deadline: string;
  /** ISO YYYY-MM-DD trigger date the deadline was computed from. */
  computedFrom: string;
  matterType?: string;
  basisStatute?: string;
  basisSection?: string;
}

/** "Limitation Act 1963, Sch. I, Art. 19" -> statute + section. */
export function splitReference(ref: string | null | undefined): { basisStatute?: string; basisSection?: string } {
  const r = (ref ?? '').trim();
  if (!r) return {};
  const at = r.indexOf(', ');
  if (at < 0) return { basisStatute: r };
  return { basisStatute: r.slice(0, at).trim(), basisSection: r.slice(at + 2).trim() };
}

/** The new deadline for `c`. Exported for tests. */
export function trackInput(draft: TrackDraft, c: PickedCase): CreateLimitationInput {
  return {
    caseId: c.id,
    caseLabel: c.title.trim(),
    cnr: (c.cnr ?? '').trim(),
    forum: (c.court ?? '').trim(),
    filingType: draft.filingType,
    deadline: draft.deadline,
    computedFrom: draft.computedFrom,
    filedBy: '',
    ...(draft.matterType ? { matterType: draft.matterType } : {}),
    ...(draft.basisStatute ? { basisStatute: draft.basisStatute } : {}),
    ...(draft.basisSection ? { basisSection: draft.basisSection } : {}),
  };
}

/** Save the deadline for `c` and say so. True when saved. Exported for tests. */
export async function saveTracked(
  draft: TrackDraft,
  c: PickedCase,
  create: (input: CreateLimitationInput) => Promise<{ caseLabel: string }>,
  showToast: (t: { type: 'sage' | 'vermillion'; text: string }) => void,
): Promise<boolean> {
  try {
    const row = await create(trackInput(draft, c));
    showToast({ type: 'sage', text: `Deadline added for ${row.caseLabel}` });
    return true;
  } catch (err) {
    const msg =
      (err as { response?: { data?: { error?: string } } })?.response?.data?.error
      ?? (err as Error)?.message
      ?? 'Could not add the deadline';
    showToast({ type: 'vermillion', text: msg });
    return false;
  }
}

export function TrackDeadline({ draft }: { draft: TrackDraft }) {
  const canCreate = useCan('matter.create');
  const offline = useNet((s) => s.status === 'offline');
  const create = useCreateLimitation();
  const showToast = useUIStore((s) => s.showToast);
  const cases = useCases();
  const [pick, setPick] = useState<CasePick>({ caseId: null, label: '' });
  const picked = pick.caseId ? (cases.data ?? []).find((c) => c.id === pick.caseId) ?? null : null;
  // The last one saved, so the same deadline isn't added twice by a double tap.
  const [savedKey, setSavedKey] = useState<string | null>(null);

  if (!canCreate) return null;

  const key = `${pick.caseId}|${draft.filingType}|${draft.deadline}|${draft.computedFrom}`;
  const saved = savedKey === key;

  const onTrack = async () => {
    if (!picked || offline) return;
    if (await saveTracked(draft, picked, create.mutateAsync, showToast)) setSavedKey(key);
  };

  return (
    <div className="ct-track" aria-label="Track this deadline">
      <div className="col" style={{ gap: 2 }}>
        <span className="ct-eyebrow">Track this deadline</span>
        <span className="body-sm muted">
          Pick the case this deadline is for. It is added to the list below and to that case.
        </span>
      </div>
      <div className="ct-track-row">
        <CasePicker
          value={pick}
          onChange={(next) => setPick(next)}
          required
          placeholder="Which case is this deadline for?"
        />
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => void onTrack()}
          disabled={!pick.caseId || !picked || offline || create.isPending || saved}
        >
          {create.isPending ? 'Saving…' : saved ? 'Tracked' : 'Track for this case'}
        </button>
      </div>
      {offline && (
        <span className="body-xs muted">Saving a deadline needs internet. The calculator works offline.</span>
      )}
    </div>
  );
}
