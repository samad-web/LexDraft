#!/usr/bin/env node
// Prints /legal (the Terms of Service and the Privacy Policy in one document,
// views/LegalView.tsx) to an A4 PDF with page numbers:
//   apps/web/public/legal/DifAi-Terms-and-Privacy.pdf  (https://difai.in/legal/DifAi-Terms-and-Privacy.pdf)
//   apps/api/assets/legal/DifAi-Terms-and-Privacy.pdf  (attached to emails by the API)
//   apps/api/assets/legal/legal-pdf.json               ({ version, effective, sourceHash, generatedAt })
// Run it after any change to the legal text, then commit the three files:
//   node apps/web/scripts/build-legal-pdf.mjs            (Vite dev server, quick)
//   node apps/web/scripts/build-legal-pdf.mjs --preview  (vite build + vite preview, the production bundle)
// src/views/__tests__/legal-pdf.test.ts fails until it has been run.
import { spawn, spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { legalSourceHash } from './legal-pdf-sources.mjs';

const WEB = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ROOT = path.resolve(WEB, '../..');
const PDF_NAME = 'DifAi-Terms-and-Privacy.pdf';
const OUT_WEB = path.join(WEB, 'public/legal', PDF_NAME);
const OUT_API_DIR = path.join(ROOT, 'apps/api/assets/legal');
const LIVE = 'https://difai.in';
const PORT = Number(process.env.LEGAL_PDF_PORT || 4179);
const BASE = `http://localhost:${PORT}`;
const preview = process.argv.includes('--preview');

const vite = path.join(WEB, 'node_modules/vite/bin/vite.js');
const run = (args) => spawn(process.execPath, [vite, ...args], { cwd: WEB, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, BROWSER: 'none' } });

async function waitFor(url, ms = 90_000) {
  const until = Date.now() + ms;
  while (Date.now() < until) {
    try { if ((await fetch(url)).ok) return; } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`${url} did not start within ${ms / 1000}s`);
}

if (preview) {
  console.log('vite build ...');
  const b = spawnSync(process.execPath, [vite, 'build'], { cwd: WEB, stdio: 'inherit' });
  if (b.status !== 0) process.exit(b.status ?? 1);
}
const server = run(preview ? ['preview', '--port', String(PORT), '--strictPort'] : ['--port', String(PORT), '--strictPort']);
let serverLog = '';
server.stdout.on('data', (d) => { serverLog += d; });
server.stderr.on('data', (d) => { serverLog += d; });

let browser;
try {
  await waitFor(`${BASE}/`);
  browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 900, height: 1200 } });
  await page.emulateMedia({ media: 'print', colorScheme: 'light' });
  await page.goto(`${BASE}/legal`, { waitUntil: 'networkidle' });
  const doc = page.locator('.legal-doc[data-legal-version]');
  await doc.waitFor({ timeout: 60_000 });
  const version = await doc.getAttribute('data-legal-version');
  const effective = await doc.getAttribute('data-legal-effective');
  const title = (await page.locator('h1').first().innerText()).trim();
  // Links to other pages point at the live site (they would say localhost in the file);
  // links to a part of this document stay inside the PDF.
  await page.evaluate(([live, t]) => {
    for (const a of document.querySelectorAll('a[href^="/"]')) a.setAttribute('href', live + a.getAttribute('href'));
    document.title = t; // the PDF's title
  }, [LIVE, title]);
  await page.evaluate(() => document.fonts.ready);

  const footer = `${title} · Version ${version} · Effective ${effective}`;
  const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  mkdirSync(path.dirname(OUT_WEB), { recursive: true });
  await page.pdf({
    path: OUT_WEB,
    format: 'A4',
    preferCSSPageSize: true, // @page in styles/legal-doc.css: A4, margins
    printBackground: false,
    displayHeaderFooter: true,
    headerTemplate: '<span></span>',
    footerTemplate: `<div style="width:100%;font-size:8px;color:#444;padding:0 16mm;display:flex;justify-content:space-between;font-family:Arial,Helvetica,sans-serif">
      <span>${esc(footer)}</span><span>Page <span class="pageNumber"></span> of <span class="totalPages"></span></span></div>`,
    outline: true,
    tagged: true,
  });

  mkdirSync(OUT_API_DIR, { recursive: true });
  copyFileSync(OUT_WEB, path.join(OUT_API_DIR, PDF_NAME));
  const meta = { version, effective, sourceHash: legalSourceHash(ROOT), generatedAt: new Date().toISOString() };
  writeFileSync(path.join(OUT_API_DIR, 'legal-pdf.json'), `${JSON.stringify(meta, null, 2)}\n`);
  console.log(`${path.relative(ROOT, OUT_WEB)} (${Math.round(statSync(OUT_WEB).size / 1024)} KB), copied to apps/api/assets/legal/`);
  console.log(JSON.stringify(meta));
} catch (err) {
  console.error(serverLog.slice(-3000));
  throw err;
} finally {
  await browser?.close();
  server.kill();
}
