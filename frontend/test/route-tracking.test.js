import test from 'node:test'
import assert from 'node:assert/strict'
import { distanceMeters, normalizeRouteSamples, segmentPositions, splitRoute, summarizeRoute } from '../src/utils/routeGeometry.js'
import { evaluatePosition, interruptTracking, newTrackingSession } from '../src/utils/routeTracking.js'
import { directionsUrl, readerPinPreview } from '../src/utils/directions.js'
import { applyOperation } from '../src/store/diaryJournal.js'

const base = Date.parse('2026-12-20T08:00:00Z')
const iso = seconds => new Date(base + seconds * 1000).toISOString()
const sample = (lat, lng, day, segmentId, seconds, accuracy = 10) => ({ lat, lng, day, segmentId, timestamp: iso(seconds), accuracy })
const position = (lat, lng, seconds, accuracy = 10) => ({
  coords: { latitude: lat, longitude: lng, accuracy },
  timestamp: base + seconds * 1000,
})

test('recorded distance excludes breaks, day boundaries and implausible jumps', () => {
  const samples = [
    sample(0, 0, 1, 'first', 0),
    sample(0, 0.001, 1, 'first', 20),
    sample(3, 3, 1, 'resumed', 40),
    sample(3, 3.001, 1, 'resumed', 60),
    sample(5, 5, 1, 'resumed', 180),
    sample(5, 5.001, 1, 'resumed', 200),
    sample(8, 8, 2, 'another-day', 220),
    sample(8, 8.001, 2, 'another-day', 240),
  ]
  const route = summarizeRoute(samples)
  assert.equal(route.segments.length, 4)
  assert.equal(route.days.get('1').length, 3)
  assert.equal(route.days.get('2').length, 1)
  assert.ok(route.meters > 430 && route.meters < 450)
  const jump = [sample(0, 0, 1, 'same', 0), sample(40, 40, 1, 'same', 2)]
  assert.equal(summarizeRoute(jump).meters, 0)
  assert.equal(splitRoute(jump).length, 2)
})

test('legacy coordinate pairs stay unassigned and date-line distances stay short', () => {
  const earlier = normalizeRouteSamples(undefined, [[0, 0], [0, 0.001]])
  assert.equal(earlier[0].day, null)
  assert.equal(summarizeRoute(earlier).days.has('earlier'), true)
  const across = [{ lat: 0, lng: 179.9 }, { lat: 0, lng: -179.9 }]
  assert.ok(distanceMeters(...across) > 22_000 && distanceMeters(...across) < 23_000)
  assert.ok(Math.abs(segmentPositions(across)[1][1] - 180.1) < 0.001)
})

test('balanced tracking rejects weak fixes, stale timestamps, jitter and impossible jumps', () => {
  let state = newTrackingSession('segment-a')
  const check = (fix, now = fix.timestamp) => {
    const result = evaluatePosition(state, fix, 'balanced', now, () => 'segment-b')
    state = result.state
    return result
  }
  assert.equal(check(position(12, 77, 0, 150)).status, 'weak')
  assert.equal(check(position(12, 77, 0), base + 40_000).status, 'stale')
  assert.equal(check(position(12, 77, 1)).sample.segmentId, 'segment-a')
  assert.equal(check(position(12, 77.00001, 15)).sample, undefined)
  assert.equal(check(position(40, 100, 20)).status, 'jump')
  const moving = check(position(12, 77.0004, 25))
  assert.equal(moving.sample.segmentId, 'segment-a')
  state = interruptTracking(state)
  const resumed = check(position(12, 77.0005, 30))
  assert.equal(resumed.status, 'recovered')
  assert.equal(resumed.sample.segmentId, 'segment-b')
  assert.equal(check(position(12, 77.0007, 200)).status, 'recovered')
})

test('sampling modes reduce storage writes without counting stationary movement', () => {
  const measure = mode => {
    let state = newTrackingSession('segment')
    let count = 0
    for (let second = 0; second <= 60; second++) {
      const result = evaluatePosition(state, position(0, second * 0.00002, second), mode, base + second * 1000)
      state = result.state
      if (result.sample) count++
    }
    return count
  }
  const balanced = measure('balanced')
  const precise = measure('precise')
  assert.ok(balanced >= 4 && balanced <= 7, 'balanced should limit sampling')
  assert.ok(precise > balanced && precise <= 13, 'precise should retain more useful positions')
  let state = newTrackingSession('stationary')
  let count = 0
  for (let second = 0; second <= 60; second++) {
    const result = evaluatePosition(state, position(0, second % 2 ? 0.00001 : 0, second), 'balanced', base + second * 1000)
    state = result.state
    if (result.sample) count++
  }
  assert.equal(count, 1)
})

test('undoing a day retains memories and recorded segment boundaries', () => {
  const trip = {
    id: 'journey', status: 'active', currentDay: 2, plannedStops: [],
    pins: [{ id: 'first', day: 1 }, { id: 'second', day: 2 }],
    route: [[0, 0], [5, 5]],
    routeSamples: [sample(0, 0, 1, 'first-segment', 0), sample(5, 5, 2, null, 20)],
  }
  const [restored] = applyOperation([trip], { kind: 'day-undo', id: 'undo-segment', tripId: 'journey', body: { day: 2 } }, {})
  assert.equal(restored.currentDay, 1)
  assert.deepEqual(restored.pins.map(pin => pin.day), [1, 1])
  assert.deepEqual(restored.routeSamples.map(point => point.day), [1, 1])
  assert.deepEqual(restored.route, trip.route)
  assert.equal(summarizeRoute(restored.routeSamples).meters, 0)
})

test('directions use saved coordinates only with reader consent, otherwise the named place', () => {
  const pin = { lat: 0, lng: 77, locationName: 'Café', routeSampleId: 'private-point', locationAccuracy: 10 }
  assert.equal(new URL(directionsUrl(pin, 'Goa')).searchParams.get('destination'), '0,77')
  const privatePreview = readerPinPreview(pin)
  assert.equal(privatePreview.lat, undefined)
  assert.equal(privatePreview.routeSampleId, undefined)
  assert.equal(new URL(directionsUrl(privatePreview, 'Goa')).searchParams.get('destination'), 'Café, Goa')
  const sharedPreview = readerPinPreview({ ...pin, shareDirections: true })
  assert.equal(sharedPreview.lat, undefined)
  assert.equal(new URL(directionsUrl(sharedPreview, 'Goa')).searchParams.get('destination'), '0,77')
  assert.equal(directionsUrl({ title: 'A memory' }, 'Goa'), null)
})
