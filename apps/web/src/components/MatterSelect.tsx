import { useMemo } from 'react';
import { useCases } from '@/hooks/useCases';
import { shownCnr } from '@/lib/cnr';

/** What a document is filed under: a matter (by id + its title) or nothing. */
export interface MatterChoice {
  caseId: string | null;
  label: string;
}

interface Props {
  value: MatterChoice;
  onChange: (next: MatterChoice) => void;
  /** Load the matter list only while the surrounding form is open. */
  enabled?: boolean;
  id?: string;
}

const norm = (s: string) => s.trim().toLowerCase();
const OLD = '__old__';

/**
 * doc-sync: the MATTER field of the document forms. Before this it was a
 * free-text box, so "Mehta vs Skyline" typed for the matter "Mehta v. Skyline
 * Developers" never showed in that case. Now it lists the firm's matters; a
 * document carries the matter's id, so a later rename doesn't lose it either.
 * A label from before (that matches no matter) stays selectable as it is.
 */
export function MatterSelect({ value, onChange, enabled = true, id }: Props) {
  const { data: cases = [], isLoading } = useCases(undefined, { enabled });
  const matters = useMemo(
    () => [...cases].sort((a, b) => a.title.localeCompare(b.title)),
    [cases],
  );
  const byLabel = value.label ? matters.find((c) => norm(c.title) === norm(value.label)) : undefined;
  const selectedId = value.caseId && matters.some((c) => c.id === value.caseId) ? value.caseId : byLabel?.id;
  const oldLabel = !selectedId && value.label.trim() && value.label !== '-' ? value.label : '';

  return (
    <select
      id={id}
      className="input"
      aria-label="Case"
      value={selectedId ?? (oldLabel ? OLD : '')}
      onChange={(e) => {
        const v = e.target.value;
        if (v === OLD) return;
        if (!v) { onChange({ caseId: null, label: '' }); return; }
        const c = matters.find((m) => m.id === v);
        if (c) onChange({ caseId: c.id, label: c.title });
      }}
    >
      <option value="">{isLoading ? 'Loading cases…' : 'Not filed to a case'}</option>
      {oldLabel && <option value={OLD}>{oldLabel} (no matching matter)</option>}
      {matters.map((c) => (
        <option key={c.id} value={c.id}>
          {c.title}{shownCnr(c.cnr) ? ` · ${shownCnr(c.cnr)}` : ''}
        </option>
      ))}
    </select>
  );
}
