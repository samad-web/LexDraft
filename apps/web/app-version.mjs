// court-mode-app-install: the build writes dist/app-version.json, the list of
// files that make up this version of the app. The website's service worker
// precaches them; the Android app downloads them to update itself.
import { createHash } from 'node:crypto';
import { readdirSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';

/** The landing hero's clips and pictures: decoration, fetched from the network
 *  when needed. Not worth a place in every phone's offline copy. Same for the
 *  Terms + Privacy PDF (the apps open it from the live site). */
const ONLINE_ONLY = /(^|\/)hero-clock-[\w-]+\.(mp4|webp)$|^legal\/[^/]+\.pdf$/;

/** Files to ship, sorted, without source maps, text files or online-only extras. The version is a
 *  hash of the file names (hashed names change with content); builtAt orders
 *  versions so the app never "updates" to an older one. */
export function appVersionManifest(fileNames, builtAt = new Date().toISOString()) {
  const files = [...new Set(fileNames)].filter((f) => !/\.(map|txt)$/.test(f) && !ONLINE_ONLY.test(f)).sort();
  const version = createHash('sha256').update(files.join('\n')).digest('hex').slice(0, 12);
  return { version, builtAt, files };
}

function listFiles(dir, base = dir) {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    return statSync(full).isDirectory() ? listFiles(full, base) : [path.relative(base, full).split(path.sep).join('/')];
  });
}

/** Vite plugin: writes app-version.json (bundle + public files) next to index.html,
 *  after every file (index.html included) has been written. */
export function appVersion() {
  let publicDir = '';
  return {
    name: 'difai-app-version',
    configResolved(config) { publicDir = config.publicDir; },
    writeBundle(options, bundle) {
      const publicFiles = publicDir ? listFiles(publicDir) : [];
      const manifest = appVersionManifest([...Object.keys(bundle), ...publicFiles]);
      writeFileSync(path.join(options.dir, 'app-version.json'), JSON.stringify(manifest));
    },
  };
}
