import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

const root = 'dist/assets';
const assets = readdirSync(root).filter(name => /\.(?:js|css)$/.test(name));
// Lazy routes with their own budgets. Any other asset, including a renamed lazy
// chunk, counts as Core; a group left without files fails the check.
const lazyGroups = [
  ['Journal', /^(?:MangaJournal|journalXlsx|JournalBackup)-[A-Za-z0-9_-]+\.(?:js|css)$/],
  ['Master', /^MangaMasterControls-[A-Za-z0-9_-]+\.(?:js|css)$/],
];
const groupOf = name => lazyGroups.find(([, pattern]) => pattern.test(name))?.[0] ?? 'Core';
const budgets = [
  // The 21 November Manga Master workspace adds private usage tracking,
  // per-title analytics and protected catalogue administration. Its components
  // are now loaded on demand; only the reader tracker ships on the home route.
  // 21 Nov measured before route splitting: 352.1 KiB JS and 156.1 KiB CSS,
  // 27.6 KiB gzipped CSS. Retain a small bounded regression allowance.
  // 22 Dec (1339b5f) measured 364.5 of 365 KiB JS, of which 29.9 KiB was the
  // lazy Master chunk. Core is now what the home route loads: 334.6 KiB JS.
  // The former 365 KiB JS, 166 KiB CSS and 29.5 KiB CSS gzip limits are divided
  // between Core and Master, which added no allowance.
  // The collection manager then moved from Core to Master: Core 330.0 KiB,
  // Master 34.7 KiB, leaving under 0.2 KiB spare in each.
  // 23 Dec: the owner approved 375 KiB combined JS, up from 365. Core returns to
  // its limit from before that move; Master gets the rest.
  { group: 'Core', extension: '.js', limit: 335 * 1024 },
  // Rolling day/month labels add under 0.25 KiB of compressed CSS to the
  // measured 29 KiB baseline. Keep the limit tightly bounded.
  // Scroll spine (#88): measured 165.3 KiB CSS / 29.3 KiB gzip,
  // versus 162.5 / 28.8 KiB on master. Allow only this CSS growth;
  // all JS and lazy Journal budgets stay unchanged.
  // 22 Dec without Master: 149.6 KiB CSS / 26.3 KiB gzip.
  { group: 'Core', extension: '.css', limit: 151.6 * 1024, gzipLimit: 26.8 * 1024 },
  // 22 Dec, with the collection manager: Master JS 34.7 KiB (9.5 KiB gzip),
  // CSS 14.1 KiB (2.6 KiB gzip). The JS gzip limit keeps that measured ratio at
  // the 40 KiB raw limit (9.5 / 34.7 * 40 = 10.95), so gzip does not bind first.
  { group: 'Master', extension: '.js', limit: 40 * 1024, gzipLimit: 11 * 1024 },
  { group: 'Master', extension: '.css', limit: 14.4 * 1024, gzipLimit: 2.7 * 1024 },
  // Measured db178bd: Journal JS 24.78 kB (gzip 8.11 kB), CSS 1.89 kB
  // (gzip 0.74 kB). Aggregate 382.1/164.1 KiB; separate only the named
  // lazy-loaded route, retaining the prior budgets for every other asset.
  // Guided multi-worksheet import measured 48.6 KiB (16.7 KiB gzip).
  // Add 1 KiB only to the lazy Journal route; keep transfer and core limits.
  // Grouped conflict comparison measured 51.9 KiB JS (17.6 KiB gzip)
  // and 2.7 KiB CSS (0.9 KiB gzip) at 403f071. Only the lazy Journal
  // allowance changes; retain core and compressed CSS budgets.
  { group: 'Journal', extension: '.js', limit: 52.5 * 1024, gzipLimit: 18 * 1024 },
  { group: 'Journal', extension: '.css', limit: 2.8 * 1024, gzipLimit: 1 * 1024 },
];
for (const { group, extension, limit, gzipLimit } of budgets) {
  const files = assets.filter(name => name.endsWith(extension) && groupOf(name) === group);
  const bytes = files.reduce((sum, file) => sum + statSync(join(root, file)).size, 0);
  const kb = (bytes / 1024).toFixed(1);
  console.log(`${group} ${extension} total: ${kb} KiB (budget ${limit / 1024} KiB)`);
  if (gzipLimit) {
    const compressed = files.reduce((sum, file) =>
      sum + gzipSync(readFileSync(join(root,file))).byteLength, 0);
    console.log(`${group} ${extension} gzip total: ${(compressed / 1024).toFixed(1)} KiB (budget ${gzipLimit / 1024} KiB)`);
    if (compressed > gzipLimit) {
      console.error('Compressed asset exceeds the network transfer budget');
      process.exitCode = 1;
    }
  }
  if (!files.length || bytes > limit) {
    console.error(`Production ${group} ${extension} bundle is missing or exceeds the documented budget`);
    process.exitCode = 1;
  }
}

const worker = readFileSync('dist/sw.js', 'utf8');
if (!/\/\* Taiyou offline shell release: [a-f0-9]{24} \*\//.test(worker)) {
  console.error('Service worker is not fingerprinted for this release; offline updates may remain stale');
  process.exitCode = 1;
}
