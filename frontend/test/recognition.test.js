import 'fake-indexeddb/auto'
import test from 'node:test'
import assert from 'node:assert/strict'
import { cachedContributions, contributionSummary } from '../src/utils/recognition.js'
import { useStore } from '../src/store/useStore.js'

const owner = { id: 'recognition-author', name: 'Author' }
const other = { id: 'recognition-reader', name: 'Reader' }

test('contribution history counts only original published advice and separates points and confirmations', () => {
  const base = { id: 'diary', createdByUserId: owner.id, visibility: 'published', title: 'Travel', destination: 'Goa' }
  const tips = [
    { id: 'one', title: 'Refill', ethicalNote: 'Bring a bottle', tipCategory: 'water', votes: 4, confirmations: 2 },
    { id: 'two', title: 'Legacy advice', ethicalNote: 'Take your litter home', votes: 2, confirmations: 1 },
    { id: 'copied', ethicalNote: 'Copied advice', sourceAuthor: other.name, votes: 99 },
    { id: 'blank', ethicalNote: ' ', votes: 99 },
    { id: 'hidden', ethicalNote: 'Removed advice', votes: 99, moderationState: 'hidden' },
  ]
  const contributions = cachedContributions([
    { ...base, pins: tips },
    { ...base, id: 'private', visibility: 'private', pins: tips },
    { ...base, id: 'other', createdByUserId: other.id, pins: tips },
  ], owner.id)
  assert.deepEqual(contributions.map(tip => tip.pinId), ['one', 'two'])
  const summary = contributionSummary(contributions)
  assert.equal(summary.score, 6)
  assert.equal(summary.confirmations, 3)
  assert.deepEqual(summary.categories.map(group => [group.label, group.points, group.confirmations]), [['Water conservation', 4, 2], ['General advice', 2, 1]])
})

test('in-app recognition refresh and mark-read remain account scoped', async t => {
  const storage = new Map()
  const originalNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator')
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { onLine: true } })
  globalThis.localStorage = { getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value), removeItem: key => storage.delete(key) }
  t.after(() => {
    useStore.getState().reset()
    Object.defineProperty(globalThis, 'navigator', originalNavigator)
    delete globalThis.localStorage
  })
  let unread = 2
  let signedIn = owner
  t.mock.method(globalThis, 'fetch', async (path, options) => {
    assert.equal(options.headers['X-Tredit-Account'], signedIn.id)
    if (path === '/api/profile') return new Response(null, { status: 204 })
    if (path === '/api/session') return Response.json({ paging:true, viewerId: signedIn.id, trips: [], unreadHelpful: signedIn.id === owner.id ? unread : 0 })
    if (path === '/api/recognition/notifications/read') { unread = 0; return new Response(null, { status: 204 }) }
    assert.equal(path, '/api/recognition')
    return Response.json({ viewerId: signedIn.id, score: 4, contributions: [], notifications: [], unread })
  })
  await useStore.getState().open(owner)
  assert.equal(useStore.getState().unreadHelpful, 2)
  assert.equal((await useStore.getState().loadRecognition()).score, 4)
  assert.equal(useStore.getState().user.treditScore, 4)
  assert.equal((await useStore.getState().markHelpfulRead()).unread, 0)
  assert.equal(useStore.getState().unreadHelpful, 0)
  signedIn = other
  await useStore.getState().open(other)
  assert.equal(useStore.getState().unreadHelpful, 0)
  assert.equal(useStore.getState().user.id, other.id)
})
