// Keeps the phone page itself on the phone, so it opens with no signal (Work 015 P2; DEC-0287 rule 3).
// The kept copy first, always (DEC-0548 rule 4): the page opens from the phone at once, signal or none, and a fresh copy
// is fetched behind it for the next open. A page not kept yet comes from the network. Only this site's own files are
// kept; the relay (Google) and captures are never cached here.
const KEEP = 'waterline-phone-8';
// The scanner's libraries (slice SP), pinned by version so a kept copy never goes stale: kept apart from the page's
// own files, fetched with CORS so a failure is never kept, and served from the phone once kept.
const LIBS = 'waterline-libs-1';
const LIB_URLS = ['https://cdn.jsdelivr.net/npm/jscanify@1.4.3/src/jscanify.js', 'https://cdn.jsdelivr.net/npm/jscanify@1.4.3/src/opencv.js', 'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js',
  // The photo editor's (DEC-0467 rule 3), the same way.
  'https://cdn.jsdelivr.net/npm/fabric@4.2.0/dist/fabric.min.js', 'https://cdn.jsdelivr.net/npm/tui-code-snippet@1.5.2/dist/tui-code-snippet.min.js', 'https://cdn.jsdelivr.net/npm/tui-image-editor@3.15.3/dist/tui-image-editor.min.js'];
const FILES = ['./', 'index.html', 'shapes.js', 'manifest.webmanifest', 'push/icon-192.png', 'push/icon-512.png', 'waterline-logo.png',
  // The wallpaper (DEC-0410), one copy per ground.
  'wallpaper-light.webp', 'wallpaper-night.webp', 'wallpaper-chat-light.webp'].concat(
  // The safety signs (S5; DEC-0342), kept for no signal: a check is often started in a plant room.
  ['M003', 'M004', 'M008', 'M009', 'M014', 'M015', 'M016', 'M018', 'M026', 'W008', 'W012', 'W017'].map(c => 'signs/ISO_7010_' + c + '.svg'));
self.addEventListener('install', e => { e.waitUntil(caches.open(KEEP).then(c => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== KEEP && k !== LIBS && k !== 'waterline-settings').map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method === 'GET' && LIB_URLS.indexOf(u.href) >= 0) {
    e.respondWith(caches.open(LIBS).then(c => c.match(u.href).then(hit => hit || fetch(u.href, { mode: 'cors' }).then(r => { if (r.ok) c.put(u.href, r.clone()); return r; }))));
    return;
  }
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  // Kept under its address without the query (?job=, ?flush=, ?relay=), so one copy of the page serves every link.
  const key = u.search ? new Request(u.origin + u.pathname) : e.request;
  const net = fetch(e.request).then(r => { if (r.ok) { const c = r.clone(); return caches.open(KEEP).then(k => k.put(key, c)).then(() => r, () => r); } return r; });
  e.waitUntil(net.catch(() => {}));
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(hit => hit || net.catch(() => caches.match('index.html'))));
});
// Alerts (DEC-0344): shown when one arrives with the app closed; a tap opens the app, or brings it forward if it is open.
// The badge is the Waterline mark, white on clear, as the alerts test's (Android draws it from its shape only).
// The phone's quiet hours, as Settings keeps them for this handler. A span that crosses midnight (22:00 to 07:00) is read so.
function quietNow() {
  return caches.open('waterline-settings').then(c => c.match('quiet')).then(r => r ? r.json() : null).then(q => {
    if (!q || !q.on) return false;
    const t = new Date(), m = t.getHours() * 60 + t.getMinutes(), at = s => +s.slice(0, 2) * 60 + +s.slice(3, 5), f = at(q.from), u = at(q.to);
    return f <= u ? (m >= f && m < u) : (m >= f || m < u);
  }).catch(() => false);
}
self.addEventListener('push', e => {
  let d = {}; try { d = e.data ? e.data.json() : {}; } catch (x) {}
  const n = d.notification || {};
  // Quiet out of hours (Settings): the alert still comes, without sound or vibration. A tap left running is never
  // quiet (DEC-0374 rule 8): the relay marks it loud.
  const loud = !!(d.data && d.data.loud);
  // A tag (a tap left running) is one alert that replaces itself and buzzes again, staying until it is dealt with; a loud
  // alert asks for its own buzz rather than leaving it to the phone's setting (John, 12 Nov 2026: "i dont recall any buzzing").
  const tag = d.data && d.data.tag;
  e.waitUntil(quietNow().then(silent => self.registration.showNotification(n.title || 'Waterline', Object.assign({
    body: n.body || '', icon: 'push/icon-192.png', badge: 'badge-96.png', silent: silent && !loud, data: {link: (d.data && d.data.link) || (d.fcmOptions && d.fcmOptions.link) || './'}
  }, loud ? {vibrate: [400, 200, 400, 200, 400], requireInteraction: true} : {}, tag ? {tag: tag, renotify: true} : {}))));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const link = new URL((e.notification.data && e.notification.data.link) || './', self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({type: 'window', includeUncontrolled: true}).then(ws => {
    // An open page is brought forward and told which job the alert is about (DEC-0359 rule 1).
    for (const w of ws) if (w.url.split('?')[0].split('#')[0] === link.split('?')[0].split('#')[0] && 'focus' in w) { w.postMessage({open: link}); return w.focus(); }
    return self.clients.openWindow(link);
  }));
});
