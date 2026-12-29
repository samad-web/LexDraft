import { describe, expect, it } from 'vitest';
import { channelOfCameFrom, classifyChannel, sourceName } from '../traffic-channel';

describe('classifyChannel', () => {
  it.each([
    [{ ref: 'www.google.com' }, 'organic_search'],
    [{ ref: 'www.google.co.in' }, 'organic_search'],
    [{ ref: 'com.google.android.googlequicksearchbox' }, 'organic_search'],
    [{ ref: 'www.bing.com' }, 'organic_search'],
    [{ ref: 'gemini.google.com' }, 'ai_assistant'],
    [{ ref: 'chatgpt.com' }, 'ai_assistant'],
    [{ ref: 'l.instagram.com' }, 'organic_social'],
    [{ ref: 'lm.facebook.com', fbclid: true }, 'organic_social'],
    [{ ref: 'web.whatsapp.com' }, 'whatsapp'],
    [{ ref: 'mail.google.com' }, 'email'],
    [{ ref: 'barandbench.com' }, 'referral'],
    [{ utm_source: 'instagram', utm_medium: 'paid' }, 'paid_social'],
    [{ utm_source: 'ig', utm_medium: 'cpc' }, 'paid_social'],
    [{ utm_source: 'facebook', fbclid: true }, 'paid_social'],
    [{ utm_source: 'instagram', utm_medium: 'social' }, 'organic_social'],
    // Our Meta ad links: utm_source=meta, usually no utm_medium (owner's Ads Manager setup).
    [{ utm_source: 'meta', utm_campaign: 'difai_awareness_dec2026', utm_content: 'video15' }, 'paid_social'],
    [{ utm_source: 'Meta' }, 'paid_social'],
    [{ utm_source: 'fb_ads' }, 'paid_social'],
    [{ utm_source: 'ig_ads', utm_medium: 'story' }, 'paid_social'],
    [{ utm_source: 'meta', utm_medium: 'social' }, 'organic_social'],
    [{ utm_source: 'whatsapp', utm_campaign: 'signup_day1' }, 'whatsapp'],
    [{ utm_source: 'google', utm_medium: 'cpc' }, 'paid_search'],
    [{ gclid: true }, 'paid_search'],
    [{ utm_source: 'newsletter' }, 'email'],
    [{ refCode: 'ADV123' }, 'referral'],
    [{ platform: 'ios' as const }, 'app'],
    [{}, 'direct'],
  ])('%o → %s', (input, expected) => {
    expect(classifyChannel(input)).toBe(expected);
  });

  it('reads users.came_from', () => {
    expect(channelOfCameFrom(null)).toBeNull();
    expect(channelOfCameFrom({ ref: 'www.google.com', landing: '/guides/x' })).toBe('organic_search');
    expect(channelOfCameFrom({ landing: '/' })).toBe('direct');
  });

  it('names the source', () => {
    expect(sourceName({ utm_source: 'Instagram' })).toBe('instagram');
    expect(sourceName({ ref: 'www.google.com' })).toBe('google.com');
    expect(sourceName({})).toBe('(direct)');
    expect(sourceName({ platform: 'android' })).toBe('(android app)');
  });
});

describe('cameFromText (friendly "Came from")', () => {
  it('channel name without its hint, then the campaign; raw values for the tooltip', async () => {
    const { cameFromText } = await import('../traffic-channel');
    const r = cameFromText({ utm_source: 'meta', utm_medium: 'paid_social', utm_campaign: 'awareness_dec2026', landing: '/' });
    expect(r).toEqual({ channel: 'paid_social', label: 'Meta ads · awareness_dec2026', raw: 'utm_source=meta · utm_medium=paid_social · utm_campaign=awareness_dec2026 · first page: /' });
    expect(cameFromText({ ref: 'www.google.com' }).label).toBe('Organic search · google.com');
    expect(cameFromText({ landing: '/' }).label).toBe('Direct');
    expect(cameFromText(null)).toEqual({ channel: null, label: '', raw: '' });
  });
});
