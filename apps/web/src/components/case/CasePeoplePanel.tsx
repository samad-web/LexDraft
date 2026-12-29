import { useMemo, useState } from 'react';
import { Select } from '@lexdraft/ui';
import { useTeammates } from '@/hooks/useAssignments';
import {
  ON_CASE_LABEL,
  useAddCasePerson,
  useCasePeople,
  useRemoveCasePerson,
  useSetCasePrivate,
} from '@/hooks/useCaseAccess';
import { useUIStore } from '@/store/ui';

// =============================================================================
// People on this case + the Private switch (API migration 0144).
// Admins and the case's lead add or remove firm members; only admins switch
// Private. A private case is seen only by the people listed here.
// =============================================================================

function errText(err: unknown, fallback: string): string {
  return (err as { response?: { data?: { error?: string } } })?.response?.data?.error ?? fallback;
}

export function CasePeoplePanel({ caseId }: { caseId: string }) {
  const people = useCasePeople(caseId);
  const teammates = useTeammates();
  const add = useAddCasePerson(caseId);
  const remove = useRemoveCasePerson(caseId);
  const setPrivate = useSetCasePrivate(caseId);
  const showToast = useUIStore((s) => s.showToast);
  const [pick, setPick] = useState('');

  const data = people.data;
  const onIds = useMemo(() => new Set((data?.people ?? []).map((p) => p.userId)), [data]);
  const options = useMemo(
    () => [
      { value: '', label: 'Add a colleague…' },
      ...(teammates.data ?? [])
        .filter((t) => !onIds.has(t.id))
        .map((t) => ({ value: t.id, label: `${t.name} · ${t.role}` })),
    ],
    [teammates.data, onIds],
  );

  if (people.isLoading) return <div className="card cs-people"><p className="cs-muted">Loading…</p></div>;
  if (!data) return null;

  const onAdd = async (userId: string) => {
    setPick(userId);
    if (!userId) return;
    try {
      await add.mutateAsync(userId);
      showToast({ type: 'sage', text: 'Added to this case' });
    } catch (err) {
      showToast({ type: 'vermillion', text: errText(err, 'Could not add them') });
    } finally {
      setPick('');
    }
  };

  const onRemove = async (userId: string, name: string) => {
    try {
      await remove.mutateAsync(userId);
      showToast({ type: 'sage', text: `${name} removed from this case` });
    } catch (err) {
      showToast({ type: 'vermillion', text: errText(err, 'Could not remove them') });
    }
  };

  const onTogglePrivate = async () => {
    try {
      const next = !data.isPrivate;
      await setPrivate.mutateAsync(next);
      showToast({
        type: 'sage',
        text: next ? 'Private: only the people on this case can see it' : 'No longer private',
      });
    } catch (err) {
      showToast({ type: 'vermillion', text: errText(err, 'Could not change this') });
    }
  };

  return (
    <div className="card cs-people">
      <div className="cs-cc-head">
        <div style={{ minWidth: 0, flex: '1 1 320px' }}>
          <h2 className="cs-card-title">People on this case</h2>
          <p className="cs-card-sub" style={{ maxWidth: 620 }}>
            {data.isPrivate
              ? 'This case is private: only the people below can see it, its documents, hearings and tasks.'
              : 'The people working this case. When your firm shows advocates only their own cases, these are the people who see it.'}
          </p>
        </div>
        {data.canSetPrivate && (
          <button
            type="button"
            role="switch"
            aria-checked={data.isPrivate}
            aria-label="Private case"
            className={`btn${data.isPrivate ? ' btn-primary' : ''}`}
            disabled={setPrivate.isPending}
            onClick={() => void onTogglePrivate()}
          >
            {data.isPrivate ? 'Private: on' : 'Private: off'}
          </button>
        )}
      </div>

      <ul className="cs-people-list" style={{ listStyle: 'none', margin: '12px 0 0', padding: 0 }}>
        {data.people.length === 0 && <li className="cs-muted">Nobody yet.</li>}
        {data.people.map((p) => (
          <li
            key={p.userId}
            className="row"
            style={{ alignItems: 'center', gap: 10, padding: '8px 0', borderTop: '1px solid var(--border-subtle)' }}
          >
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontWeight: 600 }}>{p.name}</div>
              <div className="cs-muted" style={{ fontSize: 12 }}>
                {p.role ? `${p.role} · ` : ''}{ON_CASE_LABEL[p.onCaseAs]}
              </div>
            </div>
            {data.canManage && p.removable && (
              <button
                type="button"
                className="btn btn-sm"
                disabled={remove.isPending}
                onClick={() => void onRemove(p.userId, p.name)}
              >
                Remove
              </button>
            )}
          </li>
        ))}
      </ul>

      {data.canManage && options.length > 1 && (
        <div style={{ marginTop: 12, maxWidth: 360 }}>
          <Select
            value={pick}
            onChange={(v) => void onAdd(v)}
            options={options}
            disabled={add.isPending || teammates.isLoading}
          />
        </div>
      )}
    </div>
  );
}
