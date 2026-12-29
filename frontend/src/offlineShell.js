export async function prepareOfflineShell() {
  if (!('serviceWorker' in navigator)) return
  try {
    await navigator.serviceWorker.register('/offline-worker.js', { updateViaCache: 'none' })
    const registration = await navigator.serviceWorker.ready
    if (import.meta.env.DEV) {
      // Vite serves individual modules in development. Warm those already loaded,
      // including the lazy trip screen, so a local offline reload also works.
      await import('./pages/Trip/Trip')
      await import('./components/map/LocationPicker')
      const urls = performance.getEntriesByType('resource').map(entry => entry.name)
      const channel = new MessageChannel()
      const ready = await new Promise(resolve => {
        const timeout = setTimeout(() => resolve(false), 20_000)
        channel.port1.onmessage = ({ data }) => {
          clearTimeout(timeout)
          resolve(data.ready)
        }
        registration.active?.postMessage({ type: 'WARM_SHELL', urls }, [channel.port2])
      })
      channel.port1.close()
      if (!ready) return
    }
    document.documentElement.dataset.treditOfflineReady = 'true'
  } catch {
    // IndexedDB capture can still work while the current page remains open.
  }
}

// An installed app may resume the same page for days without a navigation.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  let checked = 0
  async function checkForUpdate() {
    if (!navigator.onLine || document.hidden || Date.now() - checked < 60_000) return
    checked = Date.now()
    try {
      const registration = await navigator.serviceWorker.getRegistration()
      if (registration) await registration.update()
      else await prepareOfflineShell()
    } catch { /* Keep using the saved app on unreliable connections. */ }
  }
  document.addEventListener('visibilitychange', checkForUpdate)
  window.addEventListener('online', checkForUpdate)
  window.addEventListener('pageshow', event => { if (event.persisted) void checkForUpdate() })
}
