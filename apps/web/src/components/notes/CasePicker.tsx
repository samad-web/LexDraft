// my-notes: choose the case a note is for. Online it lists the firm's cases the
// viewer can see; with no signal it lists the cases saved for court.
import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Icon } from '@lexdraft/ui';
import { useCases } from '@/hooks/useCases';
import { useNotesOffline } from '@/hooks/useMyNotes';
import { getStore } from '@/lib/court/store';
import type { SavedCase } from '@/lib/court/prepare';

export interface PickedCase { id: string; title: string; cnr?: string; court?: string; client?: string; type?: string; stage?: string }

function useSavedCases(enabled: boolean) {
  return useQuery({
    queryKey: ['court-saved-cases-picker'],
    queryFn: async (): Promise<PickedCase[]> => {
      const store = await getStore();
      if (!store) return [];
      return (await store.list<SavedCase>('case')).map((r) => r.value.case).filter((c) => c?.id)
        .map((c) => ({ id: c.id, title: c.title, cnr: c.cnr, court: c.court, client: c.client, type: c.type, stage: c.stage }));
    },
    enabled,
    networkMode: 'always', // saved court cases: read with no signal too
  });
}

/** A searchable list of cases. `value` null = "Not on a case". */
export function CasePicker({ value, onChange, allowNone = true, autoFocus }: {
  value: string | null;
  onChange: (c: PickedCase | null) => void;
  allowNone?: boolean;
  autoFocus?: boolean;
}) {
  const offline = useNotesOffline();
  const live = useCases(undefined, { enabled: !offline });
  const saved = useSavedCases(offline || live.isError);
  const [q, setQ] = useState('');
  const all: PickedCase[] = useMemo(() => {
    if (!offline && live.data) return live.data.map((c) => ({ id: c.id, title: c.title, cnr: c.cnr, court: c.court, client: c.client, type: c.type, stage: c.stage }));
    return saved.data ?? [];
  }, [offline, live.data, saved.data]);
  const words = q.trim().toLowerCase();
  const shown = (words ? all.filter((c) => [c.title, c.cnr, c.client, c.court].some((t) => t?.toLowerCase().includes(words))) : all).slice(0, 60);
  const loading = offline ? saved.isLoading : live.isLoading;

  return (
    <div className="col" style={{ gap: 8 }}>
      <div className="row" style={{ gap: 8, alignItems: 'center' }}>
        <Icon name="search" size={14} aria-hidden />
        <input
          className="input"
          style={{ flex: 1, fontSize: 16 }}
          placeholder="Search cases by name, CNR or client"
          aria-label="Search cases"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          autoFocus={autoFocus}
        />
      </div>
      {offline && <p className="body-sm muted" style={{ margin: 0 }}>No signal: showing the cases saved on this device for court.</p>}
      <ul role="listbox" aria-label="Cases" style={{ listStyle: 'none', margin: 0, padding: 0, maxHeight: 300, overflowY: 'auto', border: '1px solid var(--border-subtle)', borderRadius: 8 }}>
        {allowNone && (
          <li>
            <button type="button" role="option" aria-selected={value === null} onClick={() => onChange(null)} className="notes-pick-row" data-on={value === null || undefined}>
              <strong>Not on a case yet</strong>
              <span className="body-sm muted">Only you see it. Add it to a case later.</span>
            </button>
          </li>
        )}
        {loading && <li className="body-sm muted" style={{ padding: 12 }}>Loading cases…</li>}
        {!loading && shown.length === 0 && <li className="body-sm muted" style={{ padding: 12 }}>{words ? `No case matches “${q.trim()}”.` : offline ? 'No cases are saved on this device yet.' : 'No cases yet.'}</li>}
        {shown.map((c) => (
          <li key={c.id}>
            <button type="button" role="option" aria-selected={value === c.id} onClick={() => onChange(c)} className="notes-pick-row" data-on={value === c.id || undefined}>
              <strong>{c.title}</strong>
              <span className="body-sm muted">{[c.cnr, c.court, c.client].filter(Boolean).join(' · ')}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
