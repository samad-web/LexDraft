import { test, expect, type Page, type Route } from '@playwright/test';

// Draft box languages (owner 2026-12-27): the draft language follows what the
// advocate asks for in their own words (typed or spoken, English / Tamil /
// Hindi); Dictate has its own remembered speaking language; a blocked microphone
// says what to do. API and the browser recogniser are faked.
const USER = { id: '11111111-1111-4111-8111-111111111111', name: 'Riyaz', email: 'riyaz@firm.in', role: 'Managing Partner', firm: 'Riyaz & Associates', plan: 'Firm', isSuperadmin: false };
const json = (r: Route, body: unknown, status = 200) => r.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });

async function signedIn(page: Page) {
  await page.route(/\/api\//, (r) => r.abort());
  await page.route(/\/api\/me(\/|$)/, (r) => json(r, USER));
  await page.route(/\/api\/health/, (r) => json(r, { ok: true }));
  await page.route(/\/api\/drafting\/engine\/status/, (r) => json(r, { enabled: true, docLabels: ['Notice u/s 138 NI Act'], formats: ['Notice u/s 138 NI Act'] }));
  await page.route(/\/api\/me\/features$/, (r) => json(r, { features: ['drafting.ai', 'drafting.clauses', 'matter.view'], role: null, plan: 'Firm' }));
  await page.addInitScript((u) => {
    localStorage.setItem('lexdraft-auth', JSON.stringify({ state: { user: u, token: 'jwt' }, version: 0 }));
    localStorage.setItem(`difai-tour-done:${u.id}`, '2026-12-27');
    // A fake browser recogniser: records the language it was started in and
    // "hears" a scripted phrase (set on window.__say) or fails (window.__fail).
    (window as any).__langs = [];
    class FakeRec {
      lang = ''; continuous = false; interimResults = false;
      onresult: any = null; onerror: any = null; onend: any = null;
      start() {
        (window as any).__langs.push(this.lang);
        setTimeout(() => {
          const fail = (window as any).__fail;
          if (fail) { this.onerror?.({ error: fail }); this.onend?.(); return; }
          const say = (window as any).__say;
          if (say) { const r: any = [{ transcript: say }]; r.isFinal = true; this.onresult?.({ resultIndex: 0, results: [r] }); (window as any).__say = ''; }
        }, 50);
      }
      stop() { setTimeout(() => this.onend?.(), 0); }
    }
    (window as any).webkitSpeechRecognition = FakeRec; (window as any).SpeechRecognition = FakeRec;
  }, USER);
}

const box = (page: Page) => page.locator('textarea').first();

test('typed instruction switches the draft language; manual pick stays', async ({ page }) => {
  await signedIn(page);
  await page.goto('/app/draft');
  const drafted = page.getByLabel('Draft in');
  await expect(drafted).toHaveValue('EN');
  await box(page).fill('காசோலை திரும்பி வந்தது. தமிழில் டிராஃப்ட் செய்யுங்கள்');
  await expect(drafted).toHaveValue('TA');
  await expect(page.getByText(/Draft language set to தமிழ் \(Tamil\) from your words/)).toBeVisible();
  // manual change sticks while the instruction is unchanged
  await drafted.selectOption('EN');
  await box(page).fill('காசோலை திரும்பி வந்தது. தமிழில் டிராஃப்ட் செய்யுங்கள். ரூ. 50,000');
  await expect(drafted).toHaveValue('EN');
  // a new instruction switches again
  await box(page).fill('Cheque bounced. Please draft the notice in English.');
  await expect(drafted).toHaveValue('EN');
  await box(page).fill('Cheque bounced. இதை English-ல draft பண்ணுங்க. இல்லை, Hindi version give.');
  await expect(drafted).toHaveValue('HI');
  // facts alone do not switch
  await drafted.selectOption('EN');
  await box(page).fill('Rent Court, Chennai, Tamil Nadu. Draft an eviction petition.');
  await expect(drafted).toHaveValue('EN');
});

test('Dictate listens in the picked speaking language, remembered; speech can set the draft language', async ({ page }) => {
  await signedIn(page);
  await page.goto('/app/draft');
  const speak = page.getByLabel('Language you will speak');
  await expect(speak).toHaveValue('en-IN');
  await speak.selectOption('ta-IN');
  await page.evaluate(() => { (window as any).__say = 'காசோலை திரும்பி வந்தது ஆங்கிலத்தில் டிராஃப்ட் செய்யுங்கள்'; });
  await page.getByRole('button', { name: /^Dictate/ }).click();
  await expect(box(page)).toHaveValue(/ஆங்கிலத்தில் டிராஃப்ட்/);
  expect(await page.evaluate(() => (window as any).__langs[0])).toBe('ta-IN');
  await expect(page.getByLabel('Draft in')).toHaveValue('EN'); // spoke Tamil, asked for English
  await page.getByRole('button', { name: /Listening/ }).click();
  await page.reload();
  await expect(page.getByLabel('Language you will speak')).toHaveValue('ta-IN'); // remembered
});

test('a blocked microphone shows what to do', async ({ page }) => {
  await signedIn(page);
  await page.goto('/app/draft');
  await page.evaluate(() => { (window as any).__fail = 'not-allowed'; });
  await page.getByRole('button', { name: /^Dictate/ }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'microphone is blocked' })).toBeVisible();
});

test('phone width: the row wraps without overflow', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signedIn(page);
  await page.goto('/app/draft');
  await box(page).fill('தமிழில் டிராஃப்ட் செய்யுங்கள்');
  await expect(page.getByLabel('Draft in')).toHaveValue('TA');
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  await page.getByLabel('Language you will speak').scrollIntoViewIfNeeded();
});
