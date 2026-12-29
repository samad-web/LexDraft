import { Skeleton } from '@lexdraft/ui';
import type { FreePlanSwitchState } from '@lexdraft/types';
import { useFreePlanSwitches, useSetFreePlanSwitch } from '../queries';
import { useUIStore } from '@/store/ui';
import { OnOffSwitch } from '../sales/OnOffSwitch';

// =============================================================================
// Free launch plan - solo advocates and law students use DifAi free until
// 1 June 2027. Each switch opens or locks a feature group for every free
// account at once (api: lib/free-plan.ts, permissions.service). Paid and
// trialling firms are unaffected.
// =============================================================================

export function FreePlanView() {
  const { data: switches = [], isLoading } = useFreePlanSwitches();
  const setSwitch = useSetFreePlanSwitch();
  const showToast = useUIStore((s) => s.showToast);

  const toggle = (s: FreePlanSwitchState) => {
    setSwitch.mutate(
      { key: s.key, enabled: !s.enabled },
      {
        onSuccess: () => showToast({ type: 'cobalt', text: `${s.label} ${s.enabled ? 'locked' : 'opened'} for free accounts` }),
        onError: (err) => showToast({ type: 'vermillion', text: (err as Error)?.message || 'Couldn’t change the switch' }),
      },
    );
  };

  return (
    <div className="col stagger" style={{ gap: 24 }}>
      <header>
        <div className="eyebrow" style={{ marginBottom: 8 }}>Free launch (older accounts only)</div>
        <h1 className="display-md">Free launch plan</h1>
        <p className="muted" style={{ fontSize: 13, marginTop: 8, maxWidth: 640, lineHeight: 1.55 }}>
          Free-launch accounts (existing users only) are free until 1 June 2027, with 25 AI credits a month and 1 GB of
          file storage. New sign-ups pick a paid plan. These switches open or lock a feature
          for every free account at once; the change applies within a minute.
        </p>
      </header>

      <section className="card" style={{ padding: 24 }}>
        <h2 className="heading-lg" style={{ marginBottom: 4 }}>Features on the free plan</h2>
        <p className="muted" style={{ fontSize: 12.5, margin: '0 0 16px' }}>
          Each switch shows the feature&rsquo;s state now: <strong>Open</strong> (free accounts can use it) or <strong>Locked</strong>. Click it to change.
        </p>
        <div className="col" style={{ gap: 10 }}>
          {isLoading
            ? Array.from({ length: 4 }, (_, i) => <Skeleton key={i} height={56} />)
            : switches.map((s) => (
              <div
                key={s.key}
                style={{
                  display: 'flex', alignItems: 'center', gap: 16, padding: '12px 14px',
                  border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-sm)',
                }}
              >
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontWeight: 600 }}>{s.label}</div>
                  <div className="muted" style={{ fontSize: 12 }}>{s.description}</div>
                  {/* The state in words, so "Locked" + a button never reads two ways. */}
                  <div style={{ fontSize: 12, marginTop: 4, fontWeight: 500 }}>
                    {s.enabled ? 'Free accounts can use this now.' : 'Free accounts see this as locked.'}
                  </div>
                </div>
                <OnOffSwitch
                  on={s.enabled}
                  onText="Open"
                  offText="Locked"
                  label={`${s.enabled ? 'Lock' : 'Open'} ${s.label} for free accounts`}
                  disabled={setSwitch.isPending}
                  onToggle={() => toggle(s)}
                />
              </div>
            ))}
        </div>
      </section>
    </div>
  );
}
