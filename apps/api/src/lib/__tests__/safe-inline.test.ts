import { describe, expect, it } from 'vitest';
import { downloadName, keyMayShowInline, mayShowInline } from '../safe-inline';

describe('phase3: uploaded files that may open in the browser', () => {
  it('PDFs, photos, audio, video and plain text open; script-capable types download', () => {
    for (const ok of ['application/pdf', 'image/jpeg', 'image/png; charset=binary', 'audio/mpeg', 'video/mp4', 'text/plain']) {
      expect(mayShowInline(ok), ok).toBe(true);
    }
    for (const no of ['text/html', 'image/svg+xml', 'application/xhtml+xml', 'text/xml', 'application/javascript', '', undefined]) {
      expect(mayShowInline(no), String(no)).toBe(false);
    }
  });

  it('by storage key for S3 links', () => {
    expect(keyMayShowInline('documents/f/1/plaint.PDF')).toBe(true);
    expect(keyMayShowInline('documents/f/1/x.html')).toBe(false);
    expect(keyMayShowInline('documents/f/1/logo.svg')).toBe(false);
    expect(downloadName('documents/f/1/1735380000000-my "file".html')).toBe('my _file_.html');
  });
});
