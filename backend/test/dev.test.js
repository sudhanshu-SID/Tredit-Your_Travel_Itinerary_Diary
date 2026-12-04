import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

test('running dev twice reuses the listening Tredit API', async (t) => {
  const server = createServer((_req, res) => {
    res.setHeader('Content-Type', 'application/json')
    res.end(JSON.stringify({ service: 'tredit', status: 'success' }))
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  t.after(() => new Promise(resolve => server.close(resolve)))
  const { stdout } = await promisify(execFile)(process.execPath, ['scripts/dev.js'], {
    env: { ...process.env, PORT: String(server.address().port) }, timeout: 5000
  })
  assert.match(stdout, /already running/)
})
