/**
 * What a WhatsApp reply from a lead is about (whatsapp-nurture-v2.md, reply
 * router). English, Hindi / Hinglish and Tamil / Tanglish. Pure: the inbound
 * service decides what each intent does.
 *
 * Careful by design: a STOP must be unmistakable ("stop", "band karo"), and a
 * word like "cancel" is NOT a stop (a paying advocate asking how to cancel a
 * demo must not be cut off). Anything unclear is 'other', which a person reads.
 */

export type ReplyIntent =
  | 'stop_marketing' | 'stop_all' | 'start' | 'consent_yes' | 'consent_no' | 'student_waitlist' | 'wrong_number' | 'who_is_this'
  | 'price' | 'call_me' | 'data_safety' | 'voice_or_media' | 'emoji_ack' | 'other';

/** The button text on marketing templates (templates-v2.ts STOP_PROMOTIONS). */
export const STOP_PROMOTIONS_TEXT = 'stop promotions';
/** The consent question's buttons (askConsent). */
export const CONSENT_YES = 'Yes, send tips';
export const CONSENT_NO = 'No thanks';
/** The quick reply on student_day0_v2 (templates-v2.ts): "tell me when a student plan opens". */
export const STUDENT_WAITLIST = 'Tell me first';

/** Lower case, one space, no punctuation. */
function plainText(text: string): string {
  return text
    .normalize('NFC')
    .toLowerCase()
    .replace(/\u200b|\u200c|\u200d|\ufe0f/g, '')
    .replace(/[“”"'`’]/g, '')
    .replace(/[.,!?;:\-_*~]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** plainText, with polite fillers dropped ("please stop sir" -> "stop"). */
export function normaliseIntentText(text: string): string {
  return plainText(text)
    .replace(/^(?:(?:please|pls|plz|kindly|sir|madam|mam|ji|bhai|anna)\s+)+/, '')
    .replace(/(?:\s+(?:please|pls|plz|sir|madam|mam|ji|bhai|anna|now))+$/, '')
    .trim();
}

export const STOP_ALL_PHRASES = new Set(['stop all', 'stop everything', 'stop all messages']);
/** Whole-message matches: short words that could mean something else inside a sentence. */
export const STOP_MARKETING_EXACT = new Set([
  'stop', STOP_PROMOTIONS_TEXT, 'unsubscribe', 'opt out', 'optout', 'no more', 'band karo', 'bandh karo', 'band kar do', 'bandh kar do',
  'बंद', 'बंद करो', 'बंद कर दो', 'mat bhejo', 'nahi chahiye', 'nahin chahiye', 'venda', 'vendam', 'வேண்டாம்', 'stop pannunga', 'stop pannu',
  'stop sending', 'stop messages', 'stop messaging', 'dont send', 'do not send',
]);
/** Phrases that mean STOP wherever they appear. */
const STOP_MARKETING_ANYWHERE = [
  'unsubscribe', 'opt out', 'optout', STOP_PROMOTIONS_TEXT, 'band karo', 'bandh karo', 'बंद करो', 'mat bhejo', 'stop pannunga',
  'stop sending', 'stop messaging', 'stop these messages', 'dont send me', 'do not send me', 'dont message me', 'do not message me',
];
export const START_PHRASES = new Set(['start', 'unstop', 'subscribe']);

const words = (list: string[]) => new RegExp(`(?:^|[^\\p{L}\\p{M}\\p{N}])(?:${list.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})(?=$|[^\\p{L}\\p{M}\\p{N}])`, 'u');

/**
 * Wrong number: the WHOLE message only ("wrong number", "galat number hai").
 * Inside a sentence ("not me, my junior booked it") it is a person's job.
 */
const WRONG_NUMBER_EXACT = new Set([
  'wrong number', 'wrong no', 'wrong num', 'its a wrong number', 'it is a wrong number', 'this is a wrong number', 'sorry wrong number', 'wrong number sorry',
  'galat number', 'galat no', 'galat number hai', 'ye galat number hai', 'yeh galat number hai', 'गलत नंबर', 'गलत नंबर है',
  'thavaru number', 'thavarana number', 'thappu number', 'thavaru', 'தவறான எண்', 'தப்பு நம்பர்',
  'not my number', 'this is not my number', 'this is not my no',
]);
const WHO_IS_THIS = words(['who is this', 'who r u', 'who are you', 'who is it', 'aap kaun', 'kaun ho', 'kaun hai', 'kon ho', 'yaaru', 'yaar neenga', 'neenga yaaru', 'which company', 'what is difai', 'आप कौन', 'कौन हो', 'कौन है', 'யார்', 'யாரு']);
/** "What is this?" alone is a who-is-this; "what is this draft format" is not. */
const WHO_IS_THIS_EXACT = new Set(['what is this', 'what is this number', 'whats this', 'what is this about']);
// No "charge" (charge sheet), "rs" / "rate" / "fee" (cheque amounts, interest, court fee): a person reads those.
const PRICE = words(['price', 'prices', 'pricing', 'plan price', 'cost', 'costs', 'fees', 'kitna', 'kitne', 'kitni', 'kinna', 'evlo', 'evvalavu', 'evvalo', 'vilai', 'how much', 'plan cost', 'subscription cost', 'कितना', 'कितने', 'कीमत', 'दाम', 'எவ்வளவு', 'விலை']);
/** ₹ followed by a number ("₹699 plan?"), not a bare ₹. */
const RUPEE_AMOUNT = /₹\s?\d/u;
const CALL_ME = words(['call me', 'call pannunga', 'call pannu', 'phone karo', 'phone kijiye', 'call karo', 'call kijiye', 'call kariye', 'ring me', 'call at', 'call back', 'callback', 'give me a call', 'call cheyyandi', 'कॉल करो', 'फोन करो', 'கால் பண்ணுங்க']);
// "train" only as "train on" / "training data" (not "on the train"); "safe" only in "is it safe" / "data safe".
// Whole phrases only: "private complaint", "security deposit" and "send the data" are everyday legal words.
const DATA_SAFETY = words(['confidential', 'confidentiality', 'privacy', 'is it safe', 'data safe', 'data security', 'data privacy', 'data secure', 'where is my data', 'where is it stored', 'data stored', 'nda', 'dpa', 'train on', 'training data', 'client details', 'client data', 'data leak', 'hacked', 'डेटा', 'सुरक्षित', 'பாதுகாப்பு']);
const ACK_WORDS = new Set(['ok', 'okay', 'okk', 'okie', 'k', 'kk', 'thanks', 'thank you', 'thankyou', 'thx', 'tq', 'ty', 'noted', 'sure', 'fine', 'nandri', 'dhanyavad', 'shukriya', 'धन्यवाद', 'நன்றி', 'ok thanks', 'ok thank you', 'okay thanks']);
// Thumbs up, folded hands, OK hand, smiles, heart, clap, tick; skin tones and the emoji variation selector allowed.
const ACK_EMOJI = /^(?:\u{1F44D}|\u{1F64F}|\u{1F44C}|\u{1F60A}|\u{1F642}|\u{2764}|\u{1F44F}|\u{2705}|\u{1F3FB}|\u{1F3FC}|\u{1F3FD}|\u{1F3FE}|\u{1F3FF}|\u{FE0F}|\s)+$/u;

/** The placeholder inbound text for a voice note, image or unsupported message. */
export const MEDIA_PLACEHOLDER = '(media or unsupported message)';

export function classify(text: string, opts: { media?: boolean } = {}): ReplyIntent {
  const raw = (text ?? '').trim();
  if (opts.media && (!raw || raw === MEDIA_PLACEHOLDER)) return 'voice_or_media';
  if (!raw || raw === MEDIA_PLACEHOLDER) return 'voice_or_media';
  const plain = plainText(raw);
  const t = normaliseIntentText(raw);

  if (STOP_ALL_PHRASES.has(t)) return 'stop_all';
  if (STOP_MARKETING_EXACT.has(t) || STOP_MARKETING_ANYWHERE.some((p) => (` ${t} `).includes(` ${p} `))) return 'stop_marketing';
  if (START_PHRASES.has(t)) return 'start';
  if (plain === plainText(CONSENT_YES)) return 'consent_yes';
  if (plain === plainText(CONSENT_NO) || plain === 'no thank you') return 'consent_no';
  if (plain === plainText(STUDENT_WAITLIST)) return 'student_waitlist';
  if (WRONG_NUMBER_EXACT.has(t)) return 'wrong_number';
  if (ACK_WORDS.has(plain) || ACK_WORDS.has(t) || ACK_EMOJI.test(raw)) return 'emoji_ack';
  if (WHO_IS_THIS.test(t) || WHO_IS_THIS_EXACT.has(t)) return 'who_is_this';
  if (PRICE.test(t) || RUPEE_AMOUNT.test(raw)) return 'price';
  if (CALL_ME.test(t)) return 'call_me';
  if (DATA_SAFETY.test(t)) return 'data_safety';
  if (opts.media) return 'voice_or_media';
  return 'other';
}
