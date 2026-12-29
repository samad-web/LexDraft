/**
 * A stand-in for apps/api/assets/legal (legal-pack-email.md): a real one-page
 * PDF made with pdf-lib plus its legal-pdf.json, in a temp folder. Tests only;
 * the real document is generated separately and never lives in the tests.
 */
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PDFDocument, StandardFonts } from 'pdf-lib';

export async function makeLegalPdfFixture(meta: { version: string; effective?: string } | null, opts: { pdf?: boolean } = {}): Promise<{ dir: string; cleanup: () => Promise<void> }> {
  const dir = await mkdtemp(join(tmpdir(), 'legal-pdf-'));
  if (opts.pdf !== false) {
    const doc = await PDFDocument.create();
    const page = doc.addPage([595, 842]);
    page.drawText('DifAi Terms of Service and Privacy Policy (test fixture)', { x: 50, y: 780, size: 12, font: await doc.embedFont(StandardFonts.Helvetica) });
    await writeFile(join(dir, 'DifAi-Terms-and-Privacy.pdf'), await doc.save());
  }
  if (meta) {
    await writeFile(join(dir, 'legal-pdf.json'), JSON.stringify({
      version: meta.version, effective: meta.effective ?? '16 November 2026', sourceHash: 'test', generatedAt: '2026-12-29T00:00:00.000Z',
    }));
  }
  return { dir, cleanup: () => rm(dir, { recursive: true, force: true }) };
}
