const build = self.TREDIT_BUILD
const cacheName = 'tredit-shell-' + build.version
const shell = '/'
const isApi = path => path === '/api' || path.startsWith('/api/')

const photos = new Set(build.photos)

function staticRequest(url) {
  if (photos.has(url.href)) return true
  return url.origin === self.location.origin &&
    !isApi(url.pathname) &&
    (build.assets.includes(url.pathname) ||
      (build.version === 'development' &&
        /^\/(src\/|@vite\/|@react-refresh|@id\/|@fs\/|node_modules\/)/.test(url.pathname)) ||
      url.pathname === '/favicon.svg')
}

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(cacheName)
    await cache.addAll(build.assets.map(path => new Request(path, { cache: 'reload' })))
    // A CDN outage must never prevent installation of the offline diary.
    await Promise.allSettled(build.featured.map(url =>
      cache.add(new Request(url, { signal: AbortSignal.timeout(8000) }))))
    await self.skipWaiting()
  })())
})

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) {
      if (name.startsWith('tredit-shell-') && name !== cacheName) await caches.delete(name)
    }
    await self.clients.claim()
  })())
})

self.addEventListener('fetch', event => {
  const request = event.request
  const url = new URL(request.url)
  if (request.method !== 'GET' || (!photos.has(url.href) && url.origin !== self.location.origin) || isApi(url.pathname)) return
  // Never return the HTML shell for downloadable Android or manifest resources.
  if (['/Tredit-preview.apk', '/.well-known/assetlinks.json', '/android-links.json'].includes(url.pathname)) return
  if (request.mode === 'navigate' && (url.pathname === shell || !build.assets.includes(url.pathname))) {
    event.respondWith((async () => {
      const cache = await caches.open(cacheName)
      // Serve the installed HTML with its matching versioned bundles, even on a
      // connection that looks online but never answers. Worker updates run separately.
      if (build.version !== 'development') {
        const cached = await cache.match(shell, { ignoreVary: true })
        if (cached) {
          // A deliberate browser refresh should reach the host so it can route
          // this session to the latest deployment. Don't overwrite the offline
          // HTML until that version's worker has installed all matching assets.
          if (request.cache === 'reload' || request.cache === 'no-cache') {
            try {
              const fresh = await fetch(request, { signal: AbortSignal.timeout(1800) })
              if (fresh.ok && fresh.headers.get('content-type')?.includes('text/html')) return fresh
            } catch { /* The installed version still works offline. */ }
          }
          return cached
        }
      }
      try {
        const response = await fetch(request)
        if (response.ok) {
          // Navigations are all the static SPA shell. No authenticated API data is cached.
          if (response.headers.get('content-type')?.includes('text/html')) await cache.put(shell, response.clone())
          return response
        }
        if (response.status < 500) return response
      } catch { /* Use the installed shell below. */ }
      return await cache.match(shell, { ignoreVary: true }) || Response.error()
    })())
  } else if (staticRequest(url)) {
    event.respondWith((async () => {
      const cache = await caches.open(cacheName)
      // Only public app-shell assets and destination photos are stored here. Vite's Origin header
      // varies between precaching and crossorigin module requests.
      const cached = await cache.match(
        photos.has(url.href) || build.version === 'development' ? url.href : url.pathname,
        { ignoreVary: true },
      )
      if (cached && (photos.has(url.href) || build.version !== 'development')) return cached
      try {
        const response = photos.has(url.href) ? await fetch(url.href) : await fetch(request)
        if (response.ok) await cache.put(request, response.clone())
        return response
      } catch {
        return cached || Response.error()
      }
    })())
  }
})

self.addEventListener('message', event => {
  if (event.data?.type !== 'WARM_SHELL' || build.version !== 'development') return
  event.waitUntil((async () => {
    const cache = await caches.open(cacheName)
    const urls = Array.isArray(event.data.urls) ? event.data.urls.slice(0, 500) : []
    const results = await Promise.allSettled(urls.map(async value => {
      const url = new URL(value, self.location.origin)
      if (staticRequest(url)) {
        const response = await fetch(url)
        if (!response.ok) throw new Error('Could not prepare an app-shell resource.')
        await cache.put(url, response)
      }
    }))
    event.ports[0]?.postMessage({ ready: results.every(result => result.status === 'fulfilled') })
  })())
})
