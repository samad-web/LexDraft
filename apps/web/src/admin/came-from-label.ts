import type { CameFrom } from '@lexdraft/types';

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

/** One line for the admin: where the sign-up first came from. '' = not recorded
 *  (accounts made before this, invited members, co-counsel guests). */
export function cameFromLabel(cf: CameFrom | null | undefined): string {
  if (!cf) return '';
  if (cf.utm_source) return `Campaign: ${[cf.utm_source, cf.utm_medium].filter(Boolean).join(' / ')}`;
  if (cf.ref) return SOURCES.find(([re]) => re.test(cf.ref!))?.[1] ?? `Website: ${cf.ref}`;
  return 'Direct (typed, bookmark or app link)';
}

/** The utm_* tags as one line, '' when there are none. */
export function campaignText(cf: CameFrom | null | undefined): string {
  if (!cf) return '';
  return (['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content'] as const)
    .filter((k) => cf[k])
    .map((k) => `${k.slice(4)}: ${cf[k]}`)
    .join(' · ');
}
