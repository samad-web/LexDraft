// Writes file.gz next to every text file in dist/ at maximum compression, so
// nginx (gzip_static on) sends the saved copy instead of compressing each
// request on the shared VPS. Run after `vite build` and seo/prerender.mjs.
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync, constants } from 'node:zlib';

const dist = process.argv[2] ?? fileURLToPath(new URL('../dist/', import.meta.url));
const TEXT = /\.(?:html|js|mjs|css|json|svg|xml|txt|webmanifest)$/;
const MIN_BYTES = 1024;

let files = 0;
let before = 0;
let after = 0;
function walk(dir) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) { walk(p); continue; }
    if (!TEXT.test(name)) continue;
    const raw = readFileSync(p);
    if (raw.length < MIN_BYTES) continue;
    const gz = gzipSync(raw, { level: constants.Z_BEST_COMPRESSION });
    if (gz.length >= raw.length) continue;
    writeFileSync(`${p}.gz`, gz);
    files++; before += raw.length; after += gz.length;
  }
}
walk(dist);
console.log(`precompressed ${files} files: ${(before / 1048576).toFixed(1)} MB -> ${(after / 1048576).toFixed(1)} MB gzip`);
