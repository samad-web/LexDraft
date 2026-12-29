// The files that hold the text of the Terms and the Privacy Policy. Their hash
// is written to apps/api/assets/legal/legal-pdf.json when the PDF is built
// (build-legal-pdf.mjs); src/views/__tests__/legal-pdf.test.ts fails when the
// text changed and the PDF was not rebuilt.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';

/** Paths relative to the repo root. */
export const LEGAL_SOURCES = [
  'apps/web/src/lib/legal.ts',
  'apps/web/src/views/LegalView.tsx',
];

/** sha256 over the sources, line endings normalised (Windows checkouts have CRLF). */
export function legalSourceHash(repoRoot) {
  const h = createHash('sha256');
  for (const rel of LEGAL_SOURCES) {
    h.update(`${rel}\n`);
    h.update(readFileSync(path.join(repoRoot, rel), 'utf8').replace(/\r\n/g, '\n'));
    h.update('\n');
  }
  return h.digest('hex');
}
