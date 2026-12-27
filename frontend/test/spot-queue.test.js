import 'fake-indexeddb/auto'
import test from 'node:test'
import assert from 'node:assert/strict'
import { useStore } from '../src/store/useStore.js'
import { readJournal } from '../src/store/offlineStorage.js'

test('offline map publications survive reopening, retry with the same identifier and stay account scoped', async t => {
  const owner = { id: 'spot-queue-owner', name: 'Author' }
  const other = { id: 'spot-queue-other', name: 'Other' }
  const storage = new Map()
  const originalNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator')
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { onLine: true } })
  globalThis.localStorage = { getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value), removeItem: key => storage.delete(key) }
  t.after(() => {
    useStore.getState().reset()
    Object.defineProperty(globalThis, 'navigator', originalNavigator)
    delete globalThis.localStorage
  })
  let signedIn = owner
  const attempts = []
  const submitted = new Set()
  t.mock.method(globalThis, 'fetch', async (path, options) => {
    assert.equal(options.headers['X-Tredit-Account'], signedIn.id)
    if (path === '/api/profile') return new Response(null, { status: 204 })
    if (path === '/api/session') return Response.json({ paging:true, viewerId: signedIn.id, trips: [], unreadHelpful: 0 })
    assert.equal(path, '/api/spots')
    const body = JSON.parse(options.body)
    attempts.push(body.id)
    submitted.add(body.id)
    if (attempts.length === 1) throw new TypeError('Lost response')
    return Response.json({ id: body.id, revision: '1' }, { status: 201 })
  })
  async function until(predicate) {
    for (let attempt = 0; attempt < 100; attempt++) {
      if (predicate()) return
      await new Promise(resolve => setTimeout(resolve, 10))
    }
    assert.fail('Spot queue did not reach the expected state')
  }
  await useStore.getState().open(owner)
  navigator.onLine = false
  const body = { id: crypto.randomUUID(), title: 'Refill', place: 'Goa', category: 'water', lat: 15, lng: 74, advice: 'Ask locally', publicLocation: true }
  assert.equal(await useStore.getState().queueSpot(body), true)
  assert.equal((await readJournal(owner.id)).spotQueue.length, 1)
  await useStore.getState().open(owner)
  assert.equal(useStore.getState().spotQueue[0].body.id, body.id)
  navigator.onLine = true
  await useStore.getState().reconnect()
  await until(() => Boolean(useStore.getState().spotSyncError))
  assert.equal(useStore.getState().spotQueue.length, 1)
  signedIn = other
  await useStore.getState().open(other)
  assert.equal(useStore.getState().spotQueue.length, 0)
  signedIn = owner
  await useStore.getState().open(owner)
  await until(() => useStore.getState().spotQueue.length === 0)
  assert.deepEqual(attempts, [body.id, body.id])
  assert.equal(submitted.size, 1)
  assert.equal((await readJournal(owner.id)).spotQueue.length, 0)
})
