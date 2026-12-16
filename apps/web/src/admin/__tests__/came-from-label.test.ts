import { afterEach, describe, expect, it, vi } from 'vitest';
import { campaignText, cameFromLabel } from '../came-from-label';
import { readCameFrom } from '@/lib/came-from';

// features/came-from.md

// Same key as seo/came-from.mjs CAME_FROM_KEY (pinned in seo/came-from.test.mjs).
const CAME_FROM_KEY = 'difai-came-from';

describe('cameFromLabel', () => {
  it.each([
    ['www.google.com', 'Google search'],
    ['www.google.co.in', 'Google search'],
    ['com.google.android.googlequicksearchbox', 'Google search'],
    ['gemini.google.com', 'Gemini'],
    ['play.google.com', 'Play Store'],
    ['com.google.android.gm', 'Gmail app'],
    ['www.bing.com', 'Bing search'],
    ['chatgpt.com', 'ChatGPT'],
    ['www.perplexity.ai', 'Perplexity'],
    ['web.whatsapp.com', 'WhatsApp'],
    ['l.facebook.com', 'Facebook'],
    ['lnkd.in', 'LinkedIn'],
    ['t.co', 'X (Twitter)'],
    ['www.livelaw.in', 'Website: www.livelaw.in'],
    ['notgoogle.com', 'Website: notgoogle.com'],
  ])('%s -> %s', (ref, label) => {
    expect(cameFromLabel({ ref })).toBe(label);
  });

  it('a campaign tag wins over the referrer', () => {
    expect(cameFromLabel({ ref: 'l.facebook.com', utm_source: 'fb-ads', utm_medium: 'cpc' })).toBe('Campaign: fb-ads / cpc');
  });

  it('no referrer and no tags = direct; nothing recorded = blank', () => {
    expect(cameFromLabel({ landing: '/' })).toBe('Direct (typed, bookmark or app link)');
    expect(cameFromLabel(null)).toBe('');
    expect(cameFromLabel(undefined)).toBe('');
  });

  it('campaignText lists the tags', () => {
    expect(campaignText({ utm_source: 'wa', utm_campaign: 'launch' })).toBe('source: wa · campaign: launch');
    expect(campaignText({ ref: 'x.com' })).toBe('');
  });
});

describe('readCameFrom', () => {
  const store = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    clear: () => store.clear(),
  });
  afterEach(() => localStorage.clear());

  it('reads what the page snippet saved (same key)', () => {
    localStorage.setItem(CAME_FROM_KEY, JSON.stringify({ ref: 'www.google.com', landing: '/faq' }));
    expect(readCameFrom()).toEqual({ ref: 'www.google.com', landing: '/faq' });
  });

  it('nothing saved or garbage -> undefined', () => {
    expect(readCameFrom()).toBeUndefined();
    localStorage.setItem(CAME_FROM_KEY, '{not json');
    expect(readCameFrom()).toBeUndefined();
    localStorage.setItem(CAME_FROM_KEY, '"text"');
    expect(readCameFrom()).toBeUndefined();
  });
});
