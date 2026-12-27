// =============================================================================
// requestedDraftLanguage: the draft language the advocate ASKED FOR in their own
// words, typed or dictated, in English, Tamil (including Tamil-English mix) or
// Hindi: "draft this in English", "ஆங்கிலத்தில் டிராஃப்ட் செய்", "English-ல
// draft பண்ணு", "हिंदी में ड्राफ्ट करो". The Draft box switches its Language menu
// to it (owner 2026-12-27: someone speaking Tamil may want the draft in English
// or in Tamil, and should only have to say so).
//
// Only an instruction counts: a drafting word must be in the same sentence, so
// facts such as "the notice was sent in Tamil" or "Tamil Nadu" do not switch it.
// The last instruction wins, so "in Tamil... no, in English" gives English.
// =============================================================================

import type { DraftLang } from './draftLanguages';

type Names = { en: string[]; ta: string[]; hi: string[] };

const NAMES: Record<DraftLang, Names> = {
  EN: { en: ['english'], ta: ['ஆங்கிலத்தில்', 'ஆங்கில\\s?மொழியில்', 'இங்கிலீஷ்ல', 'இங்கிலீஷில்'], hi: ['अंग्रेज़ी', 'अंग्रेजी', 'इंग्लिश'] },
  TA: { en: ['tamil'], ta: ['தமிழில்', 'தமிழ்\\s?மொழியில்'], hi: ['तमिल'] },
  HI: { en: ['hindi'], ta: ['இந்தியில்', 'ஹிந்தியில்', 'ஹிந்தி\\s?மொழியில்', 'இந்தி\\s?மொழியில்'], hi: ['हिंदी', 'हिन्दी'] },
  TE: { en: ['telugu'], ta: ['தெலுங்கில்', 'தெலுங்கு\\s?மொழியில்'], hi: ['तेलुगु'] },
  KN: { en: ['kannada'], ta: ['கன்னடத்தில்', 'கன்னட\\s?மொழியில்'], hi: ['कन्नड़', 'कन्नड'] },
  ML: { en: ['malayalam'], ta: ['மலையாளத்தில்', 'மலையாள\\s?மொழியில்'], hi: ['मलयालम'] },
  MR: { en: ['marathi'], ta: ['மராத்தியில்', 'மராத்தி\\s?மொழியில்'], hi: ['मराठी'] },
  GU: { en: ['gujarati'], ta: ['குஜராத்தியில்', 'குஜராத்தி\\s?மொழியில்'], hi: ['गुजराती'] },
  BN: { en: ['bengali', 'bangla'], ta: ['வங்காளத்தில்', 'வங்காள\\s?மொழியில்', 'பெங்காலியில்'], hi: ['बंगाली', 'बांग्ला'] },
  PA: { en: ['punjabi'], ta: ['பஞ்சாபியில்', 'பஞ்சாபி\\s?மொழியில்'], hi: ['पंजाबी'] },
  OR: { en: ['odia', 'oriya'], ta: ['ஒடியாவில்', 'ஒடியா\\s?மொழியில்'], hi: ['ओड़िया', 'ओडिया', 'उड़िया'] },
  AS: { en: ['assamese'], ta: ['அஸ்ஸாமியில்', 'அஸ்ஸாமி\\s?மொழியில்'], hi: ['असमिया'] },
};

// Drafting words. English: whole words; Tamil and Hindi: stems (no \b in Indic scripts).
const EN_VERB = /\b(draft|drafted|drafting|write|prepare|prepared|make|give|create|type|translate|translated|generate|want|need|do|send)\b/i;
const TA_VERB = /(வரைவு|வரைந்து|வரைய|தயார்|தயாரி|எழுது|எழுதி|டிராஃப்ட்|டிராப்ட்|ட்ராஃப்ட்|ட்ராப்ட்|draft|மொழிபெயர்|கொடு|வேண்டும்|பண்ணு|பண்ணி|செய்|செஞ்சு)/i;
const HI_VERB = /(ड्राफ्ट|ड्राफ़्ट|तैयार|लिख|बना|अनुवाद|चाहिए|दो|दें|करो|करें|कीजिए|draft)/i;

// English puts the verb BEFORE ("draft the notice ... in Tamil"): look back to the
// start of the sentence. A sentence ends at ! ? । a line break, or a full stop
// after a word of 4+ small letters followed by a capital ("returned. Please"), so
// "Rs. 2,00,000" and "S.F. No. 77/4" do not end it.
const BACK = 160;
const SENTENCE_END = /[!?।\n]|[a-z]{4,}\.\s+(?=[A-Z])/g;
function sentenceBefore(text: string, at: number): string {
  const from = Math.max(0, at - BACK);
  const before = text.slice(from, at);
  let cut = 0;
  for (const m of before.matchAll(SENTENCE_END)) cut = (m.index ?? 0) + m[0].length;
  return before.slice(cut);
}
// Tamil and Hindi put the verb AFTER ("தமிழில் டிராஃப்ட் செய்", "हिंदी में ड्राफ्ट करो"):
// look a few words ahead, not past the end of the sentence.
const AHEAD = 45;
function clauseAfter(text: string, end: number): string {
  return text.slice(end, end + AHEAD).split(/[.!?।\n]/)[0] ?? '';
}

/** The draft language last asked for in `text`, or null when none was asked for. */
export function requestedDraftLanguage(text: string): DraftLang | null {
  let best: [number, DraftLang] | null = null;
  const take = (at: number, lang: DraftLang) => { if (!best || at >= best[0]) best = [at, lang]; };
  for (const [code, n] of Object.entries(NAMES) as Array<[DraftLang, Names]>) {
    const latin = n.en.join('|');
    // English: "in Tamil" / "in the Tamil language" (never "in Tamil Nadu"), "a Tamil draft / version"
    for (const re of [
      new RegExp(`\\bin\\s+(?:the\\s+)?(?:${latin})\\b(?!\\s*nadu)`, 'gi'),
      new RegExp(`\\b(?:${latin})\\s+(?:draft|version|translation|copy)\\b`, 'gi'),
    ]) {
      for (const m of text.matchAll(re)) {
        if (EN_VERB.test(sentenceBefore(text, m.index ?? 0))) take(m.index ?? 0, code);
      }
    }
    // Tamil, and Tamil-English mix ("English-ல draft பண்ணு")
    for (const re of [
      new RegExp(n.ta.join('|'), 'g'),
      new RegExp(`\\b(?:${latin})\\s*-?\\s*(?:ல|லே|ில்|இல்)`, 'gi'),
    ]) {
      for (const m of text.matchAll(re)) {
        if (TA_VERB.test(clauseAfter(text, (m.index ?? 0) + m[0].length))) take(m.index ?? 0, code);
      }
    }
    // Hindi
    for (const m of text.matchAll(new RegExp(`(?:${n.hi.join('|')})\\s*में`, 'g'))) {
      if (HI_VERB.test(clauseAfter(text, (m.index ?? 0) + m[0].length))) take(m.index ?? 0, code);
    }
  }
  return best ? (best as [number, DraftLang])[1] : null;
}
