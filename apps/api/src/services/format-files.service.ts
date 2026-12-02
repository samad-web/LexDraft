// court-mode-reference: a library form as ready files (Word + PDF), built by the
// engine and converted by LibreOffice ONCE per form, then shared by every user
// for a day. Library forms are the same for everyone, so phones can keep every
// format for offline use without the server repeating the same conversion.

export interface LibraryForm { id: string; title: string; docLabel: string | null; preset?: Record<string, string> }
export interface FormFiles { fileName: string; docxBase64: string; pdfBase64: string }

export interface FormFilesDeps {
  forms: () => Promise<LibraryForm[]>;
  /** Engine blank render; null when the form needs real facts to render. */
  blank: (form: LibraryForm) => Promise<string | null>;
  toPdf: (docxBase64: string) => Promise<Buffer>;
  now?: () => number;
}

export const FORM_FILES_TTL_MS = 24 * 60 * 60_000;

export function createFormFiles(deps: FormFilesDeps) {
  const cache = new Map<string, { at: number; value: Promise<FormFiles | null> }>();
  const now = deps.now ?? Date.now;

  /** undefined = no such form; null = this form can't be rendered blank. */
  return async function formFiles(id: string): Promise<FormFiles | null | undefined> {
    const form = (await deps.forms()).find((f) => f.id === id);
    if (!form) return undefined;
    const hit = cache.get(id);
    if (hit && now() - hit.at < FORM_FILES_TTL_MS) return hit.value;
    // Store the promise: two phones asking at once share one build.
    const value = (async () => {
      const docxBase64 = await deps.blank(form);
      if (!docxBase64) return null;
      const pdf = await deps.toPdf(docxBase64);
      return { fileName: `${form.title} (blank)`, docxBase64, pdfBase64: pdf.toString('base64') };
    })();
    cache.set(id, { at: now(), value });
    value.catch(() => cache.delete(id)); // a failed build is tried again next time
    return value;
  };
}
