import test from 'node:test'
import assert from 'node:assert/strict'
import { findTravelTips, tipCategoryLabel } from '../src/utils/tipCategories.js'
import { applyOperation } from '../src/store/diaryJournal.js'

const publicTrip = {
  id: 'public', title: 'Coastal memories', destination: 'Goa', author: 'Ananya', visibility: 'published', status: 'archived',
  pins: [
    { id: 'refill', title: 'Water stop', locationName: 'Palolem', ethicalNote: 'Refill your drinking water bottle', tipCategory: 'water', votes: 3 },
    { id: 'legacy', title: 'Market', ethicalNote: 'Bring your own bag for shopping' },
    { id: 'waste', title: 'Clean beach', type: 'spot', ethicalNote: 'Take your litter home', tipCategory: 'waste' },
    { id: 'blank', title: 'Other entry', ethicalNote: ' ' },
  ],
  plannedStops: [{ id: 'planned', ethicalNote: 'Refill your bottle', tipCategory: 'water' }],
}
const privateTrip = { ...publicTrip, id: 'private', visibility: 'private', pins: [{ ...publicTrip.pins[0], id: 'private-refill' }] }

test('tip search finds individual public advice across categories, places and legacy text', () => {
  const trips = [privateTrip, publicTrip]
  const ids = filters => findTravelTips(trips, filters).map(({ pin }) => pin.id)
  assert.deepEqual(ids({ category: 'water', query: 'GOA refill' }), ['refill'])
  assert.deepEqual(ids({ category: 'water', query: 'Palolem' }), ['refill'])
  assert.deepEqual(ids({ query: 'Ananya shopping' }), ['legacy'])
  assert.deepEqual(ids({ category: 'general' }), ['legacy'])
  assert.deepEqual(ids({ category: 'waste' }), ['waste'])
  assert.deepEqual(ids({ query: 'garbage Goa' }), ['waste'])
  assert.deepEqual(ids({ category: 'stays' }), [])
  assert.deepEqual(ids({}), ['refill', 'legacy', 'waste'])
  assert.equal(tipCategoryLabel(undefined), 'General advice')
})

test('offline category edits preserve helpful votes and old queued edits preserve categories', () => {
  const body = { title: 'Water stop', type: 'spot', ethicalNote: publicTrip.pins[0].ethicalNote }
  const edit = (trips, fields) => applyOperation(trips, { kind: 'pin-edit', tripId: 'public', pinId: 'refill', body: fields }, { id: 'owner' })
  const [older] = edit([publicTrip], body)
  assert.equal(older.pins[0].tipCategory, 'water')
  const [classified] = edit([older], { ...body, tipCategory: 'waste' })
  assert.equal(classified.pins[0].tipCategory, 'waste')
  assert.equal(classified.pins[0].votes, 3)
  const [cleared] = edit([classified], { ...body, ethicalNote: '', tipCategory: 'waste' })
  assert.equal(cleared.pins[0].tipCategory, null)
  assert.equal(cleared.pins[0].votes, 0)
})
