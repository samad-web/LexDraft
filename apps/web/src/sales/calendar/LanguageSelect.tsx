import type { SalesTeamLeadDetail } from '@lexdraft/types';
import { useUIStore } from '@/store/ui';
import { errorText } from '../api';
import { useLeadLanguage } from './api';

/** The lead's language (two-letter codes, as the server stores them). Round-robin matches it. */
export const LANGUAGES: Array<{ code: string; label: string }> = [
  { code: 'en', label: 'English' },
  { code: 'ta', label: 'Tamil' },
  { code: 'hi', label: 'Hindi' },
  { code: 'te', label: 'Telugu' },
  { code: 'kn', label: 'Kannada' },
  { code: 'ml', label: 'Malayalam' },
  { code: 'mr', label: 'Marathi' },
  { code: 'bn', label: 'Bengali' },
  { code: 'gu', label: 'Gujarati' },
];
export const languageLabel = (code: string | null | undefined) => LANGUAGES.find((l) => l.code === code)?.label ?? code ?? 'Not set';

/** The options for a <select>: "Not set" first. */
export function LanguageOptions() {
  return (
    <>
      <option value="">Not set</option>
      {LANGUAGES.map((l) => <option key={l.code} value={l.code}>{l.label}</option>)}
    </>
  );
}

/** On the lead page: saves as soon as it changes. */
export function LeadLanguageSelect({ lead }: { lead: Pick<SalesTeamLeadDetail, 'id' | 'language'> }) {
  const save = useLeadLanguage(lead.id);
  const showToast = useUIStore((s) => s.showToast);
  const value = save.isPending ? save.variables ?? '' : lead.language ?? '';
  return (
    <div className="sl-field">
      <label htmlFor="lead-language">Language</label>
      <select id="lead-language" className="input" value={value} disabled={save.isPending}
        onChange={(e) => save.mutate(e.target.value || null, {
          onSuccess: () => showToast({ type: 'sage', text: 'Language saved' }),
          onError: (err) => showToast({ type: 'vermillion', text: errorText(err, 'Could not save the language.') }),
        })}>
        <LanguageOptions />
      </select>
    </div>
  );
}
