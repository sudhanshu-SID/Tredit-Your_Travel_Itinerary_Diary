import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { readFileSync, readdirSync } from 'node:fs'
import { createHash } from 'node:crypto'

function offlineShell() {
  const travelAssets = readdirSync(new URL('./public/travel/',import.meta.url))
    .filter(name=>/\.(jpg|woff2)$/.test(name)).map(name=>'/travel/'+name)
  const shellAssets = ['/', '/favicon.svg', '/terrain.svg', '/photo-credits.html', ...travelAssets,
    ...['goa','manali','rishikesh','ladakh'].map(slug=>'/places/'+slug+'.jpg')]
  const source = readFileSync(new URL('./offline-worker.js', import.meta.url), 'utf8')
  const worker = config => 'self.TREDIT_BUILD = ' + JSON.stringify(config) + ';\n' + source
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
        const version = createHash('sha256').update(source + JSON.stringify(assets)).digest('hex').slice(0, 16)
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
