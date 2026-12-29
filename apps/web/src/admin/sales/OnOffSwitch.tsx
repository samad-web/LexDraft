import './sales-ux.css';

/**
 * A labelled on/off switch (admin UX review 2026-12-29). A plain "Off" button
 * read as either the state or the action; this shows a track with the state
 * written next to it ("On" / "Off"), and the accessible name says what a
 * click does ("Switch on Sign-up flow"), with aria-checked for the state.
 */
export function OnOffSwitch({
  on, name, label, disabled, onToggle, onText = 'On', offText = 'Off',
}: {
  on: boolean;
  /** What is switched, e.g. the flow's name: gives "Switch on <name>" / "Switch off <name>". */
  name?: string;
  /** Older callers: a fixed accessible label, used when no name is given. */
  label?: string;
  disabled?: boolean;
  onToggle: () => void;
  onText?: string;
  offText?: string;
}) {
  const action = name ? `${on ? 'Switch off' : 'Switch on'} ${name}` : label;
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={action}
      title={action}
      disabled={disabled}
      onClick={onToggle}
      className={`onoff${on ? ' is-on' : ''}`}
    >
      <span className="onoff-track" aria-hidden><span className="onoff-knob" /></span>
      <span className="onoff-text" aria-hidden>{on ? onText : offText}</span>
    </button>
  );
}
