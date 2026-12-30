// The app once stood at this address with a worker that answers for the whole site from what it kept. The app is in app/
// now and has its own; this one takes the old one's place, and then goes. (Books and notes are not touched.)
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.registration.unregister().then(() => self.clients.matchAll({ type: 'window' })).then((all) => Promise.all(all.map((c) => c.navigate(c.url).catch(() => {}))))));
