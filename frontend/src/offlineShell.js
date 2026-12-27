export async function prepareOfflineShell() {
  if (!('serviceWorker' in navigator)) return
  try {
    await navigator.serviceWorker.register('/offline-worker.js')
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
