/*
 * Service worker de Vigía Clima Perú. Objetivo único: que la aplicación (y con ella los números de emergencia,
 * que viajan dentro del código) abra sin internet.
 * - Archivos de /assets: se guardan al usarse (llevan huella en el nombre, nunca cambian).
 * - Páginas: primero la red; si falla, la última página guardada.
 * - Datos de la API, mapas y servicios externos: no se tocan. El mapa y el clima necesitan conexión.
 */
const VERSION = 'vigia-v4'

self.addEventListener('install', () => self.skipWaiting())

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((claves) => Promise.all(claves.filter((c) => c !== VERSION).map((c) => caches.delete(c)))).then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', (e) => {
  const req = e.request
  if (req.method !== 'GET') return
  const url = new URL(req.url)
  if (url.origin !== self.location.origin) return

  if (url.pathname.startsWith('/assets/')) {
    e.respondWith(
      caches.open(VERSION).then(async (c) => {
        const guardado = await c.match(req)
        if (guardado) return guardado
        const r = await fetch(req)
        if (r.ok) c.put(req, r.clone())
        return r
      }),
    )
    return
  }

  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req)
        .then((r) => { if (r.ok) caches.open(VERSION).then((c) => c.put('/', r.clone())); return r })
        .catch(() => caches.match('/').then((r) => r || Response.error())),
    )
  }
})

/*
 * Notificaciones push de avisos oficiales. El servidor envía un JSON: { titulo, cuerpo, url, etiqueta }.
 * La misma etiqueta reemplaza la notificación anterior del mismo aviso, para no repetirla.
 */
// Contador sobre el icono (Badging API, donde exista): cuántas notificaciones de Vigía siguen sin abrir
async function actualizarContador() {
  if (!('setAppBadge' in self.navigator)) return
  const n = (await self.registration.getNotifications()).length
  try { if (n > 0) await self.navigator.setAppBadge(n); else await self.navigator.clearAppBadge() } catch { /* no compatible */ }
}

self.addEventListener('push', (e) => {
  let d = {}
  try { d = e.data ? e.data.json() : {} } catch { d = { titulo: 'Vigía Clima', cuerpo: e.data ? e.data.text() : '' } }
  e.waitUntil(self.registration.showNotification(d.titulo || 'Vigía Clima', {
    body: d.cuerpo || '', tag: d.etiqueta || 'vigia', renotify: !!d.renotificar, icon: '/icon-192.png', badge: '/icon-maskable-192.png',
    timestamp: d.fecha ? Date.parse(d.fecha) : Date.now(), data: { url: d.url || '/alertas' },
  }).then(actualizarContador))
})

self.addEventListener('notificationclose', (e) => { e.waitUntil(actualizarContador()) })

self.addEventListener('notificationclick', (e) => {
  e.notification.close()
  const destino = new URL((e.notification.data && e.notification.data.url) || '/alertas', self.location.origin).href
  const respaldo = new URL('/alertas', self.location.origin).href
  e.waitUntil((async () => {
    await actualizarContador()
    const ventanas = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    for (const v of ventanas) {
      if (!v.url.startsWith(self.location.origin)) continue
      // Si la ventana no se puede llevar al aviso (algunos navegadores no lo permiten), se le pide a la app que lo abra
      try { if ('navigate' in v) { const n = await v.navigate(destino); return (n || v).focus() } } catch { /* sigue abajo */ }
      v.postMessage({ tipo: 'abrir', url: destino })
      return v.focus()
    }
    try { return await self.clients.openWindow(destino) } catch { return self.clients.openWindow(respaldo) }
  })())
})
