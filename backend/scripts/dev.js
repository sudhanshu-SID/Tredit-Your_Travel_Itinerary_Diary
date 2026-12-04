import 'dotenv/config'
import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'

const port = process.env.PORT || 5000
const url = 'http://127.0.0.1:' + port
let running = false
try {
  const response = await fetch(url + '/api/health', { signal: AbortSignal.timeout(1200) })
  const health = await response.json().catch(() => null)
  running = response.ok && health?.service === 'tredit' && health.status === 'success'
  if (!running) {
    console.error('Port ' + port + ' is serving another application. Choose a free API port and update the frontend proxy.')
    process.exitCode = 1
  }
} catch (error) {
  if (error.cause?.code !== 'ECONNREFUSED') {
    console.error('Could not check the API listener at ' + url + '. Check the configured port.')
    process.exitCode = 1
  }
}
if (running) {
  console.log('Tredit API is already running at ' + url)
} else if (!process.exitCode) {
  const require = createRequire(import.meta.url)
  const watcher = spawn(process.execPath, [
    require.resolve('nodemon/bin/nodemon.js'), '--watch', 'src', '--watch', '.env',
    '--ext', 'js,sql,env', 'src/server.js'
  ], { stdio: 'inherit' })
  watcher.on('exit', code => { process.exitCode = code ?? 0 })
}
