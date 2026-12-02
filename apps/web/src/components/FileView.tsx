import { lazy, Suspense } from 'react';
import { canEmbedPdf } from '@/lib/pdf-embed';
import { ZoomPane } from './ZoomPane';

const PdfPages = lazy(() => import('./PdfPages').then((m) => ({ default: m.PdfPages })));

/** Shows a PDF or an image: the browser's PDF viewer where there is one, pages
 *  drawn with pdf.js elsewhere (Android app, phones). Used by the document
 *  viewer online and by Court Mode for files saved on the phone. */
export function FileView({ url, kind, name }: { url: string; kind: 'pdf' | 'image'; name: string }) {
  if (kind === 'image') {
    return (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16, background: 'var(--bg-base)' }}>
        <img src={url} alt={name} style={{ maxWidth: '100%', maxHeight: '65vh', borderRadius: 'var(--radius-sm)' }} />
      </div>
    );
  }
  if (!canEmbedPdf()) {
    return (
      <Suspense fallback={<p className="body-md muted" style={{ textAlign: 'center', padding: 32 }}>Loading document…</p>}>
        <ZoomPane label={name} className="zoom-pane--modal">
          <PdfPages
            url={url}
            aria-label={name}
            fallback={<p className="body-md muted" style={{ textAlign: 'center', padding: 32 }}>Preview unavailable. Use Download.</p>}
          />
        </ZoomPane>
      </Suspense>
    );
  }
  return (
    // Fixed viewport-relative height: 70vh + minHeight could exceed the parent
    // at small viewports and force a second scrollbar.
    <iframe src={url} title={name} style={{ width: '100%', height: '70vh', border: 0, background: '#fff', display: 'block' }} />
  );
}
