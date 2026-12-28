self.addEventListener('install', event => event.waitUntil(self.skipWaiting()));
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));
self.addEventListener('push', event => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch {}
  event.waitUntil(self.registration.showNotification(data.title || '🏆 Neuer Sieg', {
    body: data.body || 'Ein neuer Sieg wurde eingetragen.',
    tag: data.tag || 'match-win',
    data: {url: new URL('./', self.registration.scope).href}
  }));
});
self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil((async () => {
    const url = new URL('./', self.registration.scope).href;
    const clients = await self.clients.matchAll({type:'window',includeUncontrolled:true});
    const client = clients.find(c=>c.url.startsWith(self.registration.scope));
    if(client) return client.focus();
    return self.clients.openWindow(url);
  })());
});
