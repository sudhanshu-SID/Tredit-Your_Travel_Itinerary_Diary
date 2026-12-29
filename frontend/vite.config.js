import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'

function offlineShell() {
  const photos = JSON.parse(readFileSync(new URL('./src/utils/destinationPhotos.json', import.meta.url)))
  const featured = ['goa','manali','rishikesh','ladakh','jaipur','kerala','kyoto','agra','paris']
  const policies = ['/privacy.html','/terms.html','/safety.html','/policies.css']
  const shellAssets = ['/', '/favicon.svg', '/terrain.svg', '/photo-credits.html', ...policies,
    '/manifest.json', '/travel/icon-180.png', '/travel/icon-192.png', '/travel/icon-512.png',
    '/travel/dm-sans.woff2', '/travel/fraunces.woff2']
  const source = readFileSync(new URL('./offline-worker.js', import.meta.url), 'utf8')
  const worker = config => 'self.TREDIT_BUILD = ' + JSON.stringify({...config, photos: Object.values(photos), featured: featured.map(name => photos[name])}) + ';\n' + source
  return {
    name: 'tredit-offline-shell',
    configureServer(server) {
      server.middlewares.use('/offline-worker.js', (_req, res) => {
        res.setHeader('Content-Type', 'application/javascript')
        res.setHeader('Cache-Control', 'no-cache')
        res.end(worker({ version: 'development', assets: shellAssets }))
      })
    },
    generateBundle: {
      order: 'post',
      handler(_options, bundle) {
        const assets = [...shellAssets, ...Object.keys(bundle).filter(name => name !== 'offline-worker.js').map(name => '/' + name)]
        const hash = createHash('sha256').update(source + JSON.stringify([assets,photos]))
        hash.update(bundle['index.html'].source)
        for (const file of policies) hash.update(readFileSync(new URL('./public'+file, import.meta.url)))
        const version = hash.digest('hex').slice(0, 16)
        this.emitFile({ type: 'asset', fileName: 'offline-worker.js', source: worker({ version, assets }) })
      },
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  server: { proxy: { '/api': 'http://localhost:5000' } },
  plugins: [react(), offlineShell()],
})
