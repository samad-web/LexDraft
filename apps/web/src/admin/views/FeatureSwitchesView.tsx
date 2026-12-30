import { LandRecordsSwitchCard } from './Firm360Cards';

// =============================================================================
// Feature switches (Configuration): platform-wide on / off switches that change
// what every customer sees. Moved off the Overview (admin polish 2026-12-29):
// the Overview is for reading the business, not for settings.
// =============================================================================

export function FeatureSwitchesView() {
  return (
    <div className="col stagger" style={{ gap: 24, maxWidth: 760 }}>
      <header>
        <div className="eyebrow" style={{ marginBottom: 8 }}>Configuration</div>
        <h1 className="display-md">Feature switches</h1>
        <p className="muted" style={{ fontSize: 13, marginTop: 8, lineHeight: 1.55 }}>
          Switches that turn a feature on or off for every customer at once. One firm can be set apart on its own page.
          Free launch plan switches are on the Free launch page.
        </p>
      </header>
      <LandRecordsSwitchCard />
    </div>
  );
}
