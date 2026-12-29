/**
 * Which channel brought a visit or a sign-up (build-docs/features/admin-analytics.md).
 * One function for page-view sessions (analytics), users.came_from (sign-ups made
 * before tracking started) and lead flow conditions, so the dashboard, the leads
 * board and the WhatsApp flows always agree.
 *
 * Order matters: an explicit utm tag beats a click id, which beats the referrer.
 */
import type { CameFrom, TrafficChannel } from '@lexdraft/types';

export interface ChannelInput {
  ref?: string | null;            // referrer host, e.g. www.google.com
  utm_source?: string | null;
  utm_medium?: string | null;
  utm_campaign?: string | null;
  fbclid?: boolean;
  gclid?: boolean;
  refCode?: string | null;        // ?ref= colleague link
  platform?: 'web' | 'android' | 'ios' | null;
}

export const CHANNEL_LABELS: Record<TrafficChannel, string> = {
  organic_search: 'Organic search',
  paid_search: 'Google ads',
  paid_social: 'Meta ads (Instagram / Facebook)',
  organic_social: 'Social media (unpaid)',
  whatsapp: 'WhatsApp',
  email: 'Email',
  ai_assistant: 'AI assistants (ChatGPT etc.)',
  referral: 'Referrals & other websites',
  direct: 'Direct',
  app: 'Mobile app',
};

export const CHANNELS = Object.keys(CHANNEL_LABELS) as TrafficChannel[];

const SEARCH = /(^|\.)(google\.[a-z.]+|bing\.com|duckduckgo\.com|yahoo\.com|yandex\.[a-z.]+|ecosia\.org|baidu\.com)$|^com\.google\.android\.googlequicksearchbox$/;
const SOCIAL = /(^|\.)(facebook\.com|fb\.com|fb\.me|instagram\.com|linkedin\.com|lnkd\.in|x\.com|twitter\.com|t\.co|youtube\.com|youtu\.be|threads\.net|reddit\.com|quora\.com|pinterest\.[a-z.]+|telegram\.org|t\.me)$|^(com\.instagram\.android|com\.facebook\.katana|com\.linkedin\.android)$/;
const WHATSAPP = /(^|\.)(whatsapp\.com|wa\.me)$|^com\.whatsapp(\.w4b)?$/;
const AI = /(^|\.)(chatgpt\.com|chat\.openai\.com|perplexity\.ai|gemini\.google\.com|claude\.ai|copilot\.microsoft\.com|you\.com|phind\.com)$/;
const MAIL = /(^|\.)(mail\.google\.com|outlook\.(live|office)\.com|mail\.yahoo\.com)$|^com\.google\.android\.gm$/;

const SOCIAL_SOURCES = /^(ig|insta|instagram|fb|facebook|meta|linkedin|li|twitter|x|youtube|yt|threads|reddit|quora|telegram)$/;
const SEARCH_SOURCES = /^(google|bing|yahoo|duckduckgo|ddg)$/;
/** Sources only our Meta ads use (Ads Manager URL parameters: utm_source=meta,
 *  often with no utm_medium): paid even without a medium. */
const META_AD_SOURCES = /^(meta|meta_ads|fb_ads|ig_ads|facebook_ads|instagram_ads)$/;
const PAID_MEDIUM = /^(cpc|ppc|paid|paid_social|paidsocial|paid-social|ads?|cpm|display|sponsored|boost(ed)?)$/;

const norm = (s: string | null | undefined) => (s ?? '').trim().toLowerCase();

export function classifyChannel(i: ChannelInput): TrafficChannel {
  const src = norm(i.utm_source);
  const med = norm(i.utm_medium);
  const ref = norm(i.ref);

  if (src || med) {
    if (/^(whatsapp|wa|wasi)$/.test(src) || med === 'whatsapp') return 'whatsapp';
    if (med === 'email' || med === 'e-mail' || med === 'newsletter' || src === 'email' || src === 'newsletter') return 'email';
    if (/^(chatgpt|chatgpt\.com|openai|perplexity|gemini|claude|copilot)$/.test(src)) return 'ai_assistant';
    if (META_AD_SOURCES.test(src) && med !== 'social' && med !== 'organic') return 'paid_social';
    const paid = PAID_MEDIUM.test(med) || !!i.fbclid || !!i.gclid;
    if (SOCIAL_SOURCES.test(src)) return paid ? 'paid_social' : 'organic_social';
    if (SEARCH_SOURCES.test(src)) return paid ? 'paid_search' : 'organic_search';
    if (med === 'social') return 'organic_social';
    if (med === 'referral' || med === 'partner' || med === 'invite') return 'referral';
    if (paid) return i.gclid ? 'paid_search' : 'paid_social';
    return 'referral';
  }
  // Meta adds fbclid to every outbound click, ads or not; without utm tags we
  // can't tell an ad from a shared post, so fbclid alone counts as social.
  if (i.gclid) return 'paid_search';
  if (i.refCode) return 'referral';
  if (ref) {
    if (WHATSAPP.test(ref)) return 'whatsapp';
    if (AI.test(ref)) return 'ai_assistant';
    if (MAIL.test(ref)) return 'email';
    if (SEARCH.test(ref)) return 'organic_search';
    if (SOCIAL.test(ref)) return 'organic_social';
    return 'referral';
  }
  if (i.fbclid) return 'organic_social';
  if (i.platform === 'android' || i.platform === 'ios') return 'app';
  return 'direct';
}

/** Channel of a sign-up from users.came_from (null = not recorded). */
export function channelOfCameFrom(cf: CameFrom | null | undefined): TrafficChannel | null {
  if (!cf) return null;
  return classifyChannel(cf);
}

/** Short source name for tables: utm_source, else the referrer host without www, else '(direct)'. */
export function sourceName(i: ChannelInput): string {
  const src = norm(i.utm_source);
  if (src) return src;
  const ref = norm(i.ref).replace(/^www\./, '');
  if (ref) return ref;
  return i.platform === 'android' || i.platform === 'ios' ? `(${i.platform} app)` : '(direct)';
}

/** The channel name without its bracketed hint: "Meta ads (Instagram / Facebook)" → "Meta ads". */
export function shortChannelLabel(c: TrafficChannel): string {
  return CHANNEL_LABELS[c].replace(/\s*\(.*\)\s*$/, '');
}

/**
 * "Came from" for people (Users list, lead panel, firm page): the channel and
 * the campaign, e.g. "Meta ads · awareness_dec2026"; for referrals and unpaid
 * social / AI the site instead ("Referrals & other websites · lawrato.com").
 * `raw` holds the utm / referrer values for a tooltip. '' when not recorded.
 */
export function cameFromText(cf: CameFrom | null | undefined): { channel: TrafficChannel | null; label: string; raw: string } {
  if (!cf) return { channel: null, label: '', raw: '' };
  const channel = classifyChannel(cf);
  const campaign = (cf.utm_campaign ?? '').trim();
  const src = sourceName(cf);
  const showSite = !campaign && !src.startsWith('(') && ['referral', 'organic_social', 'ai_assistant', 'organic_search'].includes(channel);
  const detail = campaign || (showSite ? src : '');
  const raw = [
    ...(['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content'] as const).filter((k) => cf[k]).map((k) => `${k}=${cf[k]}`),
    cf.ref ? `referrer: ${cf.ref}` : '',
    cf.landing ? `first page: ${cf.landing}` : '',
  ].filter(Boolean).join(' · ');
  return { channel, label: detail ? `${shortChannelLabel(channel)} · ${detail}` : shortChannelLabel(channel), raw };
}
