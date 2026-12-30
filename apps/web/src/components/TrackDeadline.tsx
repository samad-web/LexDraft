import { useState } from 'react';
import type { LimitationCalculation } from '@lexdraft/types';
import {
  useCreateLimitation,
  type ComputeDeadlineResult,
  type CreateLimitationInput,
} from '@/hooks/useLimitations';
import { useCan } from '@/hooks/useFirmAdmin';
import { useCases } from '@/hooks/useCases';
import { useNet } from '@/lib/connectivity';
import { useUIStore } from '@/store/ui';
import { CasePicker, type CasePick, type PickedCase } from '@/components/CasePicker';

/**
 * Owner 2026-12-30: "it should mention which case we are tracking the
 * limitation for". Under a calculator result: pick the case and save the
 * deadline(s) to the tracker list for that case, with the statute basis.
 *
 * Only firm dates are saved. A date that is only an estimate (NI Act s.138
 * without the date the notice was received, the rough s.138 matter rule) is
 * never saved as a deadline: the estimate there is the LATEST possible date,
 * so the real one can be earlier.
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

/** What "Track for this case" saves for a result, and what to tell the advocate. */
export interface TrackPlan {
  drafts: TrackDraft[];
  /** Shown above the case box (what is saved, what is not and why). */
  note?: string;
}

/** "Limitation Act 1963, Sch. I, Art. 19" -> statute + section. */
export function splitReference(ref: string | null | undefined): { basisStatute?: string; basisSection?: string } {
  const r = (ref ?? '').trim();
  if (!r) return {};
  const at = r.indexOf(', ');
  if (at < 0) return { basisStatute: r };
  return { basisStatute: r.slice(0, at).trim(), basisSection: r.slice(at + 2).trim() };
}

export const NI138_ID = 'ni138-dishonor';
const NI_ACT = 'Negotiable Instruments Act 1881';
export const NI138_NOTICE = 'Send demand notice (NI Act §138)';
export const NI138_COMPLAINT = 'File complaint (NI Act §138)';

/**
 * By filing type. NI Act s.138 is a ladder: without the date the drawer
 * received the notice, only the 30-day notice deadline is firm (and it can't
 * be extended), so only that is saved; with the date, the complaint deadline
 * is exact and is saved (the notice was received, so its own deadline is of
 * no more use). Every other filing type has one deadline. Exported for tests.
 */
export function planForFiling(result: LimitationCalculation, noticeReceivedDate?: string | null): TrackPlan {
  if (result.filingType.id !== NI138_ID) {
    return {
      drafts: [{
        filingType: result.filingType.label,
        deadline: result.deadline,
        computedFrom: result.triggerDate,
        ...splitReference(result.filingType.reference),
      }],
    };
  }
  if (noticeReceivedDate) {
    return {
      drafts: [{
        filingType: NI138_COMPLAINT,
        deadline: result.deadline,
        computedFrom: noticeReceivedDate,
        basisStatute: NI_ACT,
        basisSection: '§138 proviso (c), §142(1)(b)',
      }],
      note: `Saves the last day to file the complaint (${result.deadline}), worked out from the notice received on ${noticeReceivedDate}.`,
    };
  }
  const notice = result.steps.find((s) => /demand notice/i.test(s.label)) ?? result.steps[0];
  if (!notice) return { drafts: [], note: 'Enter the date the notice was received to track this.' };
  return {
    drafts: [{
      filingType: NI138_NOTICE,
      deadline: notice.date,
      computedFrom: result.triggerDate,
      basisStatute: NI_ACT,
      basisSection: '§138 proviso (b)',
    }],
    note:
      `Saves the last day to send the demand notice (${notice.date}). It cannot be extended. `
      + 'The complaint dates above are only an estimate, so they are not saved: once the notice is received, '
      + 'enter that date and calculate again to track the complaint deadline.',
  };
}

/** The matter-type rule that is only a rough estimate (the s.138 ladder). */
export function isEstimateRule(r: { matterType: string; notes?: string | null }): boolean {
  return /rough estimate/i.test(r.notes ?? '') || (/§\s*138\b/.test(r.matterType) && /ladder/i.test(r.matterType));
}

/** By matter type. Exported for tests. */
export function planForRule(result: ComputeDeadlineResult): TrackPlan {
  if (isEstimateRule(result)) {
    return {
      drafts: [],
      note:
        'This date is a rough estimate, so it can\'t be tracked. Use "By filing type" and pick '
        + '"Section 138 NI Act - full ladder" to track the notice and complaint deadlines.',
    };
  }
  return {
    drafts: [{
      filingType: result.matterType,
      deadline: result.deadline,
      computedFrom: result.computedFrom,
      matterType: result.matterType,
      basisStatute: result.basisStatute,
      basisSection: result.basisSection,
    }],
  };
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

/** Save the deadlines for `c` and say so. True when all were saved.
 *  Exported for tests. */
export async function saveTracked(
  drafts: ReadonlyArray<TrackDraft>,
  c: PickedCase,
  create: (input: CreateLimitationInput) => Promise<{ caseLabel: string }>,
  showToast: (t: { type: 'sage' | 'vermillion'; text: string }) => void,
): Promise<boolean> {
  let label = c.title.trim();
  let done = 0;
  try {
    for (const d of drafts) {
      const row = await create(trackInput(d, c));
      label = row.caseLabel;
      done += 1;
    }
    if (done === 0) return false;
    showToast({
      type: 'sage',
      text: done === 1 ? `Deadline added for ${label}` : `${done} deadlines added for ${label}`,
    });
    return true;
  } catch (err) {
    const msg =
      (err as { response?: { data?: { error?: string } } })?.response?.data?.error
      ?? (err as Error)?.message
      ?? 'Could not add the deadline';
    showToast({ type: 'vermillion', text: done > 0 ? `${done} of ${drafts.length} saved. ${msg}` : msg });
    return false;
  }
}

export function TrackDeadline({ plan }: { plan: TrackPlan }) {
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

  const { drafts, note } = plan;
  const key = `${pick.caseId}|${drafts.map((d) => `${d.filingType}|${d.deadline}|${d.computedFrom}`).join('|')}`;
  const saved = savedKey === key;

  const onTrack = async () => {
    if (!picked || offline || drafts.length === 0) return;
    if (await saveTracked(drafts, picked, create.mutateAsync, showToast)) setSavedKey(key);
  };

  return (
    <div className="ct-track" aria-label="Track this deadline">
      <div className="col" style={{ gap: 2 }}>
        <span className="ct-eyebrow">Track this deadline</span>
        {drafts.length > 0 && (
          <span className="body-sm muted">
            Pick the case this deadline is for. It is added to the list below and to that case.
          </span>
        )}
        {note && <span className="body-sm">{note}</span>}
      </div>
      {drafts.length > 0 && (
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
      )}
      {offline && drafts.length > 0 && (
        <span className="body-xs muted">Saving a deadline needs internet. The calculator works offline.</span>
      )}
    </div>
  );
}
