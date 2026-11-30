// IndexNow: tell Bing (and the engines that share IndexNow, which ChatGPT
// search draws on via Bing) that the public pages changed. Run once after a
// web deploy: `node apps/web/seo/indexnow.mjs`. The key is public by design;
// its file public/<key>.txt proves we own the host. Never fails a deploy:
// problems are printed and the exit code stays 0.
import { ORIGIN } from './render.mjs';

export const INDEXNOW_KEY = 'ed244d33e7c1e449bb3636501c1124ed';
const ENDPOINT = 'https://api.indexnow.org/indexnow';

/** Request body for the given URLs (pure, for tests). */
export function indexNowBody(urls) {
  return {
    host: new URL(ORIGIN).host,
    key: INDEXNOW_KEY,
    keyLocation: `${ORIGIN}/${INDEXNOW_KEY}.txt`,
    urlList: urls.filter((u) => u.startsWith(`${ORIGIN}/`)),
  };
}

async function main() {
  try {
    const xml = await (await fetch(`${ORIGIN}/sitemap.xml`)).text();
    const urls = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
    if (!urls.length) return console.warn('indexnow: sitemap has no URLs, nothing sent');
    const res = await fetch(ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
      body: JSON.stringify(indexNowBody(urls)),
    });
    // 200 = accepted, 202 = accepted, key check pending.
    console.log(`indexnow: ${urls.length} URLs -> HTTP ${res.status}`);
  } catch (err) {
    console.warn(`indexnow: not sent (${err.message})`);
  }
}

// Run only from the command line, not when a test imports this file.
if (process.argv[1]?.endsWith('indexnow.mjs')) main();
