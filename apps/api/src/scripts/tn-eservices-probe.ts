// Read-only probe of eservices.tn.gov.in (TN Land Records), site as rebuilt in
// Dec 2026: home /login/CitizenServices.html, cards call openMenu(id) which
// asks api/menu/open and follows its redirectUrl to /login/ViewChitta.html
// (one page for every service; api/menu/current says which). Clicks each card
// as a user would and dumps the visible form (controls, options, OTP/captcha).
// Nothing is submitted. Run: npx tsx src/scripts/tn-eservices-probe.ts <outDir> [menuIds]
import { chromium } from 'playwright';
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- DOM global
declare const document: any;

const HOME = 'https://eservices.tn.gov.in/login/CitizenServices.html';

async function main(): Promise<void> {
  const out = process.argv[2] ?? '.';
  const ids = (process.argv[3] ?? '1').split(',');
  mkdirSync(out, { recursive: true });
  const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROMIUM_PATH || undefined });
  const context = await browser.newContext();
  await context.addInitScript('window.__name = window.__name || function (f) { return f; };');
  const page = await context.newPage();
  const dialogs: string[] = [];
  page.on('dialog', (d) => { dialogs.push(d.message()); void d.dismiss().catch(() => {}); });
  const api: string[] = [];
  page.on('response', (r) => { if (r.url().includes('/api/') || r.url().includes('/csrf')) api.push(`${r.request().method()} ${r.url().replace(/\?.*/, '')} ${r.status()}`); });
  const report: Record<string, unknown> = {};
  for (const id of ids) {
    api.length = 0; dialogs.length = 0;
    try {
      await page.goto(HOME, { waitUntil: 'load', timeout: 45_000 });
      const card = page.locator(`a[onclick*="openMenu(${id})"]`).first();
      const label = (await card.innerText()).replace(/\s+/g, ' ').trim();
      await Promise.all([page.waitForURL((u) => u.toString() !== HOME, { timeout: 30_000 }), card.click()]);
      const landed = page.url();
      const status = await page.evaluate(() => document.title);
      await page.waitForTimeout(4_000);
      const form = await page.evaluate(() => {
        const vis = (el: any) => !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length);
        return {
          title: document.querySelector('#form_title')?.textContent?.trim() ?? null,
          formType: document.querySelector('#formType')?.value ?? null,
          actionid: document.querySelector('#actionid')?.value ?? null,
          controls: [...document.querySelectorAll('input, select, button, textarea')].filter(vis).map((el: any) => ({
            tag: el.tagName.toLowerCase(), id: el.id || null, name: el.name || null, type: el.type || null,
            text: (el.innerText || el.value || '').toString().slice(0, 40),
            options: el.tagName === 'SELECT' ? [...el.options].slice(0, 4).map((o: any) => `${o.value}=${o.textContent.trim()}`) : undefined,
            count: el.tagName === 'SELECT' ? el.options.length : undefined,
          })),
          captchaImg: !!document.querySelector('img[id*="aptcha"]'),
        };
      });
      report[id] = { label, landed, status, form, api: [...api], dialogs: [...dialogs] };
      console.log(id, label.slice(0, 40), '->', landed, '|', status, '|', form.title, '| controls', form.controls.length);
    } catch (err) {
      report[id] = { error: String(err), url: page.url(), api: [...api], dialogs: [...dialogs] };
      console.log(id, 'ERROR', String(err).slice(0, 160), page.url());
    }
  }
  writeFileSync(join(out, 'probe.json'), JSON.stringify(report, null, 2));
  await browser.close();
}

void main();
