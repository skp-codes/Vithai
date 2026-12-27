// Shows Vithai's buy and sell alerts. It doesn't cache anything, so the app always loads the latest version.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('push', (e) => e.waitUntil((async () => {
  let list = [];
  try { const r = await fetch('/api/signals/alert', { credentials: 'same-origin' }); if (r.ok) list = (await r.json()).alerts; } catch { /* offline or signed out */ }
  if (!list.length) list = [{ id: 'vithai', title: 'New Vithai alert', body: 'Open Vithai to see your Chartink signals.' }];
  // The tag stops the same alert showing twice
  await Promise.all(list.map((a) => self.registration.showNotification(a.title, { body: a.body, tag: a.id, icon: '/icons/icon-192.png', badge: '/icons/icon-192.png' })));
})()));
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil((async () => {
    const open = (await self.clients.matchAll({ type: 'window', includeUncontrolled: true }))[0];
    if (open) { await open.focus(); open.postMessage('open-signals'); } else await self.clients.openWindow('/#/signals');
  })());
});
