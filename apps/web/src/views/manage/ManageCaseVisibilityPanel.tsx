import { useCaseVisibility, useSetCaseVisibility } from '@/hooks/useCaseAccess';
import { useUIStore } from '@/store/ui';

// =============================================================================
// Firm setting "Advocates see only their own cases" (API migration 0144).
// Off by default. When on, members who aren't admins see only the cases they
// are on (lead, member, added it, or have a task on it). Admins still see
// every case that isn't private. Private cases are switched per case, on the
// case's Co-counsel tab.
// =============================================================================

export function ManageCaseVisibilityPanel() {
  const setting = useCaseVisibility();
  const save = useSetCaseVisibility();
  const showToast = useUIStore((s) => s.showToast);

  if (setting.isLoading) return <div className="fm-loading">Loading…</div>;
  const on = setting.data?.ownCasesOnly ?? false;

  const toggle = async () => {
    try {
      await save.mutateAsync(!on);
      showToast({
        type: 'sage',
        text: !on ? 'Advocates now see only their own cases' : 'Everyone in the firm sees every case again (except private ones)',
      });
    } catch (err) {
      showToast({
        type: 'vermillion',
        text: (err as { response?: { data?: { error?: string } } })?.response?.data?.error ?? 'Could not save this',
      });
    }
  };

  return (
    <div className="col" style={{ gap: 16 }}>
      <div
        className="fm-manage-intro"
        style={{ alignItems: 'center' }}
      >
        <div style={{ flex: 1, minWidth: 0 }}>
          <div className="fm-panel-title">Advocates see only their own cases</div>
          <p style={{ margin: '6px 0 0' }}>
            When this is on, an advocate sees only the cases they lead, were added to, added
            themselves, or hold a task on, and only those cases' documents, hearings, tasks and
            bills. Admins still see every case that isn't private.
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={on}
          aria-label="Advocates see only their own cases"
          className={`btn${on ? ' btn-primary' : ''}`}
          style={{ minWidth: 72 }}
          disabled={save.isPending}
          onClick={() => void toggle()}
        >
          {on ? 'On' : 'Off'}
        </button>
      </div>
      <p className="muted" style={{ fontSize: 12, margin: 0 }}>
        To hide one case from everyone else, including other admins, open the case and switch
        it to Private on its Co-counsel tab. Add colleagues there under "People on this case".
      </p>
    </div>
  );
}
