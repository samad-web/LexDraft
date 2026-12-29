/** WhatsApp reply router intents (nurture v2): English, Hindi / Hinglish, Tamil / Tanglish. */
import { describe, expect, it } from 'vitest';
import { classify, MEDIA_PLACEHOLDER } from '../sales/reply-intents';
import { STOP_WORDS, START_WORDS } from '../sales/rules';

const cases: Array<[string, ReturnType<typeof classify>]> = [
  // STOP: marketing only
  ['STOP', 'stop_marketing'], ['Stop.', 'stop_marketing'], ['please stop', 'stop_marketing'], ['Stop promotions', 'stop_marketing'],
  ['unsubscribe', 'stop_marketing'], ['Opt out', 'stop_marketing'], ['optout', 'stop_marketing'], ['no more', 'stop_marketing'],
  ['band karo', 'stop_marketing'], ['Bandh karo bhai', 'stop_marketing'], ['बंद', 'stop_marketing'], ['बंद करो', 'stop_marketing'],
  ['mat bhejo', 'stop_marketing'], ['nahi chahiye', 'stop_marketing'], ['venda', 'stop_marketing'], ['vendam', 'stop_marketing'],
  ['வேண்டாம்', 'stop_marketing'], ['stop pannunga', 'stop_marketing'], ["Please don't send me these", 'stop_marketing'],
  // STOP ALL / START
  ['STOP ALL', 'stop_all'], ['stop everything', 'stop_all'],
  ['START', 'start'], ['unstop', 'start'], ['Subscribe', 'start'],
  // consent buttons
  ['Yes, send tips', 'consent_yes'], ['No thanks', 'consent_no'], ['no, thanks', 'consent_no'],
  // wrong number / who is this
  ['Wrong number', 'wrong_number'], ['galat number hai', 'wrong_number'], ['not me sorry', 'wrong_number'], ['thavaru number', 'wrong_number'],
  ['Who is this?', 'who_is_this'], ['aap kaun?', 'who_is_this'], ['yaaru neenga', 'who_is_this'], ['which company is this', 'who_is_this'],
  ['आप कौन हैं', 'who_is_this'],
  // price
  ['What is the price?', 'price'], ['kitna hai', 'price'], ['evlo', 'price'], ['evvalavu aagum?', 'price'], ['How much for 3 people', 'price'],
  ['₹?', 'price'], ['fees for chambers plan', 'price'], ['कितना है', 'price'], ['எவ்வளவு', 'price'],
  // call me
  ['Call me', 'call_me'], ['call pannunga', 'call_me'], ['phone karo', 'call_me'], ['call at 6 pm', 'call_me'], ['pls call back', 'call_me'],
  // data safety
  ['Is my client data safe?', 'data_safety'], ['where is it stored', 'data_safety'], ['do you train on my files', 'data_safety'], ['NDA?', 'data_safety'],
  // acks
  ['👍', 'emoji_ack'], ['🙏🏻', 'emoji_ack'], ['ok', 'emoji_ack'], ['Thanks', 'emoji_ack'], ['nandri', 'emoji_ack'], ['Ok thank you', 'emoji_ack'],
  // other
  ['I will check and come back', 'other'], ['cancel', 'other'], ['How do I cancel my demo?', 'other'], ['😡', 'other'],
  ['stop by my office tomorrow', 'other'],
];

describe('reply intents', () => {
  it.each(cases)('%s -> %s', (text, intent) => {
    expect(classify(text)).toBe(intent);
  });

  it('media: a voice note or file with no text', () => {
    expect(classify('', { media: true })).toBe('voice_or_media');
    expect(classify(MEDIA_PLACEHOLDER, { media: true })).toBe('voice_or_media');
    expect(classify(MEDIA_PLACEHOLDER)).toBe('voice_or_media');
    // A caption that asks something is the question.
    expect(classify('price?', { media: true })).toBe('price');
    expect(classify('see attached', { media: true })).toBe('voice_or_media');
  });

  it('"cancel" is no longer a stop word; the old lists still work', () => {
    expect(STOP_WORDS.has('cancel')).toBe(false);
    expect(STOP_WORDS.has('stop')).toBe(true);
    expect(STOP_WORDS.has('stop all')).toBe(true);
    expect(START_WORDS.has('start')).toBe(true);
  });
});
