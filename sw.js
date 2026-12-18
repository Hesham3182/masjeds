/* masjeds — shell cache-first: بيفتح فورًا من الكاش، والتحديث في الخلفية، ومن غير أي انتظار للشبكة قبل الرسم */
const CACHE = 'masjeds-shell-v3';
const SHELL = './index.html';
const REFRESH_TIMEOUT = 8000;
const NET_TIMEOUT = 12000;

function timed(p, ms) {
  return Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);
}
function scopePath() { try { return new URL(self.registration.scope).pathname; } catch (e) { return '/'; } }
function validHtml(t) {
  if (!t || typeof t !== 'string') return false;
  if (t.length < 1000) return false;
  if (!/<\/html>\s*$/i.test(t)) return false;
  if (t.indexOf('<body') === -1) return false;
  return true;
}
function htmlRes(body) {
  return new Response(body, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });
}
async function readShell(cache) {
  try {
    const hit = await cache.match(SHELL);
    if (!hit) return null;
    const t = await hit.clone().text();
    if (!validHtml(t)) return null;
    return htmlRes(t);
  } catch (e) { return null; }
}
async function store(cache, text) {
  try { if (validHtml(text)) { await cache.put(SHELL, htmlRes(text)); return true; } } catch (e) { }
  return false;
}

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    try { await self.skipWaiting(); } catch (e) { }
    const cache = await caches.open(CACHE);
    let text = null;
    try {
      const r = await timed(fetch(SHELL + '?_sw=' + Date.now(), { cache: 'reload' }), NET_TIMEOUT);
      if (r && r.ok) text = await r.text();
    } catch (e) { }
    if (!text) {
      try {
        const keys = await caches.keys();
        for (const k of keys) {
          if (k === CACHE) continue;
          const c = await caches.open(k);
          const hit = (await c.match(SHELL)) || (await c.match('./'));
          if (hit) { const t = await hit.text(); if (validHtml(t)) { text = t; break; } }
        }
      } catch (e) { }
    }
    if (text) await store(cache, text);
  })());
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    try {
      const keys = await caches.keys();
      await Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)));
    } catch (e) { }
    try { await self.clients.claim(); } catch (e) { }
  })());
});

const OFFLINE_PAGE = '<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="utf-8">' +
  '<meta name="viewport" content="width=device-width,initial-scale=1"><title>مفيش اتصال</title>' +
  '<style>body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;' +
  'font-family:Cairo,system-ui,sans-serif;background:linear-gradient(160deg,#102633,#126b56);color:#fff;text-align:center;padding:24px}' +
  'div{max-width:320px}h1{font-size:19px;margin:0 0 8px}p{font-size:13.5px;line-height:1.9;opacity:.85;margin:0 0 18px}' +
  'a{display:inline-block;background:#d5b36b;color:#102633;text-decoration:none;font-weight:800;font-size:14px;' +
  'padding:11px 26px;border-radius:12px}</style></head><body><div><h1>مفيش اتصال 📡</h1>' +
  '<p>التطبيق محتاج يفتح مرة واحدة والنت شغال عشان يحفظ نسخة على جهازك.</p>' +
  '<a href="./index.html">إعادة المحاولة</a></div></body></html>';

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  let url;
  try { url = new URL(req.url); } catch (err) { return; }
  if (url.origin !== self.location.origin) return;
  if (url.searchParams.get('nosw') === '1') return;
  const base = scopePath();
  const bare = base.replace(/\/$/, '');
  const isNav = req.mode === 'navigate';
  const isShell = url.pathname === base || url.pathname === base + 'index.html' ||
                  url.pathname === bare || url.pathname === bare + '/index.html';
  if (!isNav && !isShell) return;

  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const shell = await readShell(cache);
    if (shell) {
      e.waitUntil((async () => {
        try {
          const fresh = await timed(fetch(SHELL + '?_sw=' + Date.now(), { cache: 'no-store' }), REFRESH_TIMEOUT);
          if (fresh && fresh.ok) await store(cache, await fresh.text());
        } catch (err) { }
      })());
      return shell;
    }
    try {
      const fresh = await timed(fetch(req), NET_TIMEOUT);
      if (fresh && fresh.ok) {
        try { const t = await fresh.clone().text(); await store(cache, t); } catch (err) { }
        return fresh;
      }
      return new Response(OFFLINE_PAGE, { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8' } });
    } catch (err) {
      return new Response(OFFLINE_PAGE, { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8' } });
    }
  })());
});

self.addEventListener('message', (e) => {
  try { if (e.data && e.data.type === 'SKIP_WAITING') self.skipWaiting(); } catch (err) { }
});
