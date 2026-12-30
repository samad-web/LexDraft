import { useEffect, useMemo } from 'react';
import { Combobox } from '@lexdraft/ui';
import { useCases, type CaseListItem } from '@/hooks/useCases';

/**
 * Limitation (owner 2026-12-30): "which case is this deadline for?". A case
 * box that picks one of the advocate's cases BY ID, so two cases with the
 * same title stay apart (MatterCombobox only keeps the title). Search by
 * title, CNR or court. Each case shows its CNR (or court) on the right; two
 * cases with one title get the CNR added to the name.
 *
 * With `allowFreeText` the advocate can still type a name that is not one of
 * their cases (saved as typed, without a link), as the old box allowed.
 */
export interface CasePick {
  /** The picked case; null when the text names none of the cases. */
  caseId: string | null;
  /** What the box shows (the case title, or the typed name). */
  label: string;
}

/** The subset of a case the forms use. */
export type PickedCase = Pick<CaseListItem, 'id' | 'title' | 'cnr' | 'court'>;

export interface CaseOption {
  value: string;
  hint?: string;
  case: PickedCase;
}

const key = (s: string | null | undefined) => (s ?? '').trim().toLowerCase();

/** One option per case, by id. Exported for tests. */
export function caseOptions(cases: ReadonlyArray<PickedCase>): CaseOption[] {
  const live = cases.filter((c) => (c.title ?? '').trim());
  const count = new Map<string, number>();
  for (const c of live) count.set(key(c.title), (count.get(key(c.title)) ?? 0) + 1);
  const used = new Set<string>();
  const out: CaseOption[] = [];
  for (const c of live) {
    const title = c.title.trim();
    let value = title;
    if ((count.get(key(title)) ?? 0) > 1) {
      // Same title twice: tell them apart by CNR, else by court. None of
      // them keeps the bare title, so typing the title alone picks none.
      const tag = (c.cnr ?? '').trim() || (c.court ?? '').trim() || 'no CNR';
      value = `${title} (${tag})`;
    }
    // Still the same (no CNR, same court): number them.
    let n = 2;
    const stem = value;
    while (used.has(key(value))) value = `${stem} #${n++}`;
    used.add(key(value));
    const hint = (c.cnr ?? '').trim() || (c.court ?? '').trim();
    out.push({ value, ...(hint ? { hint } : {}), case: c });
  }
  return out.sort((a, b) => a.value.localeCompare(b.value));
}

/** The case a typed text names exactly (case and spaces ignored), else null. */
export function caseForText(options: ReadonlyArray<CaseOption>, text: string): PickedCase | null {
  const k = key(text);
  if (!k) return null;
  return options.find((o) => key(o.value) === k)?.case ?? null;
}

/** The one case with this exact title, or null when there is none or more
 *  than one (then a name-only deadline can't be told apart). Exported for tests. */
export function uniqueCaseForTitle(cases: ReadonlyArray<PickedCase>, title: string): PickedCase | null {
  const k = key(title);
  if (!k) return null;
  const hits = cases.filter((c) => key(c.title) === k);
  return hits.length === 1 ? hits[0]! : null;
}

export function CasePicker({
  value,
  onChange,
  required,
  autoFocus,
  allowFreeText = false,
  placeholder,
  id,
}: {
  value: CasePick;
  /** `picked` is the case when one was chosen (to fill CNR / forum). */
  onChange: (next: CasePick, picked: PickedCase | null) => void;
  required?: boolean;
  autoFocus?: boolean;
  allowFreeText?: boolean;
  placeholder?: string;
  id?: string;
}) {
  const cases = useCases();
  const options = useMemo(() => caseOptions(cases.data ?? []), [cases.data]);
  const linked = value.caseId ? (cases.data ?? []).find((c) => c.id === value.caseId) ?? null : null;

  // An old deadline saved by name only: once the cases load, link it when
  // exactly one case has that title (CNR / forum are left as they are).
  const hitForLabel = !value.caseId ? uniqueCaseForTitle(cases.data ?? [], value.label) : null;
  useEffect(() => {
    if (hitForLabel) onChange({ caseId: hitForLabel.id, label: value.label }, null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hitForLabel?.id]);

  return (
    <div className="col" style={{ gap: 4 }}>
      <Combobox
        id={id}
        value={value.label}
        onChange={(text) => {
          const hit = caseForText(options, text);
          onChange({ caseId: hit?.id ?? null, label: text }, hit);
        }}
        options={options}
        placeholder={placeholder ?? (cases.isLoading ? 'Loading your cases…' : 'Search your cases by title or CNR')}
        required={required}
        autoFocus={autoFocus}
        invalid={!allowFreeText && !!value.label.trim() && !value.caseId}
        emptyMessage={
          cases.isLoading
            ? 'Loading…'
            : allowFreeText
              ? 'No case with that name. It will be saved as typed, without a link to a case.'
              : 'No case with that name. Add the case in Cases first.'
        }
      />
      {value.caseId ? (
        <span className="body-xs muted">
          For case: <strong>{linked?.title ?? value.label}</strong>
          {linked?.cnr ? <> · <span className="mono">{linked.cnr}</span></> : null}
        </span>
      ) : value.label.trim() ? (
        <span className="body-xs muted" role={allowFreeText ? undefined : 'alert'}>
          {allowFreeText
            ? 'Not one of your cases. Pick one from the list to link this deadline to the case.'
            : 'Pick a case from the list.'}
        </span>
      ) : null}
    </div>
  );
}

/**
 * CNR and forum after picking `picked`. The case's values go into a field
 * that is empty or still holds the previously picked case's value (so
 * switching case never keeps the first case's CNR); what the advocate typed
 * is kept. Exported for tests.
 */
export function fillFromCase(
  current: { cnr: string; forum: string },
  picked: PickedCase | null,
  previous: PickedCase | null = null,
): { cnr: string; forum: string } {
  if (!picked) return current;
  const stale = (v: string, prev: string | null | undefined) => !v.trim() || (!!previous && key(v) === key(prev));
  return {
    cnr: stale(current.cnr, previous?.cnr) ? (picked.cnr ?? '').trim() : current.cnr,
    forum: stale(current.forum, previous?.court) ? (picked.court ?? '').trim() : current.forum,
  };
}
