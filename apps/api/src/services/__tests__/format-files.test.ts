// court-mode-reference: library forms are built and converted once and shared,
// so every phone can keep every format offline without repeating the work.
import { describe, expect, it, vi } from 'vitest';
import { createFormFiles, FORM_FILES_TTL_MS } from '../format-files.service';

const forms = [
  { id: 'f1', title: 'Petition to recall warrant', docLabel: 'Recall warrant petition', preset: { kind: 'NBW' } },
  { id: 'f2', title: 'Needs facts form', docLabel: 'X' },
];

function make(now = () => 0) {
  const blank = vi.fn(async (f: { id: string }) => (f.id === 'f2' ? null : 'DOCX64'));
  const toPdf = vi.fn(async () => Buffer.from('%PDF-1.7'));
  return { formFiles: createFormFiles({ forms: async () => forms, blank, toPdf, now }), blank, toPdf };
}

describe('court-mode-reference: shared format files', () => {
  it('returns Word + PDF for a library form', async () => {
    const { formFiles } = make();
    expect(await formFiles('f1')).toEqual({ fileName: 'Petition to recall warrant (blank)', docxBase64: 'DOCX64', pdfBase64: Buffer.from('%PDF-1.7').toString('base64') });
  });

  it('builds once for everyone: many phones asking (even at the same moment) = one conversion', async () => {
    const { formFiles, blank, toPdf } = make();
    await Promise.all([formFiles('f1'), formFiles('f1'), formFiles('f1')]);
    await formFiles('f1');
    expect(blank).toHaveBeenCalledTimes(1);
    expect(toPdf).toHaveBeenCalledTimes(1);
  });

  it('rebuilds after a day (an engine update reaches phones)', async () => {
    let t = 0;
    const { formFiles, toPdf } = make(() => t);
    await formFiles('f1');
    t = FORM_FILES_TTL_MS + 1;
    await formFiles('f1');
    expect(toPdf).toHaveBeenCalledTimes(2);
  });

  it('unknown form → undefined (404); form that needs facts → null (409), no conversion', async () => {
    const { formFiles, toPdf } = make();
    expect(await formFiles('nope')).toBeUndefined();
    expect(await formFiles('f2')).toBeNull();
    expect(toPdf).not.toHaveBeenCalled();
  });

  it('a failed conversion is tried again next time, not cached', async () => {
    const toPdf = vi.fn().mockRejectedValueOnce(new Error('LibreOffice busy')).mockResolvedValue(Buffer.from('%PDF'));
    const formFiles = createFormFiles({ forms: async () => forms, blank: async () => 'DOCX64', toPdf });
    await expect(formFiles('f1')).rejects.toThrow('LibreOffice busy');
    await expect(formFiles('f1')).resolves.toMatchObject({ docxBase64: 'DOCX64' });
  });
});
