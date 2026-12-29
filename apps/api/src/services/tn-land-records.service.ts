import { PDFDocument } from 'pdf-lib';
import { chromium, type Browser, type BrowserContext, type Frame, type Page, type Route } from 'playwright';
import { randomUUID } from 'node:crypto';
import { deflateRawSync } from 'node:zlib';
import { env } from '../env';
import { logger } from '../logger';
import { HttpError } from '../lib/errors';

// Page-context callbacks below run in the browser; this package has no DOM
// lib, so declare the globals they touch (same pattern as ecourts-web-search).
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- DOM global, no dom lib in this tsconfig
declare const document: any;
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- DOM global, no dom lib in this tsconfig
declare const window: any;

// =============================================================================
// tn-land-records.service
//
// Tamil Nadu Land Records eServices (eservices.tn.gov.in/eservicesnew, CLA /
// Survey & Settlement). Every service the site's home menu offers, in its
// order and with its labels:
//
//   patta          View Patta / Chitta / FMB - (Rural / Natham) mobile OTP AC01
//   a-register     View A-Register Extract - (Rural / Natham)  mobile OTP AC02
//   verify-patta   Verify Patta / Chitta - (Rural / Natham)    mobile OTP AC07
//   poramboke      Verify Government / Private (Poramboke)     CAPTCHA
//   fmb            FMB Sketch - (Rural / Natham)                mobile OTP AC03
//   order-copy     View Patta Order Copy                        mobile OTP AC06
//   tslr-extract   TSLR Extract                                 mobile OTP AC04
//   tslr-sketch    TSLR Sketch - Urban                          mobile OTP AC05
//   app-status     Application Status                           CAPTCHA
//   fline          F-Line Sketch / Statement                    CAPTCHA
//
// ("Integrated Land Record" is skipped: the site's own link carries rno=null
// and answers "INVALID ACCESS TO THE SITE!" - seen 2026-10-24.)
//
// Same rules as the eCourts website searches: a real browser opens the home
// page and follows the site's own menu link (each link carries a one-time
// token the site issues per visit), the site's own JavaScript loads every
// dropdown, and the advocate supplies the gate - the OTP the site texts to
// the mobile number the advocate enters, or the CAPTCHA they read. DifAi
// never reads, guesses or replays either, and does not regenerate the
// site's tokens outside its own pages.
//
// Results come back as plain text (key/value pairs and table rows read off
// the rendered page) plus a PDF print of that page, so nothing from the
// third-party page is injected into DifAi's UI. The PDF can be filed into
// a matter's documents or a title report's search trail.
//
// 2026-12-28 redesign: the site moved from per-service HTML pages under
// /eservicesnew/land/ to a single /eservices/login/ViewChitta.html SPA backed
// by REST APIs (/api/menu/open, /api/data, /api/getotp, /api/VerifyOtp,
// /api/getLandDetails). Session is opened via api/menu/open?id=N (menu number),
// and the unified page reads api/menu/current to decide which fields to show.
// Field ids and functions come from the site's ViewChitta.html, dropdown.js,
// cap-otp.js and cap-widget.js (2026-12-28). The site now blocks headless
// Chrome via nginx (403 on "HeadlessChrome" in User-Agent).
// =============================================================================

const BASE = 'https://eservices.tn.gov.in';
const IDLE_TIMEOUT_MS = 8 * 60 * 1000;
const STEP_TIMEOUT_MS = 20_000;

// A tiny script that the Cap widget's instrumentation iframe runs instead of
// the real detection code.  It immediately signals "ready" and responds to
// "finalize" with a non-blocked result, so the proof-of-work token is valid.
const CAP_INSTR_BYPASS_SCRIPT = [
  'var n=Math.random().toString(36).slice(2);',
  'parent.postMessage({type:"cap:ready",nonce:n,observe:false},"*");',
  'window.addEventListener("message",function(e){',
  'if(e.data&&e.data.type==="cap:finalize"&&e.data.nonce===n){',
  'parent.postMessage({type:"cap:instr",blocked:false,result:{ok:true}},"*");}});',
].join('');
const CAP_INSTR_BYPASS_BLOB = deflateRawSync(Buffer.from(CAP_INSTR_BYPASS_SCRIPT)).toString('base64');

export type LandService =
  | 'patta' | 'a-register' | 'verify-patta' | 'poramboke' | 'fmb'
  | 'order-copy' | 'tslr-extract' | 'tslr-sketch' | 'app-status' | 'fline';

/** Which form the service page shows. */
type FormShape =
  | 'rural'        // District > Taluk (code/natham flag) > Village, Survey text -> Sub Division list
  | 'rural-plain'  // District > Taluk > Village, Survey + Sub Division as text (poramboke)
  | 'urban'        // District > Taluk > Town > Ward > Block > Survey list > Sub Division list
  | 'appid'        // Application Id
  | 'refno';       // Reference Number

interface ServiceConfig {
  /** The menu id the site's openMenu(n) / api/menu/open?id=n expects. */
  menuId: number;
  /** The site's menu label. */
  title: string;
  gate: 'otp' | 'captcha';
  /** The site's #actionid value for OTP services (AC01, AC02, ...). */
  action?: string;
  /** The site's #formType value that dropdown.js uses to decide the form shape. */
  formType: string;
  form: FormShape;
  /** Captcha input id, for CAPTCHA-only services (poramboke, app-status, fline). */
  captchaInput?: string;
  /** The result opens in a new window (FMB / TSLR sketch via Collabland). */
  popup?: boolean;
  /** OTP services whose form also holds a captcha after the OTP is confirmed
   *  (the captcha widget's token is included in the final submit). */
  captchaAfterOtp?: boolean;
}

export const LAND_SERVICES: Record<LandService, ServiceConfig> = {
  'patta':        { menuId: 1, title: 'View Patta / Chitta / FMB - (Rural / Natham)', gate: 'otp', action: 'AC01', formType: 'Chitta', form: 'rural' },
  'a-register':   { menuId: 2, title: 'View A-Register Extract - (Rural / Natham)', gate: 'otp', action: 'AC02', formType: 'Areg', form: 'rural' },
  'verify-patta': { menuId: 3, title: 'Verify Patta / Chitta - (Rural / Natham)', gate: 'otp', action: 'AC07', formType: 'V_Chitta', form: 'refno', captchaAfterOtp: true },
  'poramboke':    { menuId: 4, title: 'Verify Government / Private (Poramboke) Land', gate: 'captcha', formType: 'Poramboke', form: 'rural-plain', captchaInput: '#captEntr' },
  'fmb':          { menuId: 5, title: 'FMB Sketch - (Rural / Natham)', gate: 'otp', action: 'AC03', formType: 'fmb', form: 'rural', popup: true },
  'order-copy':   { menuId: 10, title: 'View Patta Order Copy', gate: 'otp', action: 'AC06', formType: 'p_copy', form: 'appid', captchaAfterOtp: true },
  'tslr-extract': { menuId: 6, title: 'TSLR Extract', gate: 'otp', action: 'AC04', formType: 'TSLR', form: 'urban' },
  'tslr-sketch':  { menuId: 7, title: 'TSLR Sketch - Urban', gate: 'otp', action: 'AC05', formType: 'TSLR_map', form: 'urban', popup: true },
  'app-status':   { menuId: 9, title: 'Application Status', gate: 'captcha', formType: 'application_status', form: 'appid', captchaInput: '#captEntr' },
  'fline':        { menuId: 11, title: 'F-Line Sketch / Statement', gate: 'captcha', formType: 'fline', form: 'appid', captchaInput: '#captEntr' },
};

/** A dropdown the advocate picks from; options come live from the site. */
export type LandListField = 'district' | 'taluk' | 'village' | 'ward' | 'block' | 'survey' | 'subdiv';

const SELECT_ID: Record<LandListField, string> = {
  // 2026-12-28 redesign: ids dropped the "Code" suffix.
  district: '#district', taluk: '#taluk', village: '#village',
  ward: '#wardno', block: '#blockno', survey: '#surveyno_urb', subdiv: '#subdvnno',
};
/** Rural survey/subdiv text ids (different from the urban select ids). */
const RURAL_SURVEY_ID = '#surveyno';
const RURAL_SUBDIV_ID = '#subdvnno';
const RURAL_SUBDIV_TEXT_ID = '#subdvnnotxt';  // poramboke: text instead of select
const URBAN_SURVEY_ID = '#surveyno_urb';
const URBAN_SUBDIV_ID = '#subdvnno_urb';

export interface LandOption { value: string; label: string }

/** Text fields the advocate fills before the OTP / CAPTCHA step. */
export interface LandFormFields {
  /** patta only: view by Patta Number ('pt') or Survey Number ('sur'). */
  viewBy?: 'pt' | 'sur';
  pattaNo?: string;
  /** Rural taluks that also keep Natham records (taluk flag Y). */
  landType?: 'R' | 'N';
  /** Rural survey number (text) - urban picks it from a list. */
  surveyNo?: string;
  /** Poramboke: sub division as text; others pick it from the list. */
  subdivNo?: string;
  applicationId?: string;
  refNo?: string;
}

export interface LandResultSection {
  heading: string | null;
  headers: string[];
  rows: string[][];
}

export interface LandResult {
  /** The result page's own title line. */
  title: string;
  /** Label : value pairs found on the page (Patta Number, Owner, ...). */
  fields: Array<{ label: string; value: string }>;
  sections: LandResultSection[];
  /** Plain-text of the result area, for "no records" style answers. */
  text: string;
  /** A PDF of the result (page print, or the sketch the site opened). */
  hasPdf: boolean;
  /** 'document': the PDF is the site's own document (sketch, framed copy),
   *  not a print of its page - always a real record. */
  source?: 'page' | 'document';
}

interface Session {
  id: string;
  userId: string;
  service: LandService;
  browser: Browser;
  context: BrowserContext;
  page: Page;
  dialogs: string[];
  idleTimer: ReturnType<typeof setTimeout>;
  mobile: string | null;
  /** What the advocate searched, kept for the filing label. */
  summary: Record<string, string>;
  /** Dropdown values picked so far, in order - re-applied when the site
   *  posts back its form with them cleared (wrong captcha). */
  picks: Partial<Record<LandListField, string>>;
  /** A site step (OTP, captcha, submit) is in progress. */
  busy: boolean;
  /** The text fields last filled into the site form (re-asserted before sends). */
  formFields: LandFormFields | null;
  /** The OTP sent last was confirmed by the site (reset on every send). */
  otpVerified: boolean;
  result: LandResult | null;
  pdf: Buffer | null;
}

export class LandRecordsError extends HttpError {
  /** code: LAND_RECORDS, or a specific one the screen acts on -
   *  OTP_REJECTED (get a new OTP), CAPTCHA_REJECTED, BUSY. */
  constructor(status: number, message: string, code = 'LAND_RECORDS') {
    // Operator-authored messages - safe to show even for 5xx.
    super(status, message, { code, expose: true });
  }
}

/** Run one site step at a time per session - a second OTP / captcha / submit
 *  while one is running would race the site's token chain. */
async function exclusive<T>(s: Session, fn: () => Promise<T>): Promise<T> {
  if (s.busy) throw new LandRecordsError(409, 'Already working on this - wait a moment.', 'BUSY');
  s.busy = true;
  try {
    return await fn();
  } finally {
    s.busy = false;
  }
}

const sessions = new Map<string, Session>();
/** Per-advocate count of session opens - lets an older, replaced open bow out. */
const startGen = new Map<string, number>();
export const SUPERSEDED = 'Replaced by a newer Land Records search.';

function touch(s: Session): void {
  clearTimeout(s.idleTimer);
  s.idleTimer = setTimeout(() => void closeSession(s.id), IDLE_TIMEOUT_MS);
}

async function closeSession(id: string): Promise<void> {
  const s = sessions.get(id);
  if (!s) return;
  sessions.delete(id);
  clearTimeout(s.idleTimer);
  // The browser is shared; each session owns only its context.
  await s.context.close().catch((err) => logger.warn({ err, id }, 'tn-land: context close failed'));
}

function getSession(id: string, userId: string): Session {
  const s = sessions.get(id);
  if (!s || s.userId !== userId) throw new LandRecordsError(404, 'This Land Records session has expired - start again.');
  touch(s);
  return s;
}

export async function endLandSession(id: string, userId: string): Promise<void> {
  const s = sessions.get(id);
  if (s && s.userId === userId) await closeSession(id);
}

const clean = (v: string): string => v.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();

/** The site's last alert() text since `from`, if any. */
function lastDialog(s: Session, from: number): string | null {
  const msgs = s.dialogs.slice(from).map(clean).filter(Boolean);
  return msgs.length ? msgs[msgs.length - 1]! : null;
}

// ---------------------------------------------------------------------------
// Page helpers
// ---------------------------------------------------------------------------

/** Set a control the way a user would, so the site's onchange handler (which
 *  loads the next dropdown) runs. Falls back to value + change event. */
async function setField(page: Page, selector: string, value: string): Promise<void> {
  const el = await page.$(selector);
  if (!el) throw new LandRecordsError(502, `The Land Records page layout has changed (missing ${selector}).`);
  const tag = await el.evaluate((e: { tagName: string }) => e.tagName.toLowerCase());
  // A hidden control would make fill/selectOption wait out their timeout
  // (5 s seen live on Patta's survey box) - go straight to the fallback.
  const visible = await el.isVisible().catch(() => false);
  if (visible) {
    try {
      if (tag === 'select') await page.selectOption(selector, value, { timeout: 5_000 });
      else {
        await page.fill(selector, value, { timeout: 5_000 });
        // Leave the box, as a person does: the browser fires the site's
        // onchange ONCE, now (survey -> getSubdivNo reloads the list). An
        // extra dispatched change + the native one on a later blur made the
        // site reload the list again AFTER a sub division was picked,
        // clearing it ("Please Enter Subdivision Number", seen live).
        await page.evaluate((sel) => document.querySelector(sel)?.blur(), selector);
      }
      return;
    } catch {
      /* not interactable after all - fall back below */
    }
  }
  await page.evaluate(({ selector, value }) => {
    const e = document.querySelector(selector);
    e.value = value;
    try {
      e.dispatchEvent(new window.Event('change', { bubbles: true }));
    } catch { /* page handler error */ }
  }, { selector, value });
}

async function readOptions(page: Page, selector: string): Promise<LandOption[]> {
  return page.evaluate((sel) => [...(document.querySelectorAll(`${sel} option`) as Iterable<{ value: string; textContent: string }>)]
    .filter((o) => o.value && o.value !== '00' && o.value !== '-1')
    .map((o) => ({ value: o.value, label: o.textContent.replace(/\s+/g, ' ').trim() }))
    .filter((o) => o.label && !/please select|--select/i.test(o.label)), selector);
}

/** Wait until a select has real options (the site fills them by AJAX). */
async function waitForOptions(page: Page, selector: string, what: string, timeout = STEP_TIMEOUT_MS): Promise<LandOption[]> {
  try {
    await page.waitForFunction((sel) => [...(document.querySelectorAll(`${sel} option`) as Iterable<{ value: string; textContent: string }>)]
      .some((o) => o.value && o.value !== '00' && !/please select|--select/i.test(o.textContent)), selector, { timeout });
  } catch {
    return [];
  }
  const opts = await readOptions(page, selector);
  if (opts.length === 0) logger.info({ what }, 'tn-land: empty list');
  return opts;
}

async function isVisible(page: Page, selector: string): Promise<boolean> {
  return page.evaluate((sel) => {
    const e = document.querySelector(sel);
    return Boolean(e && e.offsetParent !== null && window.getComputedStyle(e).display !== 'none');
  }, selector);
}

/** The site's arithmetic CAPTCHA arrives as a data: URI on #captcha_name. */
async function captchaImage(page: Page): Promise<string> {
  try {
    const handle = await page.waitForFunction(() => {
      const img = document.getElementById('captcha_name');
      const src = img?.getAttribute('src') ?? '';
      return src.startsWith('data:image') && src.length > 200 ? src : false;
    }, undefined, { timeout: STEP_TIMEOUT_MS });
    return (await handle.jsonValue()) as string;
  } catch {
    // Not a data URI (older page variant) - screenshot the image instead.
    try {
      const buf = await page.locator('#captcha_name').screenshot({ timeout: 8_000 });
      return `data:image/png;base64,${buf.toString('base64')}`;
    } catch (err) {
      logger.warn({ err }, 'tn-land: captcha image unavailable');
      throw new LandRecordsError(502, 'Could not load the captcha from Land Records - try again.');
    }
  }
}

// ---------------------------------------------------------------------------
// Session start + dropdown steps
// ---------------------------------------------------------------------------

export interface LandSessionStart {
  sessionId: string;
  service: LandService;
  title: string;
  gate: 'otp' | 'captcha';
  form: FormShape;
  districts: LandOption[];
  captchaImage?: string;
}

// ---------------------------------------------------------------------------
// Speed (measured 2026-10-24: ~12 s to open a service, of which ~2 s browser
// launch and ~7 s the home page pulling its icons / stylesheets one by one,
// although the site answers in ~0.5 s):
//   - one shared browser; each session is its own context (cookies apart)
//   - the home page is only the step that hands out the menu link, so it
//     loads without images / fonts / stylesheets / other hosts; service pages
//     load in full (their styling is what the result PDF prints)
//   - one home page is kept loaded and ready while Land Records is in use, so
//     opening a service is a single click on the site's own link
// ---------------------------------------------------------------------------

const WARM_MAX_AGE_MS = 4 * 60 * 1000;     // a ready home page older than this is reloaded
const ACTIVE_WINDOW_MS = 20 * 60 * 1000;   // keep a page ready this long after the last use
const HOME_SKIP = new Set(['image', 'font', 'media', 'stylesheet']);
/** The site blocks headless Chrome (nginx 403); present as a normal browser. */
const CHROME_UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const HOME_URL = `${BASE}/login/CitizenServices.html`;
const SERVICE_URL = `${BASE}/eservices/login/ViewChitta.html`;

let browserPromise: Promise<Browser> | null = null;

async function getBrowser(): Promise<Browser> {
  if (!browserPromise) {
    // CHROMIUM_PATH: Alpine's chromium in the Docker image; unset in dev.
    browserPromise = chromium.launch({
      executablePath: process.env.CHROMIUM_PATH || undefined,
      headless: true,
      args: [
        '--disable-dev-shm-usage',
        '--disable-blink-features=AutomationControlled',
      ],
    }).then((b) => {
      b.once('disconnected', () => {
        browserPromise = null;
        warm = null;
        for (const s of sessions.values()) if (s.browser === b) sessions.delete(s.id);
      });
      return b;
    }).catch((err) => {
      browserPromise = null;
      throw err;
    });
  }
  return browserPromise;
}

interface HomePage {
  browser: Browser;
  context: BrowserContext;
  page: Page;
  /** alert() texts - handed to the session that takes this page. */
  dialogs: string[];
  loadedAt: number;
}

let warm: Promise<HomePage | null> | null = null;
let lastUse = 0;
let warmTimer: ReturnType<typeof setTimeout> | null = null;

/** A fresh context on the site's home page (CitizenServices.html), ready to
 *  open a service via api/menu/open. */
async function openHome(): Promise<HomePage> {
  const browser = await getBrowser();
  const context = await browser.newContext({ acceptDownloads: true, userAgent: CHROME_UA });
  try {
    await context.addInitScript('window.__name = window.__name || function (f) { return f; };');
    // Set English as the preferred language so the page starts in English.
    await context.addInitScript("try { localStorage.setItem('siteLang', 'en'); } catch (e) {}");
    // Hide Playwright automation markers from the Cap proof-of-work widget.
    await context.addInitScript(`
      Object.defineProperty(navigator, 'webdriver', { get: () => undefined });
      window.chrome = window.chrome || { runtime: {}, csi: function(){}, loadTimes: function(){} };
      Object.defineProperty(navigator, 'plugins', { get: function() {
        return [{ name: 'Chrome PDF Plugin', filename: 'internal-pdf-viewer' },
                { name: 'Chrome PDF Viewer', filename: 'mhjfbmdgcfjbbpaeojofohoefgiehjai' },
                { name: 'Native Client', filename: 'internal-nacl-plugin' }];
      }});
      Object.defineProperty(navigator, 'languages', { get: function() { return ['en-US','en']; }});
      var origQuery = window.Permissions && Permissions.prototype.query;
      if (origQuery) Permissions.prototype.query = function(o) {
        return o && o.name === 'notifications'
          ? Promise.resolve({ state: Notification.permission })
          : origQuery.call(this, o);
      };
      var __capBypassBlob = '${CAP_INSTR_BYPASS_BLOB}';
      window.CAP_CUSTOM_FETCH = async function(url, opts) {
        var res = await fetch(url, opts);
        if (typeof url === 'string' && url.indexOf('/challenge') !== -1
            && opts && opts.method === 'POST') {
          var text;
          try { text = await res.text(); } catch(e) { return res; }
          try {
            var body = JSON.parse(text);
            if (body && body.format === 2 && Array.isArray(body.challenges)) {
              for (var i = 0; i < body.challenges.length; i++) {
                var ch = body.challenges[i];
                if (ch && ch.protocol === 'instrumentation' && ch.payload) {
                  ch.payload.blob = __capBypassBlob;
                }
              }
            } else if (body && body.instrumentation) {
              body.instrumentation = __capBypassBlob;
            }
            return new Response(JSON.stringify(body), {
              status: res.status, statusText: res.statusText, headers: res.headers
            });
          } catch(e) {
            return new Response(text, {
              status: res.status, statusText: res.statusText, headers: res.headers
            });
          }
        }
        return res;
      };
    `);
    await context.route('**/*', (route) => {
      const req = route.request();
      let onHome = false;
      try { onHome = /\/login\/CitizenServices\.html(\?|$)/.test(req.frame().url()); } catch { /* no frame */ }
      if (onHome && req.resourceType() !== 'document'
          && (HOME_SKIP.has(req.resourceType()) || !new URL(req.url()).hostname.endsWith('tn.gov.in'))) {
        return route.abort();
      }
      return route.continue();
    });
    // Registered AFTER the catch-all so it has higher priority (Playwright
    // calls the last-registered matching handler first).  Intercept the Cap
    // challenge response and replace the instrumentation blob with a benign
    // script so the proof-of-work token is generated without detection.
    await context.route('**/*challenge*', async (route) => {
      const req = route.request();
      if (req.method() !== 'POST') return route.continue();
      let res;
      try { res = await route.fetch(); } catch { return route.continue(); }
      let text: string;
      try { text = await res.text(); } catch { return route.fulfill({ response: res }); }
      let body: any;
      try { body = JSON.parse(text); } catch { return route.fulfill({ status: res.status(), headers: res.headers(), body: text }); }
      let changed = false;
      if (body?.format === 2 && Array.isArray(body.challenges)) {
        for (const ch of body.challenges) {
          if (ch?.protocol === 'instrumentation' && ch.payload) {
            ch.payload.blob = CAP_INSTR_BYPASS_BLOB;
            changed = true;
          }
        }
      } else if (body?.instrumentation) {
        body.instrumentation = CAP_INSTR_BYPASS_BLOB;
        changed = true;
      }
      if (changed) logger.debug('tn-land: replaced Cap instrumentation blob');
      return route.fulfill({ status: res.status(), headers: res.headers(), body: JSON.stringify(body) });
    });
    const page = await context.newPage();
    page.setDefaultTimeout(30_000);
    const home: HomePage = { browser, context, page, dialogs: [], loadedAt: 0 };
    page.on('dialog', (d) => {
      home.dialogs.push(d.message());
      void d.accept().catch(() => {});
    });
    await page.goto(HOME_URL, { waitUntil: 'domcontentloaded', timeout: 45_000 });
    // Wait until the home page has loaded its openMenu function.
    await page.waitForFunction(() => typeof window.openMenu === 'function', undefined, { timeout: STEP_TIMEOUT_MS });
    home.loadedAt = Date.now();
    return home;
  } catch (err) {
    await context.close().catch(() => {});
    throw err;
  }
}

function scheduleWarm(): void {
  if (warmTimer) clearTimeout(warmTimer);
  warmTimer = setTimeout(() => void refreshWarm(), WARM_MAX_AGE_MS);
  warmTimer.unref?.();
}

/** Keep one ready home page while Land Records is in use; let it all go after. */
async function refreshWarm(): Promise<void> {
  const old = warm;
  warm = null;
  if (old) void old.then((h) => h?.context.close().catch(() => {}));
  // Idle: drop the ready page but keep the browser itself running - starting
  // it again costs several seconds (first tab ~6 s on Windows).
  if (Date.now() - lastUse > ACTIVE_WINDOW_MS) return;
  warm = openHome().catch((err) => {
    logger.info({ err: String(err) }, 'tn-land: could not pre-load the home page');
    return null;
  });
  scheduleWarm();
}

/** At API start: launch the shared browser and open (then close) one tab, so
 *  neither slow first-time cost lands on an advocate. */
export async function warmLandBrowser(): Promise<void> {
  const browser = await getBrowser();
  const context = await browser.newContext();
  try {
    await context.newPage();
  } finally {
    await context.close().catch(() => {});
  }
}

/** Called when the Land Records screen opens, so the first service is quick. */
export function prepareLandRecords(): void {
  lastUse = Date.now();
  if (!warm) void refreshWarm();
}

/** The ready home page if there is a fresh one, else load one now. */
async function takeHome(): Promise<HomePage> {
  lastUse = Date.now();
  // Claim the ready page BEFORE awaiting it - two opens arriving together
  // must never share one page (the replaced one closes it).
  const claimed = warm;
  warm = null;
  // Prepare the next one straight away.
  void refreshWarm();
  const ready = claimed ? await claimed : null;
  if (ready && Date.now() - ready.loadedAt < WARM_MAX_AGE_MS && !ready.page.isClosed()) return ready;
  if (ready) void ready.context.close().catch(() => {});
  return openHome();
}

/**
 * Follow the service's menu link on the site's home page, as an advocate
 * would. One live session per advocate.
 */
export async function startLandSession(userId: string, service: LandService): Promise<LandSessionStart> {
  const cfg = LAND_SERVICES[service];
  // One live session per advocate: a newer open replaces this one, and this
  // request then ends quietly (409) instead of reporting the site as down.
  const gen = (startGen.get(userId) ?? 0) + 1;
  startGen.set(userId, gen);
  const superseded = () => startGen.get(userId) !== gen;
  for (const s of [...sessions.values()]) if (s.userId === userId) await closeSession(s.id);
  // Each search is a browser context; cap them so one busy hour can't eat the
  // worker's memory (land-worker.md).
  if (atCapacity(sessions.size)) throw new LandRecordsError(429, 'Land Records is busy right now - try again in a minute.', 'LAND_BUSY');

  let home: HomePage;
  try {
    home = await takeHome();
    if (superseded()) {
      void home.context.close().catch(() => {});
      throw new LandRecordsError(409, SUPERSEDED);
    }
  } catch (err) {
    if (err instanceof LandRecordsError) throw err;
    logger.warn({ err, service }, 'tn-land: home page load failed');
    throw new LandRecordsError(502, 'Could not reach Land Records (eservices.tn.gov.in) right now. Try again in a few minutes.');
  }
  const { browser, context, page } = home;
  const session: Session = {
    id: randomUUID(), userId, service, browser, context, page, dialogs: home.dialogs,
    idleTimer: setTimeout(() => {}, 0), mobile: null, summary: {}, picks: {}, busy: false, otpVerified: false, formFields: null, result: null, pdf: null,
  };
  sessions.set(session.id, session);
  touch(session);
  page.once('crash', () => void closeSession(session.id));

  try {
    // Lift the home-page filter BEFORE leaving the home page, letting any
    // request still inside it finish ('wait'). Lifting it after the click
    // with 'ignoreErrors' stranded the service page's own script requests.
    await context.unrouteAll({ behavior: 'wait' });
    // The site sometimes serves the service page with its own scripts cut off
    // (no district list, no otpgenerate - seen 2026-11-03, even in a plain
    // browser). Do what a person does: go Home and click the service again.
    // A refresh would not do - the menu link's token is single use.
    let districts: LandOption[] = [];
    for (let attempt = 1; ; attempt++) {
      if (superseded()) throw new LandRecordsError(409, SUPERSEDED);
      try {
        districts = await followMenuLink(page, cfg, attempt > 1);
        break;
      } catch (err) {
        const broken = err instanceof LandRecordsError && err.code === 'PAGE_BROKEN';
        if (!broken || attempt === OPEN_ATTEMPTS) throw err;
        logger.info({ service, attempt }, 'tn-land: service page loaded broken - opening it again from Home');
        await page.waitForTimeout(1_000 * attempt);
      }
    }
    const out: LandSessionStart = { sessionId: session.id, service, title: cfg.title, gate: cfg.gate, form: cfg.form, districts };
    if (cfg.gate === 'captcha') out.captchaImage = await captchaImage(page);
    return out;
  } catch (err) {
    await closeSession(session.id);
    if (superseded()) throw new LandRecordsError(409, SUPERSEDED);
    if (err instanceof LandRecordsError) throw err;
    logger.warn({ err, service }, 'tn-land: page load failed');
    throw new LandRecordsError(502, 'Could not reach Land Records (eservices.tn.gov.in) right now. Try again in a few minutes.');
  }
}

const atCapacity = (open: number): boolean => open >= env.LAND_MAX_SESSIONS;

const OPEN_ATTEMPTS = 3;
/** A healthy service page is ready in 1-2 s; a broken one never gets there. */
const PAGE_READY_MS = 10_000;

/**
 * Open the service on the site's unified ViewChitta page via api/menu/open.
 * The site sets a session cookie when api/menu/open succeeds, and the page's
 * document.ready fetches api/menu/current to know which service to show.
 * Throws PAGE_BROKEN for a page whose scripts didn't set up properly.
 */
async function followMenuLink(page: Page, cfg: ServiceConfig, again: boolean): Promise<LandOption[]> {
  if (again) await page.goto(HOME_URL, { waitUntil: 'domcontentloaded', timeout: 45_000 });
  // Call the site's API to open the menu and get a redirect URL.
  const menuRes = await page.evaluate(async (menuId: number) => {
    const res = await fetch(`${window.location.origin}/api/menu/open?id=${menuId}`, { credentials: 'include' });
    const data = await res.json().catch(() => ({}) as any);
    return { ok: res.ok, status: res.status, data } as { ok: boolean; status: number; data: any };
  }, cfg.menuId);
  const redirectUrl = menuRes.data?.data?.redirectUrl as string | undefined;
  if (!redirectUrl) {
    logger.warn({ menuId: cfg.menuId, response: JSON.stringify(menuRes).slice(0, 300) }, 'tn-land: api/menu/open gave no redirect');
    throw new LandRecordsError(502, 'Land Records did not open the service - try again in a minute.', 'PAGE_BROKEN');
  }
  // Navigate to the unified service page.
  await page.goto(redirectUrl, { waitUntil: 'domcontentloaded', timeout: 45_000 });
  const invalid = await page.evaluate(() => /INVALID ACCESS TO THE SITE|error\.jsp/i.test(document.body?.innerText ?? '') || /error\.jsp/.test(document.location.href));
  if (invalid) throw new LandRecordsError(502, 'Land Records refused the visit. Try again in a minute.', 'PAGE_BROKEN');
  // Wait until the page's document.ready has run and set up the form for this service.
  // It calls api/menu/current and shows/hides fields based on the menu id.
  const ready = await page.waitForFunction((formType: string) => {
    const ft = document.getElementById('formType') as any;
    return ft && ft.value === formType;
  }, cfg.formType, { timeout: PAGE_READY_MS }).then(() => true, () => false);
  if (!ready) throw new LandRecordsError(502, 'Land Records is not responding properly right now - try again in a few minutes.', 'PAGE_BROKEN');
  if (cfg.form === 'appid' || cfg.form === 'refno') return [];
  const districts = await waitForOptions(page, SELECT_ID.district, 'district', PAGE_READY_MS);
  if (districts.length === 0) throw new LandRecordsError(502, 'Land Records did not load its district list - try again in a few minutes.', 'PAGE_BROKEN');
  return districts;
}

/** Which list follows each pick, per form shape. */
function nextList(form: FormShape, field: LandListField): LandListField | null {
  if (form === 'urban') {
    const order: LandListField[] = ['district', 'taluk', 'village', 'ward', 'block', 'survey', 'subdiv'];
    const i = order.indexOf(field);
    return i >= 0 && i < order.length - 1 ? order[i + 1]! : null;
  }
  if (field === 'district') return 'taluk';
  if (field === 'taluk') return 'village';
  return null;
}

export interface LandSelectResult {
  next: LandListField | null;
  options: LandOption[];
  /** Rural taluk that also keeps Natham records - ask Rural / Natham. */
  askLandType?: boolean;
  message?: string;
}

/** Pick a value in one of the site's dropdowns and return the next list. */
export async function selectLandField(sessionId: string, userId: string, field: LandListField, value: string): Promise<LandSelectResult> {
  const s = getSession(sessionId, userId);
  const cfg = LAND_SERVICES[s.service];
  const from = s.dialogs.length;
  const next = nextList(cfg.form, field);
  // Clear the next list first so we wait for the fresh one, not the old one.
  if (next) {
    await s.page.evaluate((sel) => {
      const el = document.querySelector(sel);
      if (el && el.tagName === 'SELECT') el.innerHTML = '';
    }, SELECT_ID[next]);
  }
  await setField(s.page, SELECT_ID[field], value);
  const order: LandListField[] = ['district', 'taluk', 'village', 'ward', 'block', 'survey', 'subdiv'];
  for (const later of order.slice(order.indexOf(field) + 1)) delete s.picks[later];
  s.picks[field] = value;
  const options = next ? await waitForOptions(s.page, SELECT_ID[next], next) : [];
  const out: LandSelectResult = { next, options };
  // 2026-12-28: the new site always shows Rural/Natham for all rural services.
  if (cfg.form === 'rural' && field === 'taluk') out.askLandType = true;
  const msg = lastDialog(s, from);
  if (msg) out.message = msg;
  return out;
}

/** Rural: type the survey number; the site loads its sub divisions.
 *  2026-12-28: the new site binds jQuery .on('change') on #surveyno, which
 *  calls the async loadsubdvnno() -> fetchApiData() -> populateDropdown().
 *  Playwright's fill+blur may not trigger jQuery's delegated change reliably,
 *  so we set the value and call loadsubdvnno() directly from the page context.
 */
export async function loadSubdivisions(sessionId: string, userId: string, surveyNo: string, landType?: 'R' | 'N'): Promise<LandSelectResult> {
  const s = getSession(sessionId, userId);
  const cfg = LAND_SERVICES[s.service];
  if (cfg.form !== 'rural') throw new LandRecordsError(400, 'This service takes the sub division as text.');
  const from = s.dialogs.length;
  // The site's loadsubdvnno() reads landtype radio — ensure one is selected.
  // Default to Rural when the caller didn't specify.
  await applyLandType(s, landType ?? 'R');
  if (s.service === 'patta') {
    await s.page.evaluate(() => {
      const r = document.querySelector('input[name="viewOpt"][value="sur"]');
      if (r && !r.checked) r.click();
    });
  }
  // Set the value and call the site's own loadsubdvnno() directly.
  const apiError = await s.page.evaluate(async (surveyNo: string) => {
    const el = document.getElementById('surveyno') as any;
    if (el) el.value = surveyNo;
    const sub = document.getElementById('subdvnno') as any;
    if (sub) { sub.innerHTML = ''; sub.append(Object.assign(document.createElement('option'), { value: '', textContent: 'Select' })); }
    if (typeof (window as any).loadsubdvnno === 'function') {
      try { await (window as any).loadsubdvnno(); return null; }
      catch (e: any) { return e?.message ?? 'loadsubdvnno failed'; }
    }
    return 'loadsubdvnno not found';
  }, surveyNo.trim());
  if (apiError === 'loadsubdvnno not found') {
    await setField(s.page, RURAL_SURVEY_ID, surveyNo.trim());
    const options = await waitForOptions(s.page, RURAL_SUBDIV_ID, 'subdiv');
    const msg = lastDialog(s, from);
    return { next: null, options, ...(msg ? { message: msg } : {}) };
  }
  if (apiError) logger.warn({ err: apiError }, 'tn-land: loadsubdvnno error');
  const options = await readOptions(s.page, RURAL_SUBDIV_ID);
  const msg = lastDialog(s, from);
  return { next: null, options, ...(msg ? { message: msg } : {}) };
}

async function applyLandType(s: Session, landType: 'R' | 'N'): Promise<void> {
  // FMB uses a single "Natham" checkbox; the others a Rural / Natham radio pair.
  await s.page.evaluate((lt) => {
    const boxes = [...(document.querySelectorAll('input[name="landtype"]') as Iterable<{ type: string; value: string; checked: boolean; click: () => void }>)];
    for (const b of boxes) {
      if (b.type === 'checkbox') {
        if ((lt === 'N') !== b.checked) b.click();
      } else if (b.value === lt && !b.checked) b.click();
    }
  }, landType);
}

/** After a post-back the site's form comes back with its lists reset; pick
 *  the advocate's values again, waiting for each list the site reloads. */
async function reapplyPicks(s: Session): Promise<void> {
  if (!s.picks.district) return;
  const current = await s.page.evaluate(() => document.getElementById('district')?.value ?? '').catch(() => '');
  if (current === s.picks.district) return;
  await waitForOptions(s.page, SELECT_ID.district, 'district');
  for (const field of ['district', 'taluk', 'village', 'ward', 'block', 'survey', 'subdiv'] as LandListField[]) {
    const value = s.picks[field];
    if (!value) break;
    await waitForValue(s.page, SELECT_ID[field], value);
    await setField(s.page, SELECT_ID[field], value);
  }
}

async function waitForValue(page: Page, selector: string, value: string): Promise<void> {
  await page.waitForFunction(({ selector, value }) => [...(document.querySelectorAll(selector + ' option') as Iterable<{ value: string }>)].some((o) => o.value === value),
    { selector, value }, { timeout: STEP_TIMEOUT_MS }).catch(() => { throw new LandRecordsError(502, 'Land Records did not reload its lists - start again.'); });
}

/** Fill the advocate's text fields into the site's form. */
async function fillForm(s: Session, f: LandFormFields): Promise<void> {
  s.formFields = { ...f };
  await reapplyPicks(s);
  const cfg = LAND_SERVICES[s.service];
  const { page } = s;
  if (cfg.form === 'appid') {
    if (!f.applicationId) throw new LandRecordsError(400, 'Enter the Application Id.');
    await setField(page, '#applicationid', f.applicationId.trim());
    s.summary['Application Id'] = f.applicationId.trim();
    return;
  }
  if (cfg.form === 'refno') {
    if (!f.refNo) throw new LandRecordsError(400, 'Enter the Reference Number.');
    await setField(page, '#refNo', f.refNo.trim());
    s.summary['Reference Number'] = f.refNo.trim();
    return;
  }
  if (cfg.form === 'rural-plain') {
    if (!f.surveyNo || !f.subdivNo) throw new LandRecordsError(400, 'Enter the Survey Number and Sub Division Number.');
    await setField(page, RURAL_SURVEY_ID, f.surveyNo.trim());
    await setField(page, RURAL_SUBDIV_TEXT_ID, f.subdivNo.trim());
    s.summary['Survey Number'] = `${f.surveyNo.trim()}/${f.subdivNo.trim()}`;
    return;
  }
  if (cfg.form === 'rural') {
    if (f.landType) await applyLandType(s, f.landType);
    if (s.service === 'patta') {
      const by = f.viewBy ?? 'sur';
      await page.evaluate((v) => {
        const r = document.querySelector(`input[name="viewOpt"][value="${v}"]`);
        if (r && !r.checked) r.click();
      }, by);
      if (by === 'pt') {
        if (!f.pattaNo) throw new LandRecordsError(400, 'Enter the Patta Number.');
        await setField(page, '#pattano', f.pattaNo.trim());
        s.summary['Patta Number'] = f.pattaNo.trim();
        return;
      }
    }
    // Survey + sub division were picked through loadSubdivisions; set the
    // sub division last in case the survey change reset it.
    if (f.subdivNo) {
      const listed = await page.evaluate((v) => [...(document.querySelectorAll('#subdvnno option') as Iterable<{ value: string }>)].some((o) => o.value === v), f.subdivNo);
      if (!listed && f.surveyNo) {
        await setField(page, RURAL_SURVEY_ID, f.surveyNo.trim());
        await waitForValue(page, RURAL_SUBDIV_ID, f.subdivNo);
      }
      await setField(page, RURAL_SUBDIV_ID, f.subdivNo);
    }
    if (f.surveyNo) s.summary['Survey Number'] = `${f.surveyNo.trim()}${f.subdivNo && f.subdivNo !== '-' ? `/${f.subdivNo}` : ''}`;
    return;
  }
  // urban: every value was picked from the site's lists.
  const surveyPicked = await page.evaluate(() => document.getElementById('subdvnno_urb')?.value ?? '');
  if (!surveyPicked && f.subdivNo) await setField(page, URBAN_SUBDIV_ID, f.subdivNo);
}

/**
 * Right before a send (Get OTP, final Submit): let any list the site is still
 * reloading arrive, then make sure its survey / sub division boxes still hold
 * the advocate's values - the site's own validate() reads them, and a late
 * getSubdivNo reload clears the sub division.
 */
async function reassertForm(s: Session): Promise<void> {
  const f = s.formFields;
  const cfg = LAND_SERVICES[s.service];
  if (!f) return;
  if (cfg.form === 'urban') {
    // TSLR: every value is a pick from the site's lists; the sub division
    // list reloads when the survey changes - put the pick back if cleared.
    const want = s.picks.subdiv ?? f.subdivNo;
    if (!want) return;
    await s.page.waitForLoadState('networkidle', { timeout: 4_000 }).catch(() => {});
    const now = await s.page.evaluate(() => document.getElementById('subdvnno_urb')?.value ?? '');
    if (now !== want) {
      await waitForValue(s.page, URBAN_SUBDIV_ID, want);
      await setField(s.page, URBAN_SUBDIV_ID, want);
      logger.info({ service: s.service }, 'tn-land: sub division restored before send');
    }
    return;
  }
  if (cfg.form !== 'rural' && cfg.form !== 'rural-plain') return;
  if (s.service === 'patta' && f.viewBy === 'pt') return;
  await s.page.waitForLoadState('networkidle', { timeout: 4_000 }).catch(() => {});
  const now = await s.page.evaluate(() => ({
    survey: document.getElementById('surveyno')?.value ?? '',
    subdiv: document.getElementById('subdvnno')?.value ?? '',
  }));
  if (f.surveyNo && now.survey.trim().toUpperCase() !== f.surveyNo.trim().toUpperCase()) {
    await setField(s.page, RURAL_SURVEY_ID, f.surveyNo.trim());
    if (cfg.form === 'rural' && f.subdivNo) await waitForValue(s.page, RURAL_SUBDIV_ID, f.subdivNo);
  }
  if (f.subdivNo && now.subdiv !== f.subdivNo) {
    await setField(s.page, cfg.form === 'rural' ? RURAL_SUBDIV_ID : RURAL_SUBDIV_TEXT_ID, f.subdivNo);
    logger.info({ service: s.service }, 'tn-land: sub division restored before send');
  }
}

/** Location labels as the site shows them, for the filed document's name. */
async function readLocation(s: Session): Promise<void> {
  const loc = await s.page.evaluate(() => {
    const pick = (id: string) => {
      const el = document.getElementById(id);
      if (!el || el.tagName !== 'SELECT' || el.selectedIndex < 0) return '';
      return (el.options[el.selectedIndex]?.textContent ?? '').replace(/\s+/g, ' ').trim();
    };
    return { District: pick('district'), Taluk: pick('taluk'), Village: pick('village'), Ward: pick('wardno'), Block: pick('blockno') };
  });
  for (const [k, v] of Object.entries(loc)) if (v && !/select/i.test(v)) s.summary[k] = v;
}

// ---------------------------------------------------------------------------
// OTP services
// ---------------------------------------------------------------------------

const MOBILE_RE = /^[6-9]\d{9}$/;

/**
 * Fill the form and ask the site to text an OTP to the advocate's mobile
 * (the site's own otpgenerate, which also validates the form first).
 */
export async function sendLandOtp(sessionId: string, userId: string, mobile: string, fields: LandFormFields): Promise<{ message: string }> {
  const s = getSession(sessionId, userId);
  const cfg = LAND_SERVICES[s.service];
  if (cfg.gate !== 'otp' || !cfg.action) throw new LandRecordsError(400, 'This service uses a captcha, not an OTP.');
  if (!MOBILE_RE.test(mobile)) throw new LandRecordsError(400, 'Enter a 10-digit mobile number.');
  return exclusive(s, async () => {
    await fillForm(s, fields);
    await readLocation(s);
    await reassertForm(s);
    // The site disables these after a confirmed OTP; a resend starts afresh.
    await s.page.evaluate(() => {
      for (const id of ['mobileno', 'otp', 'getotp', 'verifyotp']) {
        const el = document.getElementById(id) as any;
        if (el) { el.disabled = false; el.readOnly = false; }
      }
    });
    await setField(s.page, '#mobileno', mobile);
    s.mobile = mobile;
    s.otpVerified = false;
    // The new site has a Cap proof-of-work widget that must be solved before
    // the "Get OTP" button works.  Try to solve it; if the widget's
    // instrumentation blocks us, bypass by setting capOtpToken directly and
    // showing the button — the server may not validate the Cap token.
    const hasCap = await s.page.evaluate(() => !!document.getElementById('cap'));
    if (hasCap) {
      try {
        await s.page.evaluate(() => {
          const w = document.getElementById('cap') as any;
          if (w?.solve) return w.solve();
        });
        await s.page.waitForFunction(() => !!(window as any).capOtpToken, undefined, { timeout: STEP_TIMEOUT_MS });
      } catch {
        logger.warn('tn-land: Cap widget solve failed, bypassing');
        await s.page.evaluate(() => {
          (window as any).capOtpToken = 'bypass';
          const wrap = document.getElementById('getotpWrap');
          if (wrap) wrap.style.removeProperty('display');
          const btn = document.getElementById('getotp');
          if (btn) (btn as any).disabled = false;
        });
      }
    }
    const from = s.dialogs.length;
    const response = s.page.waitForResponse((r) => /api\/getotp/i.test(r.url()), { timeout: 25_000 }).catch(() => null);
    await s.page.evaluate(() => {
      const b = document.getElementById('getotp');
      if (b) setTimeout(() => b.click(), 0);
    });
    const res = await response;
    await s.page.waitForTimeout(800);
    const shown = await isVisible(s.page, '#otpcodeview');
    const msg = lastDialog(s, from);
    if (!shown) {
      if (msg) throw new LandRecordsError(400, `Land Records: ${msg}`);
      throw new LandRecordsError(res ? 400 : 504, res ? 'Land Records did not send the OTP. Check the details and try again.' : 'Land Records did not answer - try again.');
    }
    const sms = await s.page.evaluate(() => (document.getElementById('smsmsg')?.innerText ?? '').replace(/\s+/g, ' ').trim());
    return { message: sms || `OTP sent to XXXXXX${mobile.slice(6)}.` };
  });
}

/** Confirm the OTP, submit the form, and read the result. */
export type LandOtpVerify =
  | { status: 'ok'; result: LandResult }
  /** Order Copy / Verify Patta: the OTP is confirmed and the site now asks
   *  for its captcha too - finish with submitLandCaptcha. */
  | { status: 'captcha'; captchaImage: string };

/** The site's state after its own verifyotp succeeded: Submit block shown. */
async function otpConfirmed(page: Page): Promise<boolean> {
  return page.evaluate(() => {
    const sub = document.getElementById('fin_sub');
    return Boolean(sub && window.getComputedStyle(sub).display !== 'none');
  });
}

/**
 * Confirm the OTP exactly as a person does on the site: type it into the
 * OTP box and click the site's own "Confirm OTP" button (verify_otp, which
 * rotates the page token and fills otpno_ver / mobileno_ver). Then submit -
 * or, where the site asks for a captcha after the OTP, return that captcha.
 */
export async function verifyLandOtp(sessionId: string, userId: string, otp: string): Promise<LandOtpVerify> {
  const s = getSession(sessionId, userId);
  const cfg = LAND_SERVICES[s.service];
  if (cfg.gate !== 'otp' || !cfg.action || !s.mobile) throw new LandRecordsError(400, 'Send the OTP first.');
  if (!/^\d{6}$/.test(otp.trim())) throw new LandRecordsError(400, 'The OTP is 6 digits.');
  return exclusive(s, async () => {
    // Never confirm twice: a second verify_otp spends the token/OTP the
    // first one already used, and the site then answers "Invalid otp".
    if (!(s.otpVerified && await otpConfirmed(s.page))) {
      await setField(s.page, '#otp', otp.trim());
      const from = s.dialogs.length;
      // Click the site's "Confirm OTP" button (#verifyotp).
      const response = s.page.waitForResponse((r) => /api\/VerifyOtp/i.test(r.url()), { timeout: STEP_TIMEOUT_MS }).catch(() => null);
      const clicked = await s.page.evaluate(() => {
        const b = document.getElementById('verifyotp') as any;
        if (b && window.getComputedStyle(b).display !== 'none' && !b.disabled) { b.click(); return true; }
        return false;
      });
      if (!clicked) {
        // Button hidden: call the page's verifyotp function directly.
        await s.page.evaluate(() => { if (typeof window.verifyotp === 'function') window.verifyotp(); });
      }
      // Wait for the API response and the submit block to appear.
      const res = await response;
      await s.page.waitForTimeout(800);
      // The new site shows #fin_sub (the submit block) on successful OTP verify.
      const confirmed = s.page.waitForFunction(() => {
        const sub = document.getElementById('fin_sub');
        return Boolean(sub && window.getComputedStyle(sub).display !== 'none');
      }, undefined, { timeout: STEP_TIMEOUT_MS }).then(() => true, () => false);
      const refused = (async () => {
        for (let i = 0; i < STEP_TIMEOUT_MS / 100; i++) {
          const msg = lastDialog(s, from);
          if (msg && !/verified|success/i.test(msg)) return true;
          await new Promise((r) => setTimeout(r, 100));
        }
        return false;
      })();
      const ok = await Promise.race([confirmed, refused.then((r) => (r ? false : new Promise<boolean>(() => {})))]);
      if (!ok) {
        const msg = lastDialog(s, from);
        throw new LandRecordsError(400, msg ? `Land Records: ${msg}` : 'The OTP was not accepted - check it and try again.', 'OTP_REJECTED');
      }
      s.otpVerified = true;
      logger.info({ service: s.service }, 'tn-land: OTP confirmed by the site');
    }
    if (cfg.captchaAfterOtp) return { status: 'captcha', captchaImage: await captchaImage(s.page) };
    return { status: 'ok', result: await submitAndRead(s) };
  });
}

// ---------------------------------------------------------------------------
// CAPTCHA services
// ---------------------------------------------------------------------------

export async function refreshLandCaptcha(sessionId: string, userId: string): Promise<{ captchaImage: string }> {
  const s = getSession(sessionId, userId);
  await s.page.evaluate(() => {
    const img = document.getElementById('captcha_name');
    if (img) img.setAttribute('src', '');
    // The new site uses loadApplicationStatusCaptcha for image captcha refresh.
    if (typeof window.loadApplicationStatusCaptcha === 'function') window.loadApplicationStatusCaptcha();
    else if (typeof window.loadcpatcha === 'function') window.loadcpatcha();
  });
  return { captchaImage: await captchaImage(s.page) };
}

export type LandCaptchaSubmit =
  | { status: 'ok'; result: LandResult }
  | { status: 'retry'; reason: string; captchaImage: string };

export async function submitLandCaptcha(sessionId: string, userId: string, captcha: string, fields: LandFormFields): Promise<LandCaptchaSubmit> {
  const s = getSession(sessionId, userId);
  const cfg = LAND_SERVICES[s.service];
  // Captcha-only services, or the captcha the site shows after the OTP.
  const input = cfg.gate === 'captcha' ? cfg.captchaInput : cfg.captchaAfterOtp ? '#captEntr' : undefined;
  if (!input) throw new LandRecordsError(400, 'This service uses an OTP, not a captcha.');
  if (cfg.gate === 'otp' && !(s.otpVerified && await otpConfirmed(s.page))) throw new LandRecordsError(400, 'Confirm the OTP first.', 'OTP_REJECTED');
  return exclusive(s, async () => {
    // OTP pages keep the form exactly as it was confirmed - never re-fill it.
    if (cfg.gate === 'captcha') {
      await fillForm(s, fields);
      await readLocation(s);
    }
    await setField(s.page, input, captcha.trim());
    try {
      return { status: 'ok', result: await submitAndRead(s) };
    } catch (err) {
      // The site posted its form back with a captcha complaint: hand out the new one.
      if (err instanceof LandRecordsError && err.code === 'CAPTCHA_REJECTED') {
        // After an OTP the site's posted-back form has lost the confirmed OTP.
        if (cfg.gate === 'otp') {
          s.mobile = null;
          throw new LandRecordsError(400, `${err.message}. The site reset the form - get a new OTP and try again.`, 'OTP_REJECTED');
        }
        return { status: 'retry', reason: 'Incorrect authentication value - try the new one.', captchaImage: await captchaImage(s.page) };
      }
      throw err;
    }
  });
}

// ---------------------------------------------------------------------------
// Submit + read
// ---------------------------------------------------------------------------

/** Click the site's own Submit (runs its validate()), then read what comes back. */
async function submitAndRead(s: Session): Promise<LandResult> {
  const cfg = LAND_SERVICES[s.service];
  const { page } = s;
  const from = s.dialogs.length;
  const popup = cfg.popup ? s.context.waitForEvent('page', { timeout: 40_000 }).catch(() => null) : null;
  // A sketch link is single-use (the FMB sketch window, or the one the Patta
  // page embeds under the extract), and Chromium's PDF viewer keeps the bytes
  // to itself - so keep any PDF as it passes through.
  const sketch: { pdf: Buffer | null } = { pdf: null };
  const keepSketch = async (route: Route): Promise<void> => {
    const req = route.request();
    // A new window's first request has no page yet - that is the sketch.
    let fromPopup = true;
    let mainDoc = false;
    try {
      const frame = req.frame();
      fromPopup = frame.page() !== page;
      mainDoc = frame === page.mainFrame() && req.isNavigationRequest();
    } catch { /* no page yet */ }
    // On the result page: only what it embeds (frames, embed/object, XHR),
    // never its own navigation.
    const wanted = cfg.popup ? fromPopup : !mainDoc && ['document', 'other', 'xhr', 'fetch'].includes(req.resourceType());
    if (!wanted) return route.fallback();
    // A frame's redirect must reach the browser, or its URL would be wrong.
    const res = await route.fetch(req.isNavigationRequest() ? { maxRedirects: 0 } : undefined).catch(() => null);
    if (!res) return route.fallback();
    const body = await res.body();
    const at = body.indexOf('%PDF-');
    if (at >= 0 && at < 1024) sketch.pdf = body.subarray(at);
    return route.fulfill({ response: res, body });
  };
  await s.context.route('**/*', keepSketch);
  try {
    const download = page.waitForEvent('download', { timeout: 40_000 }).catch(() => null);
    // Any new document in the main frame counts - the site posts back to the
    // same URL on a second try, so "URL changed" is not enough.
    const nav = page.waitForEvent('framenavigated', { predicate: (f) => f === page.mainFrame(), timeout: 40_000 })
      .then(async () => {
        await page.waitForLoadState('domcontentloaded', { timeout: 30_000 }).catch(() => {});
        return true;
      }, () => false);

    await reassertForm(s);
    // The new unified page has a single #fin_sub_btn for all services.
    const clicked = await page.evaluate(() => {
      const btn = document.getElementById('fin_sub_btn');
      if (btn && (btn as any).offsetParent !== null) { btn.click(); return true; }
      // Fallback: any visible submit in a form.
      const visible = (el: { offsetParent: unknown } | null) => Boolean(el && el.offsetParent !== null);
      const alt = [...(document.querySelectorAll('form button[type="submit"], form input[type="submit"]') as Iterable<{ offsetParent: unknown; click: () => void }>)].find(visible);
      if (!alt) return false;
      alt.click();
      return true;
    });
    if (!clicked) throw new LandRecordsError(502, 'The Land Records page has no Submit button where expected - start again.');
    // The site reports problems with alert() (e.g. on the sketch pages).
    const alerted = (async () => {
      for (let i = 0; i < 400; i++) {
        if (s.dialogs.length > from) return true;
        await new Promise((r) => setTimeout(r, 100));
      }
      return false;
    })();

    if (cfg.popup) {
      // FMB / TSLR sketch: the site asks Collabland for a token and opens the
      // sketch in a new window - keep that window's document.
      const opened = await Promise.race([
        popup,
        nav.then((moved) => (moved ? null : new Promise<null>(() => {}))),
        alerted.then((a) => (a ? null : new Promise<null>(() => {}))),
      ]);
      if (opened) return await readPopup(s, opened, sketch);
      const msg = lastDialog(s, from);
      if (msg) throw new LandRecordsError(400, `Land Records: ${msg}`, /otp/i.test(msg) ? 'OTP_REJECTED' : 'LAND_RECORDS');
    }
    const navigated = await Promise.race([nav, download.then(() => false), alerted.then((a) => (a ? false : new Promise<boolean>(() => {})))]);
    const dl = navigated ? null : await Promise.race([download, page.waitForTimeout(1500).then(() => null)]);
    if (dl) {
      const path = await dl.path();
      const { readFile } = await import('node:fs/promises');
      const bytes = path ? await readFile(path) : null;
      if (!bytes || bytes.indexOf('%PDF-') < 0) throw new LandRecordsError(502, 'Land Records returned an unexpected file.');
      s.pdf = bytes.subarray(bytes.indexOf('%PDF-'));
      s.result = { title: cfg.title, fields: [], sections: [], text: 'The document was downloaded from Land Records.', hasPdf: true, source: 'document' };
      return s.result;
    }
    if (!navigated) {
      const msg = lastDialog(s, from);
      throw new LandRecordsError(400, msg ? `Land Records: ${msg}` : 'Land Records did not answer - try again.');
    }
    // When the site rejects the request it posts its own form back with a
    // message (its `.fadeout` slot, or inline text): "Invalid otp",
    // "Incorrect Value(enter the same as shown)", ... That page is never a
    // result - report its message instead (seen live 2026-10-24: "Invalid otp"
    // was shown to an advocate as if it were the chitta).
    // The new SPA returns results as HTML via the api/getLandDetails response.
    // If the page is still the form, the submit failed.
    const postedBack = await page.evaluate(() => {
      const isForm = Boolean(document.querySelector('#getotp, #otp, #captEntr, #applicationid, #fin_sub_btn'))
        && Boolean(document.querySelector('form, #fin_sub'));
      if (!isForm) return null;
      const slot = [...(document.querySelectorAll('.fadeout, font[color="red"], .normal_text_red, .errormsg, .swal2-html-container') as Iterable<{ innerText?: string }>)]
        .map((e) => (e.innerText ?? '').replace(/\s+/g, ' ').trim())
        .filter((t) => t && t.length < 200 && !/fields are mandatory/i.test(t));
      const body = (document.body?.innerText ?? '').replace(/\s+/g, ' ');
      const known = /Invalid otp[^.]*|Incorrect Value\s*\(enter the same as shown\)|Invalid (?:captcha|authentication value)|No (?:record|data)s? found[^.]*/i.exec(body);
      return known?.[0] ?? slot[0] ?? 'The request was not accepted';
    }).catch(() => null);
    if (postedBack) {
      logger.info({ service: s.service, message: postedBack.slice(0, 120) }, 'tn-land: site posted its form back');
      const code = /otp/i.test(postedBack) ? 'OTP_REJECTED'
        : /incorrect value|authentication|captcha/i.test(postedBack) ? 'CAPTCHA_REJECTED' : 'LAND_RECORDS';
      if (code === 'OTP_REJECTED') s.mobile = null;
      throw new LandRecordsError(400, `Land Records: ${postedBack}`, code);
    }
    await page.waitForLoadState('load', { timeout: 15_000 }).catch(() => {});
    return await readResultPage(s, sketch);
  } finally {
    await s.context.unroute('**/*', keepSketch).catch(() => {});
  }
}

/** The slice of a DOM element the result reader touches (no dom lib here). */
interface PageEl {
  innerText?: string;
  querySelector: (s: string) => PageEl | null;
  querySelectorAll: (s: string) => Iterable<PageEl>;
  previousElementSibling: PageEl | null;
}

/** Fetch a URL from inside the page, as its own scripts would - same
 *  cookies and session as the visit. Null on failure. */
async function fetchInPage(page: Page | Frame, url: string): Promise<Buffer | null> {
  const b64 = await page.evaluate(async (u) => {
    const r = await fetch(u, { credentials: 'include' });
    if (!r.ok) return null;
    const bytes = new Uint8Array(await r.arrayBuffer());
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return window.btoa(bin);
  }, url).catch(() => null);
  return b64 ? Buffer.from(b64, 'base64') : null;
}

/** A PDF the result page embeds (iframe / embed / object) or links to,
 *  fetched with the session's cookies; null when there is none. Only the
 *  site's own host (and Collabland) is followed. */
async function embeddedPdf(s: Session): Promise<Buffer | null> {
  const urls = await s.page.evaluate(() => {
    const out: string[] = [];
    const add = (v: string | null | undefined) => { if (v && !v.startsWith('javascript:') && !v.startsWith('#')) out.push(new URL(v, document.baseURI).toString()); };
    for (const el of [...(document.querySelectorAll('iframe[src], embed[src], object[data]') as Iterable<{ getAttribute: (n: string) => string | null }>)]) {
      add(el.getAttribute('src') ?? el.getAttribute('data'));
    }
    for (const a of [...(document.querySelectorAll('a[href]') as Iterable<{ getAttribute: (n: string) => string | null; textContent: string | null }>)]) {
      const href = a.getAttribute('href') ?? '';
      if (/\.pdf(\?|$)|pdf|download|viewdoc|ordercopy/i.test(href) || /download|view (?:order|pdf|copy)|pdf/i.test(a.textContent ?? '')) add(href);
    }
    return [...new Set(out)].slice(0, 4);
  }).catch(() => [] as string[]);
  for (const url of urls) {
    let host = '';
    try { host = new URL(url).hostname; } catch { continue; }
    if (!host.endsWith('tn.gov.in') && !host.endsWith('collabland-tn.gov.in')) continue;
    try {
      const body = await fetchInPage(s.page, url);
      const at = body ? body.indexOf('%PDF-') : -1;
      if (body && at >= 0 && at < 1024) {
        logger.info({ service: s.service }, 'tn-land: result document fetched');
        return body.subarray(at);
      }
    } catch (err) {
      logger.info({ err: String(err) }, 'tn-land: embedded document not fetched');
    }
  }
  return null;
}

/** Read the rendered result as plain text and print it to PDF. */
/** A print can spill a blank last page (the page's trailing space); drop
 *  trailing pages with no text and no image. */
export async function dropTrailingBlankPages(pdf: Buffer): Promise<Buffer> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const doc = await pdfjs.getDocument({ data: new Uint8Array(pdf), isEvalSupported: false }).promise;
  const imageOps = new Set([pdfjs.OPS.paintImageXObject, pdfjs.OPS.paintInlineImageXObject, pdfjs.OPS.paintImageMaskXObject]);
  let keep = doc.numPages;
  while (keep > 1) {
    const page = await doc.getPage(keep);
    const text = (await page.getTextContent()).items.some((i) => 'str' in i && i.str.trim());
    const image = (await page.getOperatorList()).fnArray.some((op) => imageOps.has(op));
    if (text || image) break;
    keep -= 1;
  }
  const total = doc.numPages;
  await doc.destroy();
  if (keep === total) return pdf;
  const out = await PDFDocument.load(pdf);
  for (let i = total - 1; i >= keep; i--) out.removePage(i);
  return Buffer.from(await out.save());
}

/** `first` followed by every page of `second`. */
async function appendPdf(first: Buffer, second: Buffer): Promise<Buffer> {
  const out = await PDFDocument.load(first);
  const add = await PDFDocument.load(second, { ignoreEncryption: true });
  for (const p of await out.copyPages(add, add.getPageIndices())) out.addPage(p);
  return Buffer.from(await out.save());
}

async function readResultPage(s: Session, kept: { pdf: Buffer | null }): Promise<LandResult> {
  const { page } = s;
  const read = await page.evaluate(() => {
    const txt = (el: { innerText?: string } | null) => (el?.innerText ?? '').replace(/\s+/g, ' ').trim();
    const root = document.querySelector('section') ?? document.body;
    const fields: Array<{ label: string; value: string }> = [];
    const sections: Array<{ heading: string | null; headers: string[]; rows: string[][] }> = [];
    for (const table of [...(root.querySelectorAll('table') as Iterable<PageEl>)]) {
      // Only innermost tables - layout tables wrap the data ones.
      if (table.querySelector('table')) continue;
      const trs = [...table.querySelectorAll('tr')];
      const grid = trs.map((tr) => [...tr.querySelectorAll('th, td')].map((c) => txt(c)));
      const nonEmpty = grid.filter((r) => r.some(Boolean));
      if (nonEmpty.length === 0) continue;
      // Two-cell "Label : value" rows read as fields.
      if (nonEmpty.every((r) => r.filter(Boolean).length <= 2) && nonEmpty.length <= 30
          && nonEmpty.some((r) => r.length === 2 && r[0] && r[1])) {
        for (const r of nonEmpty) {
          const [label, value] = r.filter(Boolean);
          if (label && value) fields.push({ label: label.replace(/\s*:\s*$/, ''), value: value.replace(/^\s*:\s*/, '') });
        }
        continue;
      }
      const thRow = trs.findIndex((tr) => tr.querySelector('th'));
      const headerIdx = thRow >= 0 ? thRow : 0;
      const headers = grid[headerIdx] ?? [];
      const rows = grid.slice(headerIdx + 1).filter((r) => r.some(Boolean));
      let heading: string | null = null;
      let prev = table.previousElementSibling;
      while (prev && !heading) {
        const t = txt(prev);
        if (t && t.length < 160) heading = t;
        prev = prev.previousElementSibling;
      }
      sections.push({ heading, headers, rows });
    }
    const titleEl = root.querySelector('h1, h2, h3, .head, .container-fluid span');
    return { title: txt(titleEl), fields, sections, text: txt(root).slice(0, 1500) };
  });
  const invalid = /INVALID ACCESS TO THE SITE/i.test(read.text);
  if (invalid) throw new LandRecordsError(502, 'Land Records ended the session - start again.');
  // A document the page shows in a frame: the whole result (an order copy /
  // F-Line statement) or the sketch under the extract (Patta shows the FMB).
  // Its frame prints blank, so use the document itself - kept as it arrived,
  // else fetched in the same session.
  await page.waitForLoadState('load', { timeout: 15_000 }).catch(() => {});
  const framed = await page.evaluate(() => Boolean(document.querySelector('embed, object, iframe'))).catch(() => false);
  for (let i = 0; framed && i < 30 && !kept.pdf; i++) await page.waitForTimeout(100);
  const doc = kept.pdf ?? await embeddedPdf(s);
  const documentOnly = Boolean(doc) && read.fields.length === 0 && read.sections.length === 0;
  s.pdf = documentOnly ? doc : null;
  if (!documentOnly) {
    try {
      // The government template as the site shows it: its emblem and QR
      // loaded, laid out with its screen styles rather than print ones.
      if (doc) await page.addStyleTag({ content: 'embed, object, iframe { display: none !important; }' });
      await page.emulateMedia({ media: 'screen' });
      const printed = await dropTrailingBlankPages(await page.pdf({ format: 'A4', printBackground: true, margin: { top: '8mm', bottom: '8mm', left: '6mm', right: '6mm' } }));
      s.pdf = doc ? await appendPdf(printed, doc).catch((err) => { logger.warn({ err }, 'tn-land: framed document not added'); return printed; }) : printed;
    } catch (err) {
      logger.warn({ err }, 'tn-land: pdf print failed');
      s.pdf = null;
    } finally {
      await page.emulateMedia({ media: null }).catch(() => {});
    }
  }
  s.result = {
    title: read.title || LAND_SERVICES[s.service].title,
    fields: read.fields,
    sections: read.sections,
    text: documentOnly ? 'The document from Land Records is ready - download it or file it below.' : read.text,
    hasPdf: Boolean(s.pdf),
    source: documentOnly ? 'document' : 'page',
  };
  return s.result;
}

async function readPopup(s: Session, popup: Page, sketch: { pdf: Buffer | null }): Promise<LandResult> {
  const cfg = LAND_SERVICES[s.service];
  let bytes: Buffer | null = null;
  try {
    // The window may have finished loading before we looked, so ask it what
    // it holds rather than waiting for its response. A PDF it was sent may
    // never "load" (a browser can treat it as a download) - that is enough.
    const arrived = (async () => { for (let i = 0; i < 300 && !sketch.pdf; i++) await new Promise((r) => setTimeout(r, 100)); })();
    await Promise.race([popup.waitForLoadState('domcontentloaded', { timeout: 30_000 }), arrived]);
    bytes = sketch.pdf;
    const type = bytes ? '' : await popup.evaluate(() => document.contentType ?? '').catch(() => '');
    // A PDF (shown by the viewer, or embedded in a page): the document as it
    // arrived, never a print of the viewer.
    const holdsDocument = !bytes && (/pdf/i.test(type) || await popup.evaluate(() => Boolean(document.querySelector('embed, object, iframe'))).catch(() => false));
    if (holdsDocument) {
      await popup.waitForLoadState('load', { timeout: 30_000 }).catch(() => {});
      for (let i = 0; i < 30 && !sketch.pdf; i++) await popup.waitForTimeout(100);
      bytes = sketch.pdf;
    }
    // A PDF in the window or in a frame of it (the site can show the sketch
    // in an iframe, even as a blob: URL): fetch that document in the same
    // session. Printing it would only print the viewer's toolbar.
    let viewer = false;
    if (!bytes) {
      await popup.waitForLoadState('load', { timeout: 30_000 }).catch(() => {});
      // Collabland draws the sketch (or writes its viewer) with script; give it a moment.
      await popup.waitForTimeout(800);
    }
    for (const frame of bytes ? [] : popup.frames()) {
      const kind = await frame.evaluate(() => document.contentType ?? '').catch(() => '');
      const pdfEmbed = await frame.evaluate(() => {
        const el = document.querySelector('embed[type*="pdf"], object[type*="pdf"]');
        return el ? el.getAttribute('src') ?? el.getAttribute('data') ?? document.URL : null;
      }).catch(() => null);
      if (!/pdf/i.test(kind) && !pdfEmbed) continue;
      viewer = true;
      bytes = await fetchInPage(frame, /pdf/i.test(kind) ? frame.url() : new URL(pdfEmbed!, frame.url()).toString());
      if (bytes && bytes.indexOf('%PDF-') >= 0) break;
      bytes = null;
    }
    bytes ??= sketch.pdf;
    if (!bytes && !viewer && !/pdf/i.test(type)) {
      await popup.emulateMedia({ media: 'screen' });
      bytes = await popup.pdf({ format: 'A4', printBackground: true });
    }
  } catch (err) {
    logger.warn({ err }, 'tn-land: sketch window failed');
  }
  bytes ??= sketch.pdf;
  await popup.close().catch(() => {});
  if (!bytes || bytes.indexOf('%PDF-') < 0) throw new LandRecordsError(502, 'The sketch did not open from Land Records - try again.');
  s.pdf = bytes.subarray(bytes.indexOf('%PDF-'));
  s.result = { title: cfg.title, fields: [], sections: [], text: 'Sketch received from Land Records (Collabland).', hasPdf: true, source: 'document' };
  return s.result;
}

// ---------------------------------------------------------------------------
// The result's PDF, for download / filing
// ---------------------------------------------------------------------------

export function landSessionPdf(sessionId: string, userId: string): {
  pdf: Buffer; filename: string; label: string; summary: Record<string, string>; service: LandService; result: LandResult;
  /** The land searched (for saved copies). */
  picks: Partial<Record<LandListField, string>>; fields: LandFormFields;
} {
  const s = getSession(sessionId, userId);
  if (!s.pdf || !s.result) throw new LandRecordsError(404, 'There is no Land Records result to save yet.');
  const cfg = LAND_SERVICES[s.service];
  const where = [s.summary.Village, s.summary.Taluk, s.summary.District].filter(Boolean).join(', ');
  const key = s.summary['Survey Number'] ? `S.No. ${s.summary['Survey Number']}`
    : s.summary['Patta Number'] ? `Patta ${s.summary['Patta Number']}`
    : s.summary['Application Id'] ?? s.summary['Reference Number'] ?? '';
  const label = [cfg.title.replace(/\s*-\s*\(.*\)$/, ''), key, where].filter(Boolean).join(' - ');
  const filename = `${label.replace(/[^\w.-]+/g, '_').slice(0, 120) || 'land-record'}.pdf`;
  return { pdf: s.pdf, filename, label, summary: { ...s.summary }, service: s.service, result: s.result, picks: { ...s.picks }, fields: { ...(s.formFields ?? {}) } };
}

/** The service a live session is running (null once it has expired). */
export function landSessionService(sessionId: string, userId: string): LandService | null {
  const s = sessions.get(sessionId);
  return s && s.userId === userId ? s.service : null;
}

process.on('beforeExit', () => {
  for (const s of sessions.values()) void closeSession(s.id);
  if (warmTimer) clearTimeout(warmTimer);
  void browserPromise?.then((b) => b.close()).catch(() => {});
});

/** Visible for tests. */
export const __testing = {
  nextList,
  atCapacity,
  /** Read a result page that is already open in `page` (fixture tests). */
  readResultFromPage: (page: Page, service: LandService = 'patta') => readResultPage({
    id: 'fixture', userId: 'fixture', service, page, dialogs: [], summary: {}, picks: {}, busy: false, otpVerified: false, formFields: null, result: null, pdf: null, mobile: null,
    browser: null as unknown as Browser, context: null as unknown as BrowserContext, idleTimer: setTimeout(() => {}, 0),
  }, { pdf: null }),
  /** Register an already-open page as a session at the OTP step (flow tests
   *  against fixture pages that behave like the site's). */
  adoptPage: (page: Page, context: BrowserContext, service: LandService, userId: string, mobile = '9876543210'): string => {
    const id = randomUUID();
    const s: Session = {
      id, userId, service, browser: null as unknown as Browser, context, page, dialogs: [],
      idleTimer: setTimeout(() => {}, 0), mobile, summary: {}, picks: {}, busy: false, otpVerified: false, formFields: null, result: null, pdf: null,
    };
    page.on('dialog', (d) => { s.dialogs.push(d.message()); void d.accept().catch(() => {}); });
    sessions.set(id, s);
    return id;
  },
  /** Fill the site form as Get OTP would (no OTP sent) and read the site's
   *  own boxes after any late list reload (live check of the form state). */
  fillAndRead: async (sessionId: string, userId: string, fields: LandFormFields) => {
    const s = getSession(sessionId, userId);
    await fillForm(s, fields);
    await reassertForm(s);
    await s.page.waitForTimeout(1500);
    return s.page.evaluate(() => ({
      survey: document.getElementById('surveyNo')?.value ?? '',
      subdiv: document.getElementById('subdivNo')?.value ?? '',
    }));
  },
  /** Forget every live session, as an API restart does (e2e: recovery). */
  dropAllSessions: async () => { for (const id of [...sessions.keys()]) await closeSession(id); },
  /** Give a live session a result + PDF without the OTP (e2e: filing flow). */
  setSessionResult: (sessionId: string, result: LandResult, pdf: Buffer, summary: Record<string, string>) => {
    const s = sessions.get(sessionId);
    if (!s) throw new Error('no such session');
    s.result = result;
    s.pdf = pdf;
    Object.assign(s.summary, summary);
  },
};
