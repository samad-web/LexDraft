// court-mode-app-install: the list of files that makes one app version.
import { describe, expect, it } from 'vitest';
import { appVersionManifest } from './app-version.mjs';

describe('court-mode-app-install: app-version.json', () => {
  it('lists files sorted, without source maps or text files', () => {
    const m = appVersionManifest(['index.html', 'assets/b.js', 'assets/b.js.map', 'assets/a.css', 'robots.txt', 'favicon.svg'], '2026-12-02T00:00:00Z');
    expect(m.files).toEqual(['assets/a.css', 'assets/b.js', 'favicon.svg', 'index.html']);
    expect(m.builtAt).toBe('2026-12-02T00:00:00Z');
  });

  it('leaves the landing page clips and pictures out of the offline copy', () => {
    const m = appVersionManifest(['index.html', 'media/hero-clock-phone-dark-DV_E-u1.mp4', 'assets/hero-clock-phone-dark-start-B1.webp', 'assets/LandingView-x1.js']);
    expect(m.files).toEqual(['assets/LandingView-x1.js', 'index.html']);
  });

  it('leaves the Terms + Privacy PDF out of the offline copy (the apps open it from the live site)', () => {
    const m = appVersionManifest(['index.html', 'legal/DifAi-Terms-and-Privacy.pdf']);
    expect(m.files).toEqual(['index.html']);
  });

  it('same files give the same version; a changed file name gives a new one', () => {
    const a = appVersionManifest(['index.html', 'assets/x-111.js']);
    const b = appVersionManifest(['assets/x-111.js', 'index.html']);
    const c = appVersionManifest(['index.html', 'assets/x-222.js']);
    expect(a.version).toBe(b.version);
    expect(a.version).not.toBe(c.version);
    expect(a.version).toMatch(/^[a-f0-9]{12}$/);
  });
});
