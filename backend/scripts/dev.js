import 'dotenv/config'
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'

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
  // Node watches imported modules on Linux and supports explicit paths on Windows and macOS.
  const watch = ['win32', 'darwin'].includes(process.platform)
    ? ['--watch-path=src', ...(existsSync('.env') ? ['--watch-path=.env'] : [])]
    : ['--watch']
  const watcher = spawn(process.execPath, [
    ...watch, 'src/server.js'
  ], { stdio: 'inherit' })
  watcher.on('exit', code => { process.exitCode = code ?? 0 })
}
