/**
 * Service worker de JBzapp (strategie `injectManifest`).
 *
 * Il fait deux choses : garder l'application consultable hors ligne, et
 * afficher les notifications Web Push quand l'onglet est ferme.
 *
 * `self` est deja declare par lib.dom : on le re-type ici plutot que de
 * le redeclarer, sinon TypeScript refuse le fichier.
 */
interface PrecacheEntry {
  url: string;
  revision: string | null;
}

declare global {
  /**
   * Remplace au build par vite-plugin-pwa. La declarer en global permet
   * d'ecrire `self.__WB_MANIFEST` mot pour mot : workbox cherche cette
   * chaine exacte dans le worker compile, un alias le ferait echouer.
   */
  var __WB_MANIFEST: PrecacheEntry[];
}

const sw = self as unknown as ServiceWorkerGlobalScope;

const CACHE = 'jbzapp-shell-v1';
const SHELL = '/index.html';

const PRECACHE_URLS = [
  ...new Set([SHELL, ...(self.__WB_MANIFEST ?? []).map((e) => e.url)]),
];

sw.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      // Une URL absente (404) ne doit pas faire echouer toute l'installation.
      await Promise.all(
        PRECACHE_URLS.map((url) =>
          cache.add(new Request(url, { cache: 'reload' })).catch(() => {}),
        ),
      );
      await sw.skipWaiting();
    })(),
  );
});

sw.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      const wanted = new Set(PRECACHE_URLS.map((u) => new URL(u, sw.location.origin).href));
      // Purge des anciens fichiers hashes et des caches d'anciennes versions.
      for (const req of await cache.keys()) {
        if (!wanted.has(req.url)) await cache.delete(req);
      }
      for (const name of await caches.keys()) {
        if (name !== CACHE) await caches.delete(name);
      }
      await sw.clients.claim();
    })(),
  );
});

sw.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== sw.location.origin) return;
  // L'API et le temps reel ne sont jamais servis depuis le cache.
  if (url.pathname.startsWith('/api') || url.pathname.startsWith('/socket.io')) {
    return;
  }

  if (req.mode === 'navigate') {
    // Reseau d'abord : l'app se met a jour des qu'elle le peut, et
    // retombe sur la coquille en cache hors ligne.
    event.respondWith(
      fetch(req).catch(async () => {
        const cached = await caches.match(SHELL);
        return cached ?? Response.error();
      }),
    );
    return;
  }

  event.respondWith(
    (async () => {
      const cached = await caches.match(req);
      if (cached) return cached;
      try {
        const res = await fetch(req);
        if (res.ok && res.type === 'basic') {
          const cache = await caches.open(CACHE);
          await cache.put(req, res.clone());
        }
        return res;
      } catch {
        return cached ?? Response.error();
      }
    })(),
  );
});

/* ------------------------------------------------------------------ */
/*  Notifications                                                      */
/* ------------------------------------------------------------------ */

interface PushPayload {
  title: string;
  body: string;
  conversationId: string;
  messageId: string;
  icon?: string;
}

sw.addEventListener('push', (event) => {
  if (!event.data) return;

  let payload: PushPayload;
  try {
    payload = event.data.json() as PushPayload;
  } catch {
    payload = {
      title: 'JBzapp',
      body: event.data.text(),
      conversationId: '',
      messageId: '',
    };
  }

  event.waitUntil(
    (async () => {
      // Onglet ouvert et visible sur la bonne discussion : inutile de notifier.
      const clients = (await sw.clients.matchAll({
        type: 'window',
        includeUncontrolled: true,
      })) as readonly WindowClient[];
      const active = clients.some(
        (c) =>
          c.visibilityState === 'visible' &&
          new URL(c.url).pathname === `/chat/${payload.conversationId}`,
      );
      if (active) return;

      await sw.registration.showNotification(payload.title, {
        body: payload.body,
        icon: payload.icon ?? '/icons/icon-192.png',
        badge: '/icons/icon-192.png',
        // Un fil par discussion : les messages suivants remplacent le precedent.
        tag: payload.conversationId || 'jbzapp',
        renotify: true,
        data: { conversationId: payload.conversationId },
      } as NotificationOptions);
    })(),
  );
});

sw.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const { conversationId } = (event.notification.data ?? {}) as {
    conversationId?: string;
  };
  const target = conversationId ? `/chat/${conversationId}` : '/';

  event.waitUntil(
    (async () => {
      const clients = (await sw.clients.matchAll({
        type: 'window',
        includeUncontrolled: true,
      })) as readonly WindowClient[];
      for (const client of clients) {
        if (new URL(client.url).origin !== sw.location.origin) continue;
        await client.focus();
        // L'app ecoute ce message pour naviguer sans recharger.
        client.postMessage({ type: 'navigate', path: target });
        return;
      }
      await sw.clients.openWindow(target);
    })(),
  );
});

export {};
