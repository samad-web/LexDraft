import type { TrafficChannel, TrafficDevice, TrafficPlatform } from '@lexdraft/types';

// Mirrors CHANNEL_LABELS in apps/api/src/lib/traffic-channel.ts. Change both together
// (admin/__tests__/analytics-filters.test.ts checks they match).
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

/** One line under each channel name, so the owner knows what it counts. */
export const CHANNEL_HINTS: Record<TrafficChannel, string> = {
  organic_search: 'Google, Bing and others, not ads',
  paid_search: 'Clicks on Google ads',
  paid_social: 'Instagram and Facebook ads',
  organic_social: 'Posts and profiles on Instagram, LinkedIn, YouTube…',
  whatsapp: 'Links in WhatsApp chats and our follow-up messages',
  email: 'Links in emails',
  ai_assistant: 'ChatGPT, Gemini, Perplexity, Claude',
  referral: 'Other websites and colleague invite links',
  direct: 'Typed the address or used a bookmark',
  app: 'Opened inside the Android or iPhone app',
};

export const channelLabel = (c: string) => CHANNEL_LABELS[c as TrafficChannel] ?? c;

export const PLATFORM_LABELS: Record<TrafficPlatform, string> = {
  web: 'Website',
  android: 'Android app',
  ios: 'iPhone app',
};
export const PLATFORMS = Object.keys(PLATFORM_LABELS) as TrafficPlatform[];
export const platformLabel = (p: string) => PLATFORM_LABELS[p as TrafficPlatform] ?? p;

export const DEVICE_LABELS: Record<TrafficDevice, string> = {
  mobile: 'Phone',
  tablet: 'Tablet',
  desktop: 'Computer',
};
export const DEVICES = Object.keys(DEVICE_LABELS) as TrafficDevice[];
export const deviceLabel = (d: string) => DEVICE_LABELS[d as TrafficDevice] ?? d;
