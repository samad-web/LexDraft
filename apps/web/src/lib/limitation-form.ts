/**
 * The Add / Edit deadline form's case logic, kept out of the component so it
 * can be tested (owner 2026-12-30: "which case is this deadline for?").
 */
import { fillFromCase, type CasePick, type PickedCase } from '@/components/CasePicker';
import type { CreateLimitationInput, LimitationRow } from '@/hooks/useLimitations';

export interface CaseFields {
  pick: CasePick;
  cnr: string;
  forum: string;
  /** The case picked last (its CNR / court may still be in the fields). */
  lastPicked: PickedCase | null;
}

/**
 * The fields after the case box changes. A picked case replaces a CNR /
 * forum that is empty or still the last picked case's; typing to search
 * (no case yet) leaves them, and remembers the last case for the next pick.
 */
export function applyCasePick(
  form: CaseFields,
  next: CasePick,
  picked: PickedCase | null,
): CaseFields {
  if (!picked) return { ...form, pick: next };
  const filled = fillFromCase({ cnr: form.cnr, forum: form.forum }, picked, form.lastPicked);
  return { pick: next, cnr: filled.cnr, forum: filled.forum, lastPicked: picked };
}

export interface DeadlineFormValues {
  pick: CasePick;
  cnr: string;
  filingType: string;
  forum: string;
  deadline: string;
  filedBy: string;
}

/**
 * What the form sends. A picked case goes by id, so the deadline is filed to
 * that case even when another case has the same title. An edit that keeps
 * the case sends neither the id nor a new name: the link stays as it is
 * (also for a case closed since, and the shown "Title (CNR)" never replaces
 * the saved name). A typed name is sent as typed, without an id, as before.
 */
/**
 * The CNR the server will save, when the form cannot change it: a picked case
 * sent by id that has its own CNR (the server files the deadline with the
 * case's CNR). An edit that keeps the case sends no id, so its CNR stays
 * editable. Empty string: the CNR field is free.
 */
export function lockedCnr(
  pick: CasePick,
  editing: LimitationRow | null,
  cases: ReadonlyArray<{ id: string; cnr?: string | null }>,
): string {
  if (!pick.caseId || (editing && pick.caseId === editing.caseId)) return '';
  return (cases.find((c) => c.id === pick.caseId)?.cnr ?? '').trim();
}

export function limitationBody(v: DeadlineFormValues, editing: LimitationRow | null): CreateLimitationInput {
  const keepCase = !!editing && !!v.pick.caseId && v.pick.caseId === editing.caseId;
  return {
    caseLabel: keepCase && editing ? editing.caseLabel : v.pick.label.trim(),
    ...(v.pick.caseId && !keepCase ? { caseId: v.pick.caseId } : {}),
    cnr: v.cnr.trim(),
    filingType: v.filingType.trim(),
    forum: v.forum.trim(),
    deadline: v.deadline,
    filedBy: v.filedBy.trim(),
  };
}
