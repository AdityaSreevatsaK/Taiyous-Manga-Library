/* Offline shell only. No private media, authentication or remote providers.
   The production build stamps this script with an asset fingerprint, so each
   changed app version triggers browser service-worker installation. */
const SHELL_PREFIX = 'taiyou-manga-shell-v1-';
const SCOPE_URL = self.registration.scope;
const SCOPE = new URL(SCOPE_URL);
const APP_URL = SCOPE.href;
const OFFLINE_DOCUMENT = new URL('__offline_shell__.html', APP_URL).href;
const SAFE_ASSET = /\.(?:js|css)$/i;
/** Explicitly public, approved application artwork. Never cache arbitrary private images. */
const BRAND_SHELL_ASSETS = [
  'branding/sun-dark.webp', 'branding/sun-light.webp',
  'branding/favicon-transparent-dark.svg', 'branding/favicon-transparent-light.svg',
  'branding/taiyou-app-192.png', 'branding/taiyou-app-512.png',
  'manifest.webmanifest',
];

function scoped(url) {
  const target = new URL(url, SCOPE_URL);
  return target.origin === SCOPE.origin && target.pathname.startsWith(SCOPE.pathname) ? target.href : null;
}
async function shellCaches() {
  return (await caches.keys()).filter(name => name.startsWith(SHELL_PREFIX)).sort().reverse();
}
const SHELL_READY_URL = new URL('__shell_ready__', APP_URL).href;
/** Never serve assets or fallback HTML from an unverified in-progress release. */
async function readyShellCaches() {
  const complete = [];
  for (const name of await shellCaches()) {
    const cache = await caches.open(name);
    if (await cache.match(SHELL_READY_URL)) complete.push(name);
  }
  return complete;
}
async function activeShell() {
  const names = await readyShellCaches();
  return names.length ? caches.open(names[0]) : null;
}
// Preserve online protections for the offline HTML, allowing only the exact
// first-party inline module generated from the trusted release bundle.
async function secureOfflineDocument(html) {
  const hashes=[];
  // HTML ends a script at "</script" followed by whitespace, "/" or ">", and
  // ignores anything else before the closing ">". "</scripts>" is script text.
  for(const match of html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script(?:[\t\n\f\r \/][^>]*)?>/gi)){
    const text=match[1].replace(/\r\n?/g,'\n');
    if(!text.trim())continue;
    const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text)));
    hashes.push("'sha256-"+btoa(String.fromCharCode(...digest))+"'");
  }
  return new Response(html,{headers:{
    'Content-Type':'text/html; charset=utf-8',
    'X-Content-Type-Options':'nosniff',
    'X-Frame-Options':'DENY',
    'Referrer-Policy':'no-referrer',
    'Permissions-Policy':'camera=(), microphone=(), geolocation=()',
    'Content-Security-Policy':"default-src 'none'; base-uri 'none'; object-src 'none'; frame-ancestors 'none'; form-action 'none'; script-src 'self' "+hashes.join(' ')+"; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https://images.unsplash.com; connect-src 'self'; font-src 'self'"
  }});
}
async function installShell() {
  const response = await fetch(APP_URL, { cache: 'reload' });
  if (!response.ok) throw new Error('Cannot precache the application entry');
  const html = await response.clone().text();
  // The Vite production document contains hashed module JS and CSS URLs.
  const files = [...html.matchAll(/(?:src|href)=["']([^"']+\.(?:js|css))["']/g)]
    .map(match => scoped(match[1])).filter(Boolean);
  if (!files.length) throw new Error('No application assets found in the release document');
  // Avoid a same-millisecond collision deleting a previously verified release.
  let stamp = Date.now();
  let key = SHELL_PREFIX + String(stamp).padStart(13,'0');
  const existing = new Set(await caches.keys());
  while (existing.has(key)) {
    stamp++;
    key = SHELL_PREFIX + String(stamp).padStart(13,'0');
  }
  const cache = await caches.open(key);
  try {
    await cache.put(APP_URL, response);
    // An incomplete update cannot claim the new cache as usable.
    await cache.addAll([...files, ...BRAND_SHELL_ASSETS.map(asset => scoped(asset))]);
    // In Chromium's emulated cold-offline mode, cached HTML can load while
    // subresource requests still fail. Prepare a self-contained fall-back
    // using ONLY the two verified, first-party production assets.
    const source = new Map();
    for (const file of files) {
      const asset = await cache.match(file);
      if (!asset) throw new Error('Offline bundle asset missing');
      source.set(file, await asset.text());
    }
    let scripts = 0;
    let styles = 0;
    const offlineHtml = html
      .replace(/<script\b[^>]*\bsrc=["']([^"']+\.js)["'][^>]*>\s*<\/script(?:[\t\n\f\r \/][^>]*)?>/gi, (tag, path) => {
        const js = source.get(scoped(path));
        if (!js) return tag;
        scripts++;
        // Guard the surrounding HTML parser; source is the trusted Vite build.
        return '<script type="module">' + js.replace(/<\/script/gi, '<\\/script') + '</script>';
      })
      .replace(/<link\b[^>]*\bhref=["']([^"']+\.css)["'][^>]*>/gi, (tag, path) => {
        const css = source.get(scoped(path));
        if (!css) return tag;
        styles++;
        return '<style>' + css.replace(/<\/style/gi, '<\\/style') + '</style>';
      });
    if (scripts < 1 || styles < 1) throw new Error('Could not prepare self-contained offline document');
    await cache.put(OFFLINE_DOCUMENT, await secureOfflineDocument(offlineHtml));
    await cache.put(SHELL_READY_URL, new Response('ready'));
  } catch (error) {
    await caches.delete(key);
    throw error;
  }
  await self.skipWaiting();
}
self.addEventListener('install', event => { event.waitUntil(installShell()); });
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    // Preserve two verified releases, never an incomplete stage. Never touch manga downloads.
    const complete = await readyShellCaches();
    const valid = new Set(complete);
    for (const name of await shellCaches()) if (!valid.has(name)) await caches.delete(name);
    for (const name of complete.slice(2)) await caches.delete(name);
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== SCOPE.origin ||
    !url.pathname.startsWith(SCOPE.pathname)) return;
  // Authentication redirects and private JSON must never be intercepted, cached or replaced by offline HTML.
  if (url.pathname.startsWith('/api/') || url.pathname.endsWith('/sw.js') || url.pathname.includes('/__offline_manga__/')) return;
  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const network = await fetch(request);
        if (network.ok) return network;
      } catch { /* Offline navigation falls back to last verified build. */ }
      const cache = await activeShell();
      const fallback = await cache?.match(OFFLINE_DOCUMENT) || await cache?.match(APP_URL);
      if(fallback&&!fallback.headers.has('Content-Security-Policy'))return secureOfflineDocument(await fallback.text());
      return fallback || new Response('Offline application shell unavailable', { status: 503 });
    })());
    return;
  }
  if (SAFE_ASSET.test(url.pathname) || BRAND_SHELL_ASSETS.some(asset => scoped(asset) === url.href)) {
    event.respondWith((async () => {
      for (const name of await readyShellCaches()) {
        const cached = await (await caches.open(name)).match(request);
        if (cached) return cached;
      }
      return fetch(request);
    })());
  }
});
