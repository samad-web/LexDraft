import type { CameFrom, TrafficChannel } from '@lexdraft/types';
import { CHANNEL_LABELS } from './analytics/channels';

// Checked in order; the first match names the source (features/came-from.md).
const SOURCES: [RegExp, string][] = [
  [/(^|\.)gemini\.google\.com$/, 'Gemini'],
  [/^com\.google\.android\.gm$/, 'Gmail app'],
  [/^com\.google\.android\.googlequicksearchbox$/, 'Google search'],
  [/(^|\.)play\.google\.com$/, 'Play Store'],
  [/(^|\.)google\.[a-z.]+$/, 'Google search'],
  [/(^|\.)bing\.com$/, 'Bing search'],
  [/(^|\.)duckduckgo\.com$/, 'DuckDuckGo search'],
  [/(^|\.)yahoo\.com$/, 'Yahoo search'],
  [/(^|\.)(chatgpt\.com|chat\.openai\.com)$/, 'ChatGPT'],
  [/(^|\.)perplexity\.ai$/, 'Perplexity'],
  [/(^|\.)claude\.ai$/, 'Claude'],
  [/(^|\.)copilot\.microsoft\.com$/, 'Copilot'],
  [/(^|\.)(whatsapp\.com|wa\.me)$/, 'WhatsApp'],
  [/(^|\.)(facebook\.com|fb\.com|fb\.me)$/, 'Facebook'],
  [/(^|\.)instagram\.com$/, 'Instagram'],
  [/(^|\.)(linkedin\.com|lnkd\.in)$/, 'LinkedIn'],
  [/(^|\.)(x\.com|twitter\.com|t\.co)$/, 'X (Twitter)'],
  [/(^|\.)(youtube\.com|youtu\.be)$/, 'YouTube'],
];

/** "Meta ads (Instagram / Facebook)" → "Meta ads": the channel name without its hint. */
export function shortChannelLabel(channel: string | null | undefined): string {
  if (!channel) return '';
  return (CHANNEL_LABELS[channel as TrafficChannel] ?? channel.replace(/_/g, ' ')).replace(/\s*\(.*\)\s*$/, '');
}

/** One line for the admin: where the sign-up first came from. '' = not recorded
 *  (accounts made before this, invited members, co-counsel guests).
 *  Campaign links read "Meta ads · awareness_dec2026" (channel from the API,
 *  same rule as Traffic & sources); the raw utm values go in a tooltip
 *  (cameFromRaw). */
export function cameFromLabel(cf: CameFrom | null | undefined, channel?: TrafficChannel | null): string {
  if (!cf) return '';
  if (cf.utm_source || cf.utm_medium) {
    const what = cf.utm_campaign?.trim() || cf.utm_source || cf.utm_medium;
    return `${channel ? shortChannelLabel(channel) : 'Campaign'} · ${what}`;
  }
  if (cf.ref) return SOURCES.find(([re]) => re.test(cf.ref!))?.[1] ?? `Website: ${cf.ref}`;
  return 'Direct'; // typed, a bookmark or an app link; the tooltip has the first page
}

/** The utm_* tags as one line, '' when there are none. */
export function campaignText(cf: CameFrom | null | undefined): string {
  if (!cf) return '';
  return (['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content'] as const)
    .filter((k) => cf[k])
    .map((k) => `${k.slice(4)}: ${cf[k]}`)
    .join(' · ');
}

/** Everything recorded, for a tooltip: "utm_source=meta · utm_medium=paid_social · referrer: … · first page: /". */
export function cameFromRaw(cf: CameFrom | null | undefined): string {
  if (!cf) return '';
  return [
    ...(['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content'] as const).filter((k) => cf[k]).map((k) => `${k}=${cf[k]}`),
    cf.ref ? `referrer: ${cf.ref}` : '',
    cf.landing ? `first page: ${cf.landing}` : '',
  ].filter(Boolean).join(' · ');
}
