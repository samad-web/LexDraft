import { useMemo } from 'react';
import { Combobox } from '@lexdraft/ui';
import { useCases } from '@/hooks/useCases';

/**
 * phase2: the case box on task, expense, deadline and coverage forms. It was
 * a plain text field, so a typo filed the row under no case at all; now it
 * suggests the firm's cases (an exact pick links by id on the server - see
 * migration 0089's trigger), and still accepts free text for a case that
 * isn't in DifAi yet.
 */
export function MatterCombobox({
  value,
  onChange,
  required,
  autoFocus,
  placeholder,
  readOnly,
}: {
  value: string;
  onChange: (v: string) => void;
  required?: boolean;
  autoFocus?: boolean;
  placeholder?: string;
  readOnly?: boolean;
}) {
  const cases = useCases(undefined, { enabled: !readOnly });
  const options = useMemo(() => {
    const seen = new Set<string>();
    const list: Array<{ value: string; hint?: string }> = [];
    for (const c of cases.data ?? []) {
      const t = (c.title ?? '').trim();
      if (!t || seen.has(t.toLowerCase())) continue;
      seen.add(t.toLowerCase());
      list.push({ value: t, ...(c.court ? { hint: c.court } : {}) });
    }
    return list.sort((a, b) => a.value.localeCompare(b.value));
  }, [cases.data]);

  if (readOnly) {
    return (
      <input
        className="input"
        value={value}
        readOnly
        title="Locked to this case"
        style={{ cursor: 'not-allowed', color: 'var(--text-tertiary)' }}
      />
    );
  }
  return (
    <Combobox
      value={value}
      onChange={onChange}
      options={options}
      placeholder={placeholder ?? (cases.isLoading ? 'Loading your cases…' : 'Pick one of your cases')}
      required={required}
      autoFocus={autoFocus}
      emptyMessage={cases.isLoading ? 'Loading…' : 'No case with that name. It will be saved as typed.'}
    />
  );
}
