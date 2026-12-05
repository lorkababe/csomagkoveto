/* Csomagk\u00f6vet\u0151 \u2013 service worker
 * - App shell: stale-while-revalidate (gyors indul\u00e1s, h\u00e1tt\u00e9rben friss\u00fcl)
 * - QR-k\u00f6nyvt\u00e1r (CDN): cache-first
 * - Apps Script API: NEM ker\u00fcl cache-be (az app maga t\u00e1rolja az utols\u00f3 v\u00e1laszt)
 */
const VERSION = 'ck-v2.5.0';
const SHELL = [
  './',
  './index.html',
  './styles.css',
  './app.js',
  './pets.js',
  './manifest.json',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png'
];
const CDN = [
  'https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.js',
  'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js',
  'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js'
];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(VERSION);
    await cache.addAll(SHELL.map(u => new Request(u, { cache: 'reload' }))); // ne a böngésző régi HTTP-cache-éből
    // A CDN-f\u00e1jl hi\u00e1nya ne akassza meg a telep\u00edt\u00e9st
    await Promise.all(CDN.map(u => cache.add(new Request(u, { mode: 'cors' })).catch(() => {})));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    // a jegy-PDF-ek gyors\u00edt\u00f3t\u00e1r\u00e1t (ck-files-*) nem t\u00f6r\u00f6lj\u00fck verzi\u00f3v\u00e1lt\u00e1skor
    await Promise.all(keys.filter(k => k !== VERSION && !k.startsWith('ck-files') && !k.startsWith('ck-fonts')).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // API-h\u00edv\u00e1sok (script.google.com / googleusercontent.com) \u2013 mindig h\u00e1l\u00f3zat, nincs cache
  if (/(^|\.)script\.google(usercontent)?\.com$/.test(url.hostname) || url.hostname.endsWith('googleusercontent.com')) return;

  // Google Fonts (a st\u00edlusok bet\u0171i): cache-first, \u00edgy offline is megmaradnak
  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    event.respondWith(caches.open('ck-fonts-v1').then(c => c.match(req).then(hit => hit || fetch(req).then(res => {
      if (res && (res.ok || res.type === 'opaque')) c.put(req, res.clone());
      return res;
    }))));
    return;
  }

  // CDN: cache-first
  if (CDN.includes(req.url)) {
    event.respondWith(caches.match(req).then(hit => hit || fetch(req).then(res => {
      const copy = res.clone();
      caches.open(VERSION).then(c => c.put(req, copy));
      return res;
    })));
    return;
  }

  // Saj\u00e1t origin: stale-while-revalidate
  if (url.origin === self.location.origin) {
    event.respondWith((async () => {
      const cache = await caches.open(VERSION);
      const cached = await cache.match(req, { ignoreSearch: true });
      const network = fetch(req, { cache: 'no-cache' }).then(res => {
        if (res && res.ok) cache.put(req, res.clone());
        return res;
      }).catch(() => null);
      if (cached) { event.waitUntil(network); return cached; }
      const res = await network;
      if (res) return res;
      if (req.mode === 'navigate') return (await cache.match('./index.html')) || Response.error();
      return Response.error();
    })());
  }
});
