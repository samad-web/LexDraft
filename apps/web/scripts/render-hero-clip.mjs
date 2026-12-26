// Records the landing hero's 3D clock (src/lib/frozen-second.ts) into the clips
// and pictures LandingArt shows, in src/assets/hero. Run it by hand after
// changing the scene; needs Chrome and ffmpeg on this computer:
//   node scripts/render-hero-clip.mjs
// Each frame spans 3 x 2.5 clock radii with the clock in the middle; the
// .lx-art rules in globals.css rely on that.
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { createServer } from 'vite';

const root = fileURLToPath(new URL('..', import.meta.url));
const out = `${root}src/assets/hero/`;
const FPS = 60, SECONDS = 16, FROZEN_AT = 7.5; // as in lib/frozen-second-timeline.ts
const GROUND = { light: '#fafafa', dark: '#0a0a0a' }; // the page's --bg-base
// `draft`: size of the paper; bigger on phones so its words stay readable.
const SIZES = { phone: { width: 840, height: 700, draft: 1.4, crf: 30 }, wide: { width: 1260, height: 1050, draft: 1, crf: 29 } };

const ffmpeg = (args) => spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-c:v', 'png', '-framerate', String(FPS), '-i', '-', ...args], { stdio: ['pipe', 'inherit', 'inherit'] });

// A page with only the serif, so the app itself does not run beside the scene.
const PAGE = '<!doctype html><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Source+Serif+4:opsz,wght@8..60,400..700"><p>';
const vite = await createServer({
  root, configFile: false, logLevel: 'error', server: { port: 0, host: '127.0.0.1', hmr: false }, optimizeDeps: { entries: [], include: ['three', 'react', 'react/jsx-dev-runtime'] },
  resolve: { alias: { '@': `${root}src` } },
  plugins: [{ name: 'clip-page', configureServer: (s) => void s.middlewares.use('/clip', (_, res) => { res.setHeader('Content-Type', 'text/html'); res.end(PAGE); }) }],
});
await vite.listen();
const url = `${vite.resolvedUrls.local[0]}clip`;
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });

async function record(size, theme) {
  const { width, height, draft, crf } = SIZES[size];
  const page = await browser.newPage();
  await page.goto(url, { waitUntil: 'load' });
  await page.evaluate(async ({ width, height, draft, dark, ground }) => {
    const fonts = await Promise.all(['600 40px "Source Serif 4"', '700 40px "Source Serif 4"'].map((f) => document.fonts.load(f)));
    if (fonts.some((f) => !f.length)) throw new Error('Source Serif 4 did not load');
    const { createFrozenSecond } = await import('/src/lib/frozen-second.ts');
    const gl = document.createElement('canvas'), flat = document.createElement('canvas');
    flat.width = width;
    flat.height = height;
    const ctx = flat.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    const stage = createFrozenSecond(gl);
    stage.setTheme(dark);
    stage.layout({ width, height, cx: width / 2, cy: height / 2, radius: width / 3, draft }, 2);
    window.frame = (t) => {
      stage.render(t);
      ctx.fillStyle = ground;
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(gl, 0, 0, width, height);
      return flat.toDataURL('image/png').slice(22);
    };
  }, { width, height, draft, dark: theme === 'dark', ground: GROUND[theme] });

  const shot = async (t) => Buffer.from(await page.evaluate((x) => window.frame(x), t), 'base64');
  const name = `${out}hero-clock-${size}-${theme}`;
  const save = async (args, frames) => {
    const f = ffmpeg(args);
    for (const t of frames) if (!f.stdin.write(await shot(t))) await once(f.stdin, 'drain');
    f.stdin.end();
    const [code] = await once(f, 'close');
    if (code) throw new Error(`ffmpeg failed for ${name}`);
  };
  const still = ['-frames:v', '1', '-c:v', 'libwebp', '-quality', '82', '-compression_level', '6'];
  await save([...still, `${name}-start.webp`], [0]);
  await save([...still, `${name}-frozen.webp`], [FROZEN_AT]);
  // u and v at 128: pure greys, whatever colour matrix a phone decodes with.
  await save([
    '-vf', 'scale=out_range=tv:out_color_matrix=bt709,format=yuv420p,lutyuv=u=128:v=128', '-c:v', 'libx264', '-preset', 'veryslow', '-aq-mode', '3', '-crf', String(crf),
    '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv', '-movflags', '+faststart', '-an', `${name}.mp4`,
  ], Array.from({ length: FPS * SECONDS }, (_, i) => i / FPS));
  await page.close();
  console.log(`${size} ${theme} done`);
}

try {
  await Promise.all(Object.keys(SIZES).flatMap((s) => Object.keys(GROUND).map((t) => record(s, t))));
} finally {
  await browser.close();
  await vite.close();
}
