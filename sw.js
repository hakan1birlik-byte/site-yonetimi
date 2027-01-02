// Yalnızca uygulama dosyalarını saklar. Veri istekleri asla saklanmaz.
const AD = 'site-v1'
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(l => Promise.all(l.filter(k => k !== AD).map(k => caches.delete(k)))).then(() => self.clients.claim())))
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url)
  if (e.request.method !== 'GET' || u.origin !== location.origin) return
  if (e.request.mode === 'navigate') return e.respondWith(fetch(e.request).then(r => { const k = r.clone(); caches.open(AD).then(c => c.put('./', k)); return r }).catch(() => caches.match('./')))
  if (!u.pathname.includes('/assets/')) return
  e.respondWith(caches.match(e.request).then(r => r ?? fetch(e.request).then(y => { if (y.ok) { const k = y.clone(); caches.open(AD).then(c => c.put(e.request, k)) } return y })))
})
// Telefon bildirimi
self.addEventListener('push', e => {
  let d = {}; try { d = e.data.json() } catch { /* boş bildirim */ }
  e.waitUntil(Promise.all([
    self.registration.showNotification(d.b || 'Yeni bildirim', { body: d.m || '', icon: 'simge-192.png', badge: 'simge-192.png', tag: d.i, lang: 'tr', data: { y: d.y || '/' } }),
    self.clients.matchAll({ type: 'window' }).then(l => l.forEach(c => c.postMessage('bildirim'))),
  ]))
})
self.addEventListener('notificationclick', e => {
  e.notification.close(); const yol = String(e.notification.data?.y ?? '/'), hedef = self.registration.scope + '#' + (yol.startsWith('/') ? yol : '/')
  e.waitUntil(self.clients.matchAll({ type: 'window' }).then(async l => { const c = l[0]; if (!c) return self.clients.openWindow(hedef); await c.focus(); c.postMessage({ git: hedef.split('#')[1] }) }))
})
