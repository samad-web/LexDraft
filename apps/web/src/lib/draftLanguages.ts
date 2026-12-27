/** Languages a draft can be written in (features/regional-languages.md). Mirrors
 *  DRAFT_LANGUAGES in apps/api/src/services/draft-translate.service.ts. */
export const DRAFT_LANGUAGES = [
  { code: 'EN', name: 'English', native: 'English', speech: 'en-IN' },
  { code: 'HI', name: 'Hindi', native: 'हिन्दी', speech: 'hi-IN' },
  { code: 'TA', name: 'Tamil', native: 'தமிழ்', speech: 'ta-IN' },
  { code: 'TE', name: 'Telugu', native: 'తెలుగు', speech: 'te-IN' },
  { code: 'KN', name: 'Kannada', native: 'ಕನ್ನಡ', speech: 'kn-IN' },
  { code: 'ML', name: 'Malayalam', native: 'മലയാളം', speech: 'ml-IN' },
  { code: 'MR', name: 'Marathi', native: 'मराठी', speech: 'mr-IN' },
  { code: 'GU', name: 'Gujarati', native: 'ગુજરાતી', speech: 'gu-IN' },
  { code: 'BN', name: 'Bengali', native: 'বাংলা', speech: 'bn-IN' },
  { code: 'PA', name: 'Punjabi', native: 'ਪੰਜਾਬੀ', speech: 'pa-IN' },
  { code: 'OR', name: 'Odia', native: 'ଓଡ଼ିଆ', speech: 'or-IN' },
  { code: 'AS', name: 'Assamese', native: 'অসমীয়া', speech: 'as-IN' },
] as const;

export type DraftLang = (typeof DRAFT_LANGUAGES)[number]['code'];

/** Dictate listens in the language the draft is being written in (2026-12-27:
 *  it always listened in English, so Tamil speech gave nothing). */
export const speechLangFor = (code: DraftLang): { lang: string; langName: string } => {
  const l = DRAFT_LANGUAGES.find((x) => x.code === code) ?? DRAFT_LANGUAGES[0];
  return { lang: l.speech, langName: l.native };
};

/** "தமிழ் (Tamil)"; English as is. */
export const draftLanguageLabel = (l: (typeof DRAFT_LANGUAGES)[number]): string =>
  l.code === 'EN' ? l.name : `${l.native} (${l.name})`;
