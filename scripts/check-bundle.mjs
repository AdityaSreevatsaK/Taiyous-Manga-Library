import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

const root = 'dist/assets';
const assets = readdirSync(root).filter(name => /\.(?:js|css)$/.test(name));
const isJournal = name => /^(?:MangaJournal|journalXlsx|JournalBackup)-[A-Za-z0-9_-]+\.(?:js|css)$/.test(name);
const budgets = [
  // The 21 November Manga Master workspace adds private usage tracking,
  // per-title analytics and protected catalogue administration. Its components
  // are now loaded on demand; only the reader tracker ships on the home route.
  // These are aggregate all-route budgets, not the first-load transfer weight.
  // 21 Nov measured before route splitting: 352.1 KiB JS and 156.1 KiB CSS,
  // 27.6 KiB gzipped CSS. Retain a small bounded regression allowance.
  { extension: '.js', limit: 365 * 1024 },
  // Rolling day/month labels add under 0.25 KiB of compressed CSS to the
  // measured 29 KiB baseline. Keep the limit tightly bounded.
  // Scroll spine (#88): measured 165.3 KiB CSS / 29.3 KiB gzip,
  // versus 162.5 / 28.8 KiB on master. Allow only this CSS growth;
  // all JS and lazy Journal budgets stay unchanged.
  { extension: '.css', limit: 166 * 1024, gzipLimit: 29.5 * 1024 },
  // Measured db178bd: Journal JS 24.78 kB (gzip 8.11 kB), CSS 1.89 kB
  // (gzip 0.74 kB). Aggregate 382.1/164.1 KiB; separate only the named
  // lazy-loaded route, retaining the prior budgets for every other asset.
  // Guided multi-worksheet import measured 48.6 KiB (16.7 KiB gzip).
  // Add 1 KiB only to the lazy Journal route; keep transfer and core limits.
  // Grouped conflict comparison measured 51.9 KiB JS (17.6 KiB gzip)
  // and 2.7 KiB CSS (0.9 KiB gzip) at 403f071. Only the lazy Journal
  // allowance changes; retain core and compressed CSS budgets.
  { extension: '.js', limit: 52.5 * 1024, gzipLimit: 18 * 1024, journal: true },
  { extension: '.css', limit: 2.8 * 1024, gzipLimit: 1 * 1024, journal: true },
];
for (const { extension, limit, gzipLimit, journal = false } of budgets) {
  const files = assets.filter(name => name.endsWith(extension) && isJournal(name) === journal);
  const bytes = files.reduce((sum, file) => sum + statSync(join(root, file)).size, 0);
  const kb = (bytes / 1024).toFixed(1);
  console.log(`${journal?'Journal':'Core'} ${extension} total: ${kb} KiB (budget ${limit / 1024} KiB)`);
  if (gzipLimit) {
    const compressed = files.reduce((sum, file) =>
      sum + gzipSync(readFileSync(join(root,file))).byteLength, 0);
    console.log(`${journal?'Journal':'Core'} ${extension} gzip total: ${(compressed / 1024).toFixed(1)} KiB (budget ${gzipLimit / 1024} KiB)`);
    if (compressed > gzipLimit) {
      console.error('Compressed asset exceeds the network transfer budget');
      process.exitCode = 1;
    }
  }
  if (!files.length || bytes > limit) {
    console.error(`Production ${extension} bundle is missing or exceeds the documented budget`);
    process.exitCode = 1;
  }
}

const worker = readFileSync('dist/sw.js', 'utf8');
if (!/\/\* Taiyou offline shell release: [a-f0-9]{24} \*\//.test(worker)) {
  console.error('Service worker is not fingerprinted for this release; offline updates may remain stale');
  process.exitCode = 1;
}
