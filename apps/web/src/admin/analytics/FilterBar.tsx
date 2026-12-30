import { useId } from 'react';
import { DatePicker, Icon, Select } from '@lexdraft/ui';
import type { TrafficChannel, TrafficDevice, TrafficPlatform } from '@lexdraft/types';
import { CHANNELS, CHANNEL_LABELS, DEVICES, DEVICE_LABELS, PLATFORMS, PLATFORM_LABELS } from './channels';
import { activeFilterCount, DEFAULT_PRESET, PRESETS, previousRange, rangeFor, rangeText, todayIst, type DatePreset, type FilterState } from './filters';
// Long picks ("Meta ads (Instagram / Facebook)") stay on one line with "…"
// inside the box instead of wrapping over the label (admin UX review).
import '../views/admin-ai.css';

interface Props {
  state: FilterState;
  onChange: (next: FilterState) => void;
  /** Which dimension filters to offer (all by default). */
  dimensions?: Array<'channel' | 'platform' | 'device'>;
}

/**
 * One row of filters above every analytics view: dates, compare, channel,
 * platform, device. Wraps onto more lines on a phone.
 */
export function FilterBar({ state, onChange, dimensions = ['channel', 'platform', 'device'] }: Props) {
  const uid = useId();
  const today = todayIst();
  const prev = previousRange(state.from, state.to);
  const set = (patch: Partial<FilterState>) => onChange({ ...state, ...patch });

  const pickPreset = (p: DatePreset) => {
    if (p === 'custom') set({ preset: 'custom' });
    else set({ preset: p, ...rangeFor(p) });
  };
  const clearable = activeFilterCount(state) > 0 || state.preset !== DEFAULT_PRESET || !state.compare;

  return (
    <div className="acc-filters" role="group" aria-label="Filters">
      <div className="acc-filter">
        <label className="acc-filter-label" htmlFor={`${uid}-range`}>Dates</label>
        <Select<DatePreset>
          id={`${uid}-range`}
          value={state.preset}
          onChange={pickPreset}
          options={PRESETS.map((p) => ({ value: p.key, label: p.label }))}
          menuWidth={200}
        />
      </div>
      {state.preset === 'custom' && (
        <>
          <div className="acc-filter">
            <label className="acc-filter-label" htmlFor={`${uid}-from`}>From</label>
            <DatePicker id={`${uid}-from`} value={state.from} max={state.to} onChange={(v) => v && set({ from: v })} />
          </div>
          <div className="acc-filter">
            <label className="acc-filter-label" htmlFor={`${uid}-to`}>To</label>
            <DatePicker id={`${uid}-to`} value={state.to} min={state.from} max={today} onChange={(v) => v && set({ to: v })} />
          </div>
        </>
      )}
      {dimensions.includes('channel') && (
        <div className="acc-filter" title={state.channel ? CHANNEL_LABELS[state.channel] : undefined}>
          <label className="acc-filter-label" htmlFor={`${uid}-ch`}>Came from</label>
          <Select<'' | TrafficChannel>
            id={`${uid}-ch`}
            value={state.channel ?? ''}
            onChange={(v) => set({ channel: v || undefined })}
            options={[{ value: '', label: 'All channels' }, ...CHANNELS.map((c) => ({ value: c, label: CHANNEL_LABELS[c] }))]}
            menuWidth={260}
          />
        </div>
      )}
      {dimensions.includes('platform') && (
        <div className="acc-filter" title={state.platform ? PLATFORM_LABELS[state.platform] : undefined}>
          <label className="acc-filter-label" htmlFor={`${uid}-pf`}>Platform</label>
          <Select<'' | TrafficPlatform>
            id={`${uid}-pf`}
            value={state.platform ?? ''}
            onChange={(v) => set({ platform: v || undefined })}
            options={[{ value: '', label: 'Web and apps' }, ...PLATFORMS.map((p) => ({ value: p, label: PLATFORM_LABELS[p] }))]}
          />
        </div>
      )}
      {dimensions.includes('device') && (
        <div className="acc-filter">
          <label className="acc-filter-label" htmlFor={`${uid}-dv`}>Device</label>
          <Select<'' | TrafficDevice>
            id={`${uid}-dv`}
            value={state.device ?? ''}
            onChange={(v) => set({ device: v || undefined })}
            options={[{ value: '', label: 'All devices' }, ...DEVICES.map((d) => ({ value: d, label: DEVICE_LABELS[d] }))]}
          />
        </div>
      )}
      <label className="acc-compare">
        <input type="checkbox" checked={state.compare} onChange={(e) => set({ compare: e.target.checked })} />
        <span>
          Compare with previous period
          <span className="acc-compare-range">{rangeText(prev.from, prev.to)}</span>
        </span>
      </label>
      {clearable && (
        <button
          type="button"
          className="btn btn-ghost btn-sm acc-filter-reset"
          onClick={() => onChange({ preset: DEFAULT_PRESET, ...rangeFor(DEFAULT_PRESET), compare: true })}
        >
          <Icon name="close" size={14} /> Reset
        </button>
      )}
      <div className="acc-filter-summary" aria-live="polite">
        Showing <strong>{rangeText(state.from, state.to)}</strong>
      </div>
    </div>
  );
}
