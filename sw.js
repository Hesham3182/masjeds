/* نسخة جديدة: بيفتح من الكاش فورًا، والتحديث في الخلفية، وبياخد النسخة المحفوظة القديمة لو الشبكة فشلت */
const CACHE = 'masjeds-shell-v1';
const SHELL = './index.html';
const REFRESH_TIMEOUT = 5000;

function timed(p, ms) {
    return Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);
}
function scopePath() { try { return new URL(self.registration.scope).pathname; } catch (e) { return '/'; } }
async function completeShell(res) {
    try {
        if (!res || !res.ok) return null;
        const t = await res.clone().text();
        if (!t || t.length < 500000 || t.trimEnd().slice(-7) !== '</html>') return null;
        return t;
    } catch (err) { return null; }
}
function htmlRes(body) { return new Response(body, { headers: { 'Content-Type': 'text/html; charset=utf-8' } }); }

self.addEventListener('install', (e) => {
    e.waitUntil((async () => {
        const cache = await caches.open(CACHE);
        let body = null;
        try {
            const r = await timed(fetch(SHELL, { cache: 'reload' }), 8000);
            body = await completeShell(r);
        } catch (err) { }
        if (!body) {
            try {
                const keys = await caches.keys();
                for (const k of keys) {
                    if (k === CACHE) continue;
                    const c = await caches.open(k);
                    const hit = (await c.match(SHELL)) || (await c.match('./'));
                    if (hit) { const t = await completeShell(hit); if (t) { body = t; break; } }
                }
            } catch (err) { }
        }
        if (body) { try { await cache.put(SHELL, htmlRes(body)); } catch (err) { } }
        try { await self.skipWaiting(); } catch (err) { }
    })());
});

self.addEventListener('activate', (e) => {
    e.waitUntil((async () => {
        try {
            const keys = await caches.keys();
            await Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)));
        } catch (err) { }
        try { await self.clients.claim(); } catch (err) { }
    })());
});

async function readShell(cache) {
    try {
        const hit = await cache.match(SHELL);
        if (!hit) return null;
        const t = await hit.clone().text();
        if (!t || t.length < 500000 || t.trimEnd().slice(-7) !== '</html>') return null;
        return htmlRes(t);
    } catch (err) { return null; }
}

const OFFLINE_PAGE = '<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>مفيش اتصال</title><body style="margin:0;font-family:system-ui,sans-serif;background:#0f2a3d;color:#fff;text-align:center;padding:56px 24px"><div style="font-size:44px">📡</div><h2 style="margin:16px 0 10px;font-size:20px">مفيش اتصال بالإنترنت</h2><p style="opacity:.8;line-height:1.9;font-size:14px;margin:0 auto;max-width:320px">اتأكد من الشبكة وجرّب تاني.</p><button onclick="location.reload()" style="margin-top:22px;padding:13px 26px;border:0;border-radius:14px;background:#047857;color:#fff;font-weight:800;font-size:15px">إعادة المحاولة</button></body></html>';

self.addEventListener('fetch', (e) => {
    const req = e.request;
    if (req.method !== 'GET') return;
    let url;
    try { url = new URL(req.url); } catch (err) { return; }
    if (url.origin !== self.location.origin) return;
    if (url.searchParams.get('nosw') === '1') return;
    const base = scopePath();
    const isNav = req.mode === 'navigate';
    const isShell = url.pathname === base || url.pathname === base + 'index.html' || url.pathname === base.replace(/\/$/, '') || url.pathname === base.replace(/\/$/, '') + '/index.html';
    if (!isNav && !isShell) return;

    e.respondWith((async () => {
        const cache = await caches.open(CACHE);
        const shell = await readShell(cache);
        if (shell) {
            e.waitUntil((async () => {
                try {
                    const fresh = await timed(fetch(SHELL, { cache: 'no-store' }), REFRESH_TIMEOUT);
                    const t = await completeShell(fresh);
                    if (t) await cache.put(SHELL, htmlRes(t));
                } catch (err) { }
            })());
            return shell;
        }
        try {
            const fresh = await timed(fetch(req), 12000);
            if (fresh && fresh.ok) { try { const t = await completeShell(fresh); if (t) await cache.put(SHELL, htmlRes(t)); } catch (err) { } }
            return fresh;
        } catch (err) {
            return new Response(OFFLINE_PAGE, { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8' } });
        }
    })());
});
