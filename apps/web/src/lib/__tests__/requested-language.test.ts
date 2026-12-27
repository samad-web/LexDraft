import { describe, expect, it } from 'vitest';
import { requestedDraftLanguage as req } from '@/lib/requestedLanguage';

// Owner 2026-12-27: whether the advocate speaks or types in Tamil or English, saying
// "draft in English" / "draft in Tamil" sets the draft language.
describe('draft language asked for in the advocate\'s own words', () => {
  it('English instructions', () => {
    expect(req('Draft a legal notice under Section 138 in Tamil.')).toBe('TA');
    expect(req('Please prepare the plaint for S.F. No. 77/4, Rs. 2,00,000 in Tamil')).toBe('TA'); // abbreviations do not end the sentence
    expect(req('I need it in English')).toBe('EN');
    expect(req('Give me a Hindi version')).toBe('HI');
    expect(req('draft this in the Telugu language')).toBe('TE');
    expect(req('Write the bail application in Malayalam')).toBe('ML');
  });

  it('Tamil instructions (spoken or typed)', () => {
    expect(req('காசோலை திரும்பி வந்தது. ஆங்கிலத்தில் டிராஃப்ட் செய்யுங்கள்')).toBe('EN');
    expect(req('இதை தமிழில் ஒரு சட்ட அறிவிப்பாக தயார் செய்யவும்')).toBe('TA');
    expect(req('ஆங்கில மொழியில் எழுதி கொடுங்க')).toBe('EN');
    expect(req('இந்தியில் வரைவு வேண்டும்')).toBe('HI');
  });

  it('Tamil-English mix', () => {
    expect(req('இதை English-ல draft பண்ணுங்க')).toBe('EN');
    expect(req('notice-ஐ Tamil-ல draft பண்ணு')).toBe('TA');
  });

  it('Hindi instructions', () => {
    expect(req('चेक बाउंस हुआ है। अंग्रेज़ी में ड्राफ्ट करो')).toBe('EN');
    expect(req('इसे तमिल में तैयार कीजिए')).toBe('TA');
    expect(req('हिंदी में लिख दो')).toBe('HI');
  });

  it('facts that merely mention a language do not switch it', () => {
    expect(req('Rent Court, Chennai, Tamil Nadu. Draft an eviction petition.')).toBeNull();
    expect(req('Draft a petition in Tamil Nadu Rent Court')).toBeNull();
    expect(req('I need a reply. The notice was sent in Tamil.')).toBeNull();
    expect(req('அறிவிப்பு தமிழில் அனுப்பப்பட்டது.')).toBeNull();
    expect(req('வாதி தமிழில் மட்டுமே பேசுவார்')).toBeNull();
    expect(req('The client speaks only Tamil and Hindi')).toBeNull();
    expect(req('')).toBeNull();
  });

  it('the last instruction wins', () => {
    expect(req('Draft it in Tamil. Actually, no, draft it in English.')).toBe('EN');
    expect(req('ஆங்கிலத்தில் டிராஃப்ட் செய். இல்லை, தமிழில் டிராஃப்ட் செய்')).toBe('TA');
  });
});
