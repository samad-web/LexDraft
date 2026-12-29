import { Icon } from '@lexdraft/ui';
import type { AnalyticsChannelRow } from '@lexdraft/types';
import { CHANNEL_LABELS } from './channels';
import { fmtNum, fmtPct } from './format';

/** Channels with fewer visitors than this are too small to call "best". */
export const MIN_VISITORS = 20;

/** The channel that turns the biggest share of visitors into sign-ups (enough visitors only). */
export function bestChannel(rows: AnalyticsChannelRow[]): AnalyticsChannelRow | null {
  const big = rows.filter((r) => r.visitors >= MIN_VISITORS && r.signups > 0);
  return big.reduce<AnalyticsChannelRow | null>((b, r) => (!b || r.conversionRate > b.conversionRate ? r : b), null);
}

/** One plain sentence: which channel converts best, against Google search. */
export function ChannelInsight({ rows }: { rows: AnalyticsChannelRow[] }) {
  const best = bestChannel(rows);
  if (!best) return null;
  const google = rows.find((r) => r.channel === 'organic_search' && r.visitors >= MIN_VISITORS);
  const vs = google && google.channel !== best.channel
    ? ` Google search: ${fmtPct(google.conversionRate)}, from ${fmtNum(google.visitors)} visitors.`
    : '';
  const tip = best.channel === 'ai_assistant'
    ? ' People who find DifAi through ChatGPT and other AI assistants arrive ready to sign up: keep the website answering the questions they ask.'
    : '';
  return (
    <div className="acc-insight" role="note">
      <Icon name="sparkle" size={16} />
      <p>
        <strong>{best.label || CHANNEL_LABELS[best.channel]}</strong> turns <strong>{fmtPct(best.conversionRate)}</strong> of visitors into sign-ups,
        the best of any channel ({fmtNum(best.signups)} of {fmtNum(best.visitors)}).{vs}{tip}
      </p>
    </div>
  );
}
