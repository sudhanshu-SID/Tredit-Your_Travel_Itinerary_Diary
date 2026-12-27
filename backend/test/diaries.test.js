import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import express from 'express'

test(
  'diary ownership, editing, sharing, helpful votes and offline replay',
  { skip: !process.env.TEST_DATABASE_URL },
  async (t) => {
    process.env.DATABASE_URL = process.env.TEST_DATABASE_URL
    const { db, migrate } = await import('../src/db/index.js')
    const { diaryRoutes } = await import('../src/routes/diaries.js')
    const { syncRoutes } = await import('../src/routes/sync.js')
    const { processPhotoCleanup } = await import('../src/db/photo-cleanup.js')
    const { v2: cloudinary } = await import('cloudinary')
    const uploaded = []
    const removed = []
    let cleanupFails = false
    t.mock.method(cloudinary, 'config', () => ({
      api_key: 'test-key', api_secret: 'test-secret', cloud_name: 'test-cloud',
    }))
    t.mock.method(cloudinary.uploader, 'upload', async (_data, { public_id }) => {
      uploaded.push(public_id)
      return { public_id }
    })
    t.mock.method(cloudinary.uploader, 'destroy', async (publicId) => {
      if (cleanupFails) throw new Error('Temporary provider failure')
      removed.push(publicId)
      return { result: 'ok' }
    })
    const author = randomUUID(),
      reader = randomUUID()
    const additionalReaders = []
    await migrate()
    const app = express()
    app.use(
      express.json(),
      (req, res, next) => {
        req.userId = req.headers['test-user']
        next()
      },
      syncRoutes,
      diaryRoutes,
    )
    app.use((err, req, res, next) => res.status(err.status || 500).json({ error: err.message }))
    const server = await new Promise((resolve) => {
      const listener = app.listen(0, '127.0.0.1', () => resolve(listener))
    })
    t.after(async () => {
      await new Promise((resolve) => server.close(resolve))
      await processPhotoCleanup()
      await db.query('DELETE FROM tip_reports WHERE author=ANY($1) OR reporter=ANY($1)', [[author, reader, ...additionalReaders]])
      await db.query('DELETE FROM trips WHERE owner=ANY($1)', [[reader, author]])
      await db.query("DELETE FROM recognition_signals WHERE subject=ANY($1) OR details->>'author'=$2", [[author, reader, ...additionalReaders], author])
      await db.query('DELETE FROM travellers WHERE id=ANY($1)', [[author, reader, ...additionalReaders]])
      await db.end()
    })
    async function call(user, path, method = 'GET', body, status = 204) {
      const res = await fetch('http://127.0.0.1:' + server.address().port + path, {
        method,
        headers: { 'test-user': user, 'content-type': 'application/json' },
        body: JSON.stringify(body),
      })
      const text = await res.text()
      assert.equal(res.status, status, text)
      if (res.headers.get('content-type')?.includes('application/json')) return JSON.parse(text)
    }
    for (const user of [author, reader]) await call(user, '/profile', 'POST', { name: user })
    const { id } = await call(
      author,
      '/trips',
      'POST',
      { title: 'Coastal walk', destination: 'Goa' },
      201,
    )
    const base = '/trips/' + id
    const getTrip = async (user) =>
      (await call(user, '/state', 'GET', undefined, 200)).trips.find((t) => t.id === id)
    assert.equal(await getTrip(reader), undefined)
    await call(author, base + '/route', 'POST', { lat: 0, lng: 0 })
    await call(author, base + '/day', 'POST', { day: 1 })
    await call(
      author,
      base + '/pins',
      'POST',
      { title: 'Refill stop', type: 'spot', ethicalNote: 'Bring a bottle', tipCategory: 'water', lat: 0, lng: 0 },
      201,
    )
    await call(author, base + '/pins', 'POST', { title: 'Bad category', type: 'spot', ethicalNote: 'Advice', tipCategory: 'invalid' }, 400)
    await call(reader, base + '/finish', 'POST', {}, 404)
    await call(author, base + '/finish', 'POST', {})
    await call(author, base + '/share', 'PUT', { recipient: reader, enabled: true })
    assert.deepEqual(await call(author, base + '/route', 'GET', undefined, 200), [[0, 0]])
    await call(reader, base + '/route', 'GET', undefined, 404)
    await call(reader, base + '/route?details=1', 'GET', undefined, 404)
    const shared = await getTrip(reader)
    assert.deepEqual(shared.route, [])
    assert.deepEqual(shared.routeSamples, [])
    assert.equal(shared.pins[0].lat, undefined)
    assert.equal(shared.pins[0].day, 2)
    assert.equal(shared.pins[0].tipCategory, 'water')
    const vote = '/pins/' + shared.pins[0].id + '/helpful'
    const confirmation = '/pins/' + shared.pins[0].id + '/confirmation'
    await call(reader, vote, 'PUT', { enabled: true }, 404)
    await call(reader, confirmation, 'PUT', { enabled: true }, 404)
    await call(author, base + '/share', 'PUT', { recipient: reader, enabled: false })
    assert.equal(await getTrip(reader), undefined)
    await call(author, base + '/visibility', 'PUT', { published: true })
    await call(author, vote, 'PUT', { enabled: true }, 404)
    await call(author, confirmation, 'PUT', { enabled: true }, 404)
    await Promise.all([
      call(reader, vote, 'PUT', { enabled: true }),
      call(reader, vote, 'PUT', { enabled: true }),
    ])
    assert.equal((await getTrip(author)).treditScore, 1)
    await Promise.all([call(reader, confirmation, 'PUT', { enabled: true }), call(reader, confirmation, 'PUT', { enabled: true })])
    assert.equal((await getTrip(author)).pins[0].confirmations, 1)
    assert.equal((await getTrip(reader)).pins[0].confirmed, true)
    assert.equal((await getTrip(author)).treditScore, 1)
    const inbox = await call(author, '/recognition', 'GET', undefined, 200)
    assert.equal(inbox.score, 1)
    assert.equal(inbox.unread, 1)
    assert.equal(inbox.contributions[0].confirmations, 1)
    assert.equal(inbox.notifications[0].votes, 1)
    assert.equal((await call(reader, '/recognition', 'GET', undefined, 200)).notifications.length, 0)
    await call(reader, '/recognition/notifications/read', 'PUT', {})
    assert.equal((await call(author, '/recognition/unread', 'GET', undefined, 200)).unread, 1)
    await call(author, '/recognition/notifications/read', 'PUT', {})
    assert.equal((await call(author, '/recognition/unread', 'GET', undefined, 200)).unread, 0)
    await call(reader, vote, 'PUT', { enabled: false })
    assert.equal((await call(author, '/recognition', 'GET', undefined, 200)).notifications.length, 0)
    await call(reader, vote, 'PUT', { enabled: true })
    assert.equal((await call(author, '/recognition/unread', 'GET', undefined, 200)).unread, 0)
    await call(author, base + '/visibility', 'PUT', { published: false })
    assert.equal((await call(author, '/recognition', 'GET', undefined, 200)).contributions.length, 0)
    await call(reader, confirmation, 'PUT', { enabled: true }, 404)
    await call(author, base + '/visibility', 'PUT', { published: true })
    assert.equal((await getTrip(author)).treditScore, 1)
    assert.equal((await getTrip(author)).pins[0].confirmations, 1)
    const originalFields = { title: 'Refill stop', type: 'spot', ethicalNote: 'Bring a bottle', lat: 0, lng: 0 }
    await call(author, base + '/pins/' + shared.pins[0].id, 'PATCH', { ...originalFields, tipCategory: 'waste' })
    assert.equal((await getTrip(reader)).pins[0].tipCategory, 'waste')
    assert.equal((await getTrip(author)).treditScore, 1)
    assert.equal((await getTrip(author)).pins[0].confirmations, 1)
    await call(author, base + '/pins/' + shared.pins[0].id, 'PATCH', { ...originalFields, tipCategory: 'water' })
    await call(reader, base + '/bookmark', 'PUT', { enabled: true })
    await call(reader, '/follows/' + author, 'PUT', { enabled: true })
    assert.equal((await getTrip(reader)).saved, true)
    assert.equal((await getTrip(reader)).following, true)
    await call(reader, '/follows/' + author, 'PUT', { enabled: false })
    const plan = await call(reader, base + '/import', 'POST', {}, 201)
    const getPlan = async (user = reader) => (await call(user, '/state', 'GET', undefined, 200)).trips.find(t => t.id === plan.id)
    const copied = await getPlan()
    const sourceStop = copied.plannedStops[0].id
    assert.equal(copied.plannedStops[0].sourceAuthor, author)
    assert.equal(copied.plannedStops[0].tipCategory, 'water')
    assert.equal(copied.plannedStops[0].day, 2)
    assert.equal(copied.pins.length, 0)
    assert.equal(copied.planDays, 2)
    const planChange = async (kind, body = {}, stopId, pinId, status = 200) => {
      const current = await getPlan()
      return call(reader, '/sync', 'POST', {
        ownerId: reader,
        operation: {
          id: randomUUID(), kind, tripId: plan.id, stopId, pinId, body,
          expectedRevision: current.revision, createdAt: '2026-12-20T05:00:00.000Z',
        },
      }, status)
    }
    await planChange('plan-schedule', { planStart: '2027-01-10', planDays: 3 })
    await planChange('stop-edit', { title: 'Refill station', type: 'spot', day: 1, sourceAuthor: null, ethicalNote: 'Bring a bottle' }, sourceStop)
    const otherStop = randomUUID()
    await planChange('stop-add', { title: 'Bus station', type: 'transport', day: 1 }, otherStop)
    await planChange('stop-order', { direction: 'up' }, otherStop)
    assert.deepEqual((await getPlan()).plannedStops.map(stop => stop.title), ['Bus station', 'Refill station'])
    assert.equal((await getPlan()).plannedStops[1].sourceAuthor, author)
    assert.equal((await getPlan()).plannedStops[1].tipCategory, 'water')
    assert.equal((await getPlan()).planEnd, '2027-01-12')
    await planChange('stop-status', { visitStatus: 'visited' }, sourceStop, undefined, 409)
    await planChange('start')
    assert.equal((await getPlan()).pins.length, 0)
    const visitPin = randomUUID()
    await planChange('pin-add', { title: 'My refill', type: 'spot', ethicalNote: 'Bring a container', tipCategory: 'water', planStopId: sourceStop }, undefined, visitPin)
    await planChange('stop-status', { visitStatus: 'skipped' }, otherStop)
    const startedPlan = await getPlan()
    assert.equal(startedPlan.plannedStops.find(stop => stop.id === sourceStop).visitStatus, 'visited')
    assert.equal(startedPlan.plannedStops.find(stop => stop.id === otherStop).visitStatus, 'skipped')
    assert.equal(startedPlan.pins[0].planStopId, sourceStop)
    assert.equal(startedPlan.pins[0].sourceAuthor, undefined)
    await planChange('stop-edit', { title: 'Changed after departure', type: 'spot', day: 2 }, sourceStop, undefined, 409)
    await call(reader, '/trips/' + plan.id + '/finish', 'POST', {})
    await call(reader, '/trips/' + plan.id + '/visibility', 'PUT', { published: true })
    await call(author, '/pins/' + sourceStop + '/helpful', 'PUT', { enabled: true }, 404)
    const publicVisit = await getPlan(author)
    assert.deepEqual(publicVisit.plannedStops, [])
    assert.equal(publicVisit.planStart, null)
    assert.equal(publicVisit.planDays, null)
    assert.equal(publicVisit.pins[0].planStopId, undefined)
    assert.equal(publicVisit.pins[0].tipCategory, 'water')
    await call(author, '/pins/' + visitPin + '/helpful', 'PUT', { enabled: true })
    assert.equal((await getPlan()).treditScore, 1)
    await call(author, '/pins/' + visitPin + '/helpful', 'PUT', { enabled: false })
    await call(reader, vote, 'PUT', { enabled: false })
    assert.equal((await getTrip(author)).treditScore, 0)

    const pinId = shared.pins[0].id
    const pinPath = base + '/pins/' + pinId
    const edited = {
      title: 'Refill station', type: 'spot', note: 'Open in the morning',
      ethicalNote: 'Carry a reusable bottle', locationName: 'Beach entrance', lat: 0, lng: 0,
    }
    const image = 'data:image/jpeg;base64,AAAA'
    await call(reader, base, 'PATCH', { title: 'Stolen', destination: 'Goa' }, 404)
    await call(reader, pinPath, 'PATCH', edited, 404)
    await call(reader, pinPath, 'DELETE', undefined, 404)
    await call(reader, pinPath + '/order', 'PUT', { direction: 'up' }, 404)
    await call(reader, base, 'DELETE', undefined, 404)
    await call(author, base, 'PATCH', { title: 'Coastal diary', destination: 'South Goa' })
    await call(reader, vote, 'PUT', { enabled: true })
    assert.equal((await getTrip(author)).treditScore, 1)
    await call(author, pinPath, 'PATCH', { ...edited, photo: image, sourceAuthor: 'spoofed' })
    const updated = await getTrip(author)
    assert.equal(updated.title, 'Coastal diary')
    assert.equal(updated.destination, 'South Goa')
    assert.equal(updated.pins[0].title, edited.title)
    assert.equal(updated.pins[0].hasPhoto, true)
    assert.equal(updated.pins[0].sourceAuthor, undefined)
    assert.equal(updated.pins[0].tipCategory, 'water')
    assert.equal(updated.treditScore, 0)
    assert.equal(updated.pins[0].confirmations, 0)
    assert.equal((await call(author, '/recognition', 'GET', undefined, 200)).notifications.length, 0)
    assert.equal((await getTrip(reader)).pins[0].lat, undefined)

    cleanupFails = true
    await call(author, pinPath, 'PATCH', { ...edited, photo: image })
    assert.notEqual((await getTrip(author)).pins[0].photoVersion, updated.pins[0].photoVersion)
    await processPhotoCleanup()
    assert.equal(uploaded.length, 2)
    assert.equal((await db.query('SELECT FROM photo_cleanup WHERE photo_id=$1', [uploaded[0]])).rowCount, 1)
    cleanupFails = false
    await db.query('UPDATE photo_cleanup SET retry_after=now() WHERE photo_id=$1', [uploaded[0]])
    await processPhotoCleanup()
    assert.deepEqual(removed, [uploaded[0]])
    await call(author, pinPath, 'PATCH', { ...edited, removePhoto: true })
    await processPhotoCleanup()
    assert.equal((await getTrip(author)).pins[0].hasPhoto, false)
    assert.ok(removed.includes(uploaded[1]))

    const planBase = '/trips/' + plan.id
    const revisedCopy = await getPlan()
    assert.equal(revisedCopy.plannedStops.find(stop => stop.id === sourceStop).sourceAuthor, author)
    assert.equal(revisedCopy.plannedStops.find(stop => stop.id === sourceStop).title, 'Refill station')
    await call(author, '/pins/' + sourceStop + '/helpful', 'PUT', { enabled: true }, 404)

    // Create and reorder two pins in a separate active diary.
    const extra = await call(author, '/trips', 'POST', { title: 'Extra', destination: 'Goa' }, 201)
    const extraBase = '/trips/' + extra.id
    await call(author, extraBase + '/pins', 'POST', { title: 'First', type: 'note' }, 201)
    await call(author, extraBase + '/pins', 'POST', { title: 'Second', type: 'note', photo: image }, 201)
    const getExtra = async () => (await call(author, '/state', 'GET', undefined, 200)).trips.find(t => t.id === extra.id)
    const extraPins = (await getExtra()).pins
    await call(author, extraBase + '/pins/' + extraPins[1].id + '/order', 'PUT', { direction: 'up' })
    assert.deepEqual((await getExtra()).pins.map(p => p.title), ['Second', 'First'])
    await call(author, extraBase + '/pins/' + extraPins[1].id, 'DELETE')
    await processPhotoCleanup()
    assert.deepEqual((await getExtra()).pins.map(p => p.title), ['First'])
    assert.ok(removed.includes(uploaded[2]))
    await call(author, extraBase + '/pins', 'POST', { title: 'Memory', type: 'note', photo: image }, 201)
    await call(author, extraBase, 'DELETE')
    await processPhotoCleanup()
    assert.ok(removed.includes(uploaded[3]))
    assert.equal(await getExtra(), undefined)

    await call(reader, vote, 'PUT', { enabled: true })
    await call(author, base + '/share', 'PUT', { recipient: reader, enabled: true })
    await call(author, base, 'DELETE')
    assert.equal(await getTrip(reader), undefined)
    assert.equal((await db.query('SELECT FROM bookmarks WHERE trip=$1', [id])).rowCount, 0)
    assert.equal((await db.query('SELECT FROM shares WHERE trip=$1', [id])).rowCount, 0)
    assert.equal((await db.query('SELECT FROM helpful WHERE pin=$1', [pinId])).rowCount, 0)
    assert.equal((await db.query('SELECT FROM route_points WHERE trip=$1', [id])).rowCount, 0)
    const survivingPlan = (await call(reader, '/state', 'GET', undefined, 200)).trips.find(t => t.id === plan.id)
    assert.equal(survivingPlan.source, null)
    assert.equal(survivingPlan.plannedStops.find(stop => stop.id === sourceStop).sourceAuthor, author)
    await call(reader, planBase, 'DELETE')

    // Offline operations can be retried after the connection drops, including after a commit.
    const offlineId = randomUUID()
    const operation = (kind, expectedRevision, body = {}, pinId) => ({
      id: randomUUID(), kind, tripId: offlineId, expectedRevision, body, pinId,
      createdAt: '2026-12-20T05:00:00.000Z',
    })
    const sync = (op, status = 200, identity = author, ownerId = author) =>
      call(identity, '/sync', 'POST', { ownerId, operation: op }, status)
    const create = operation('create', null, { title: 'Offline walk', destination: 'Goa' })
    const created = await sync(create)
    assert.deepEqual(await sync(create), created)
    await sync(create, 403, reader)
    const pin = randomUUID()
    const localPin = operation('pin-add', created.revision, { title: 'Water stop', type: 'spot', photo: image }, pin)
    const priorUploads = uploaded.length
    const added = await sync(localPin)
    assert.deepEqual(await sync(localPin), added)
    assert.equal(uploaded.length, priorUploads + 1)
    const segmentId = randomUUID()
    const routePoint = operation('route', added.revision, {
      lat: 1, lng: 2, day: 1, segmentId, accuracy: 12, timestamp: '2026-12-20T05:01:00.000Z',
    })
    const routeResults = await Promise.all([sync(routePoint), sync(routePoint)])
    assert.deepEqual(routeResults[0], routeResults[1])
    assert.deepEqual(await call(author, '/trips/' + offlineId + '/route', 'GET', undefined, 200), [[1, 2]])
    const detailedRoute = await call(author, '/trips/' + offlineId + '/route?details=1', 'GET', undefined, 200)
    assert.equal(detailedRoute.length, 1)
    assert.equal(detailedRoute[0].id, routePoint.id)
    assert.equal(detailedRoute[0].day, 1)
    assert.equal(detailedRoute[0].segmentId, segmentId)
    assert.equal(detailedRoute[0].timestamp, '2026-12-20T05:01:00.000Z')
    assert.equal(detailedRoute[0].accuracy, 12)
    await sync(operation('route', routeResults[0].revision, { lat: 1, lng: 2, day: 2 }), 409)
    const changedDay = await sync(operation('day', routeResults[0].revision, { day: 1 }))
    assert.equal((await call(author, '/state', 'GET', undefined, 200)).trips.find(t => t.id === offlineId).currentDay, 2)
    await sync(operation('pin-edit', changedDay.revision, {
      title: 'Invalid link', type: 'spot', routeSampleId: randomUUID(), locationSource: 'route',
    }, pin), 409)
    const editing = operation('pin-edit', changedDay.revision, {
      title: 'Corrected water stop', type: 'spot', routeSampleId: routePoint.id, locationSource: 'route',
      lat: 50, lng: 60, locationAccuracy: 1,
    }, pin)
    await call(author, '/trips/' + offlineId, 'PATCH', { title: 'Changed on another device', destination: 'Goa' })
    await sync(editing, 409)
    await sync(operation('pin-delete', changedDay.revision, {}, pin), 409)
    const remote = (await call(author, '/state', 'GET', undefined, 200)).trips.find(t => t.id === offlineId)
    assert.equal(remote.pins[0].title, 'Water stop')
    assert.equal(remote.pins.length, 1)
    const corrected = await sync({ ...editing, expectedRevision: remote.revision })
    const linked = (await call(author, '/state', 'GET', undefined, 200)).trips.find(t => t.id === offlineId).pins[0]
    assert.equal(linked.lat, 1)
    assert.equal(linked.lng, 2)
    assert.equal(linked.routeSampleId, routePoint.id)
    assert.equal(linked.locationAccuracy, 12)
    const secondRoute = operation('route', corrected.revision, { lat: 3, lng: 4, day: 2, segmentId: randomUUID(), accuracy: 15 })
    const secondRecorded = await sync(secondRoute)
    const secondPin = await sync(operation('pin-add', secondRecorded.revision, { title: 'Second day memory', type: 'note' }, randomUUID()))
    const undo = operation('day-undo', secondPin.revision, { day: 2 })
    const restored = await sync(undo)
    assert.deepEqual(await sync(undo), restored)
    const restoredTrip = (await call(author, '/state', 'GET', undefined, 200)).trips.find(t => t.id === offlineId)
    assert.equal(restoredTrip.currentDay, 1)
    assert.deepEqual(restoredTrip.pins.map(entry => entry.day), [1, 1])
    const restoredRoute = await call(author, '/trips/' + offlineId + '/route?details=1', 'GET', undefined, 200)
    assert.deepEqual(restoredRoute.map(point => point.day), [1, 1])
    assert.notEqual(restoredRoute[0].segmentId, restoredRoute[1].segmentId)
    await sync(operation('day-undo', restored.revision, { day: 1 }), 409)
    const finish = operation('finish', restored.revision)
    const archived = await sync(finish)
    const draftTime=new Date().toISOString()
    const quickId=randomUUID()
    const finished=await sync(operation('pin-add',archived.revision,{type:'spot',title:'Late draft',day:1,draftTime},quickId))
    const quick=(await call(author,'/state','GET',undefined,200)).trips.find(t=>t.id===offlineId).pins.find(pin=>pin.id===quickId)
    assert.equal(quick.day,1)
    assert.equal(Date.parse(quick.timestamp),Date.parse(draftTime))
    assert.equal((await call(author, '/state', 'GET', undefined, 200)).trips.find(t => t.id === offlineId).status, 'archived')
    await call(author, '/trips/' + offlineId + '/share', 'PUT', { recipient: reader, enabled: true })
    const sharedRouteTrip = (await call(reader, '/state', 'GET', undefined, 200)).trips.find(t => t.id === offlineId)
    assert.deepEqual(sharedRouteTrip.routeSamples, [])
    assert.equal(sharedRouteTrip.pins[0].routeSampleId, undefined)
    assert.equal(sharedRouteTrip.pins[0].locationAccuracy, undefined)
    assert.equal(sharedRouteTrip.pins[0].directionLat, undefined)
    await call(reader, '/trips/' + offlineId + '/route?details=1', 'GET', undefined, 404)
    const sharePoint = await sync(operation('pin-edit', finished.revision, {
      title: 'Corrected water stop', type: 'spot', routeSampleId: routePoint.id, locationSource: 'route', shareDirections: true,
    }, pin))
    const readerPoint = (await call(reader, '/state', 'GET', undefined, 200)).trips.find(t => t.id === offlineId)
    assert.equal(readerPoint.pins[0].directionLat, 1)
    assert.equal(readerPoint.pins[0].directionLng, 2)
    assert.equal(readerPoint.pins[0].lat, undefined)
    assert.equal(readerPoint.pins[0].routeSampleId, undefined)
    await sync(operation('pin-edit', sharePoint.revision, {
      title: 'Corrected water stop', type: 'spot', routeSampleId: routePoint.id, locationSource: 'route', shareDirections: false,
    }, pin))
    const revokedPoint = (await call(reader, '/state', 'GET', undefined, 200)).trips.find(t => t.id === offlineId)
    assert.equal(revokedPoint.pins[0].directionLat, undefined)
    await call(author, '/trips/' + offlineId, 'DELETE')
    await sync(operation('rename', finished.revision, { title: 'Old draft', destination: 'Goa' }), 409)
    assert.deepEqual(await sync(finish), archived)
    await processPhotoCleanup()

    // A plan can be created independently while another trip is active.
    const underway = await call(author, '/trips', 'POST', { title: 'Underway', destination: 'Goa' }, 201)
    const independentId = randomUUID()
    const getIndependent = async () => (await call(author, '/state', 'GET', undefined, 200)).trips.find(t => t.id === independentId)
    const independentChange = async (kind, body = {}, stopId, status = 200) => {
      const current = await getIndependent()
      return call(author, '/sync', 'POST', {
        ownerId: author,
        operation: {
          id: randomUUID(), kind, tripId: independentId, stopId, body,
          expectedRevision: current?.revision ?? null, createdAt: '2026-12-20T05:00:00.000Z',
        },
      }, status)
    }
    const createPlanRequest = {
      ownerId: author,
      operation: {
        id: randomUUID(), kind: 'plan-create', tripId: independentId, expectedRevision: null,
        body: { title: 'Future journey', destination: 'Kerala', planStart: '2027-02-27', planDays: 3 },
        createdAt: '2026-12-20T05:00:00.000Z',
      },
    }
    const planReceipt = await call(author, '/sync', 'POST', createPlanRequest, 200)
    assert.deepEqual(await call(author, '/sync', 'POST', createPlanRequest, 200), planReceipt)
    assert.equal((await getIndependent()).planEnd, '2027-03-01')
    const lateStop = randomUUID()
    const addStopRequest = {
      ownerId: author,
      operation: {
        id: randomUUID(), kind: 'stop-add', tripId: independentId, stopId: lateStop,
        expectedRevision: planReceipt.revision, body: { title: 'Hill walk', type: 'spot', day: 3 },
        createdAt: '2026-12-20T05:00:00.000Z',
      },
    }
    const stopReceipt = await call(author, '/sync', 'POST', addStopRequest, 200)
    assert.deepEqual(await call(author, '/sync', 'POST', addStopRequest, 200), stopReceipt)
    assert.equal((await getIndependent()).plannedStops.length, 1)
    await independentChange('plan-schedule', { planStart: '2027-02-27', planDays: 2 }, undefined, 409)
    await independentChange('stop-edit', { title: 'Hill walk', type: 'spot', day: 2 }, lateStop)
    await independentChange('plan-schedule', { planStart: '2027-02-27', planDays: 2 })
    assert.equal((await getIndependent()).planEnd, '2027-02-28')
    await independentChange('start', {}, undefined, 409)
    await call(author, '/trips/' + underway.id, 'DELETE')
    await independentChange('start')
    await independentChange('stop-status', { visitStatus: 'visited' }, lateStop)
    await independentChange('finish')
    const finishedPlan = await getIndependent()
    assert.equal(finishedPlan.status, 'archived')
    assert.equal(finishedPlan.planStart, '2027-02-27')
    assert.equal(finishedPlan.plannedStops[0].day, 2)
    assert.equal(finishedPlan.plannedStops[0].visitStatus, 'visited')
    assert.equal(finishedPlan.pins.length, 0)
    await independentChange('delete')

    // Older clients may still submit pin edits against a migrated planned stop.
    const legacyPlan = randomUUID()
    const legacyPin = randomUUID()
    await db.query("INSERT INTO trips(id,owner,title,destination,status,planned_days) VALUES($1,$2,'Legacy plan','Goa','draft',4)", [legacyPlan, author])
    await db.query('INSERT INTO planned_stops(id,trip,day,position,entry) VALUES($1,$2,4,1,$3)', [legacyPin, legacyPlan, JSON.stringify({ title: 'Legacy stop', type: 'spot', sourceAuthor: reader, photoId: 'tredit/synthetic-migration' })])
    const migrated = (await call(author, '/state', 'GET', undefined, 200)).trips.find(t => t.id === legacyPlan)
    assert.equal(migrated.planDays, 4)
    assert.equal(migrated.pins.length, 0)
    assert.equal(migrated.plannedStops[0].id, legacyPin)
    assert.equal(migrated.plannedStops[0].sourceAuthor, reader)
    assert.equal(migrated.plannedStops[0].hasPhoto, true)
    await call(author, '/sync', 'POST', {
      ownerId: author,
      operation: {
        id: randomUUID(), kind: 'pin-edit', tripId: legacyPlan, pinId: legacyPin,
        expectedRevision: migrated.revision, body: { title: 'Updated legacy stop', type: 'spot', lat: 12, lng: 77 },
        createdAt: '2026-12-20T05:00:00Z',
      },
    }, 200)
    const migratedEdit = (await call(author, '/state', 'GET', undefined, 200)).trips.find(t => t.id === legacyPlan)
    assert.equal(migratedEdit.plannedStops[0].title, 'Updated legacy stop')
    assert.equal(migratedEdit.plannedStops[0].sourceAuthor, reader)
    assert.equal(migratedEdit.plannedStops[0].hasPhoto, true)
    assert.equal(migratedEdit.plannedStops[0].lat, 12)
    assert.equal(migratedEdit.plannedStops[0].lng, 77)
    await call(author, '/trips/' + legacyPlan, 'DELETE')
    await processPhotoCleanup()

    // Earlier route data has valid coordinates but no reliable day or pause metadata.
    const earlierTrip = await call(author, '/trips', 'POST', { title: 'Earlier route', destination: 'Goa' }, 201)
    await db.query('INSERT INTO route_points(trip,latitude,longitude) VALUES($1,10,20)', [earlierTrip.id])
    const earlierRoute = await call(author, '/trips/' + earlierTrip.id + '/route?details=1', 'GET', undefined, 200)
    assert.equal(earlierRoute[0].day, null)
    assert.equal(earlierRoute[0].timestamp, null)
    assert.match(earlierRoute[0].id, /^legacy-/)
    await call(author, '/trips/' + earlierTrip.id, 'DELETE')

    // Review signals identify exact repeated contributions, repeated changes and concentrated voting.
    const duplicateTrip = await call(author, '/trips', 'POST', { title: 'Duplicate fixture', destination: 'Test destination' }, 201)
    const duplicateBase = '/trips/' + duplicateTrip.id
    for (const title of ['First repeated tip', 'Second repeated tip']) {
      await call(author, duplicateBase + '/pins', 'POST', { title, type: 'spot', ethicalNote: 'Bring a refillable bottle', locationName: 'Test stop', tipCategory: 'water' }, 201)
    }
    await call(author, duplicateBase + '/finish', 'POST', {})
    await call(author, duplicateBase + '/visibility', 'PUT', { published: true })
    const duplicatePins = (await call(author, '/state', 'GET', undefined, 200)).trips.find(trip => trip.id === duplicateTrip.id).pins
    assert.equal((await db.query("SELECT count(*)::int AS count FROM recognition_signals WHERE kind='duplicate-tip' AND subject=ANY($1)", [duplicatePins.map(pin => pin.id)])).rows[0].count, 2)
    for (let i = 0; i < 5; i++) {
      const voter = randomUUID()
      additionalReaders.push(voter)
      await call(voter, '/profile', 'POST', { name: 'Synthetic reader' })
      for (const pin of duplicatePins) await call(voter, '/pins/' + pin.id + '/helpful', 'PUT', { enabled: true })
    }
    assert.equal((await db.query("SELECT 1 FROM recognition_signals WHERE kind='vote-burst' AND subject=$1", [author])).rowCount, 1)
    const voter = additionalReaders[0]
    const repeatedPath = '/pins/' + duplicatePins[0].id + '/helpful'
    for (let i = 0; i < 2; i++) {
      await call(voter, repeatedPath, 'PUT', { enabled: false })
      await call(voter, repeatedPath, 'PUT', { enabled: true })
    }
    assert.equal((await db.query("SELECT 1 FROM recognition_signals WHERE kind='repeated-action' AND subject=$1", [voter])).rowCount, 1)
    await db.query(`INSERT INTO recognition_activity(actor,author,pin,kind,enabled)
      SELECT $1,$2,$3,'helpful',true FROM generate_series(1,30)`, [voter, author, duplicatePins[0].id])
    await call(voter, repeatedPath, 'PUT', { enabled: false })
    await call(voter, repeatedPath, 'PUT', { enabled: true }, 429)
    assert.equal((await db.query("SELECT 1 FROM recognition_signals WHERE kind='action-rate' AND subject=$1", [voter])).rowCount, 1)
    await call(author, duplicateBase, 'DELETE')

    // A public entry can be reported, reviewed, hidden and restored without exposing private diary data.
    const moderator = additionalReaders[0], reviewer = additionalReaders[1]
    await db.query('INSERT INTO moderators(traveller) SELECT unnest($1::text[])', [[author, moderator, reviewer]])
    const trustTrip = await call(author, '/trips', 'POST', { title: 'Trust fixture', destination: 'Goa' }, 201)
    const trustBase = '/trips/' + trustTrip.id
    const advice = { title: 'Refill tap', type: 'spot', locationName: 'Beach entrance', ethicalNote: 'Check with the host before refilling', tipCategory: 'water', observedOn: '2026-01-12', lat: 1, lng: 2, shareDirections: true }
    await call(author, trustBase + '/pins', 'POST', { ...advice, photo: image }, 201)
    await call(author, trustBase + '/pins', 'POST', { title: 'Other public entry', type: 'note', lat:1.01,lng:2.01,shareDirections:false }, 201)
    const ownTrustTrip = async () => (await call(author, '/state', 'GET', undefined, 200)).trips.find(trip => trip.id === trustTrip.id)
    const reportedPin = (await ownTrustTrip()).pins[0].id
    const reportPath = '/pins/' + reportedPin + '/report'
    const reportBody = { kind: 'outdated', details: 'The refill point may have closed.' }
    await call(reader, reportPath, 'POST', reportBody, 404)
    await call(author, trustBase + '/finish', 'POST', {})
    await call(author, trustBase + '/visibility', 'PUT', { published: true })
    await call(author, reportPath, 'POST', reportBody, 404)
    await call(reader, reportPath, 'POST', { ...reportBody, kind: 'unknown' }, 400)
    await call(reader, '/pins/' + reportedPin + '/helpful', 'PUT', { enabled: true })
    await call(reader, '/pins/' + reportedPin + '/confirmation', 'PUT', { enabled: true })
    const publicTrust = async () => (await call(reader, '/state', 'GET', undefined, 200)).trips.find(trip => trip.id === trustTrip.id)
    assert.equal((await publicTrust()).pins[0].observedOn, advice.observedOn)
    assert.ok((await publicTrust()).pins[0].lastConfirmedAt)
    const report = await call(reader, reportPath, 'POST', reportBody, 201)
    assert.deepEqual(await call(reader, reportPath, 'POST', reportBody, 201), report)
    await call(reader, reportPath, 'POST', { kind: 'correction', details: 'Different report' }, 409)
    await call(reader, '/moderation', 'GET', undefined, 403)
    const authorTrust = await call(author, '/trust', 'GET', undefined, 200)
    assert.equal(authorTrust.received.find(item => item.id === report.id).details, reportBody.details)
    assert.equal(authorTrust.received.find(item => item.id === report.id).reporter, undefined)
    assert.equal((await call(reader, '/trust', 'GET', undefined, 200)).sent[0].id, report.id)
    assert.equal((await call(author, '/moderation', 'GET', undefined, 200)).reports.some(item => item.id === report.id), false)
    const queue = async (actor = moderator) => call(actor, '/moderation', 'GET', undefined, 200)
    const reportInQueue = (await queue()).reports.find(item => item.id === report.id)
    assert.equal(reportInQueue.observedOn, advice.observedOn)
    assert.equal(reportInQueue.directionLat, 1)
    assert.equal(reportInQueue.hasPhoto, true)
    await call(reader, '/moderation/reports/' + report.id + '/photo', 'GET', undefined, 403)
    const { moderationPhoto } = await import('../src/db/moderation.js')
    assert.ok(await moderationPhoto(moderator, report.id))
    const decision = { decision: 'correction_requested', note: 'Please verify the current access.', expectedVersion: reportInQueue.version }
    await call(author, '/moderation/reports/' + report.id, 'PUT', decision, 403)
    await call(moderator, '/moderation/reports/' + report.id, 'PUT', decision)
    assert.equal((await publicTrust()).pins[0].moderationState, 'correction_requested')
    assert.equal((await ownTrustTrip()).treditScore, 1)
    const firstAppeal = await call(author, '/trust/reports/' + report.id + '/appeal', 'POST', { details: 'The access information was checked.' }, 201)
    const appealQueue = (await queue(reviewer)).appeals.find(item => item.id === firstAppeal.id)
    await call(reviewer, '/moderation/appeals/' + firstAppeal.id, 'PUT', { decision: 'accepted', note: 'Reviewed the current advice.', expectedVersion: appealQueue.version })
    assert.equal((await publicTrust()).pins[0].moderationState, 'visible')

    const harmful = await call(reader, reportPath, 'POST', { kind: 'sensitive', details: 'This report is private to reviewers.' }, 201)
    await call(author, trustBase + '/visibility', 'PUT', { published: false })
    const privatePending = (await queue()).reports.find(item => item.id === harmful.id)
    assert.equal(privatePending.title, null)
    assert.equal(privatePending.version, null)
    assert.equal(privatePending.hasPhoto, false)
    await assert.rejects(moderationPhoto(moderator, harmful.id), error => error.status === 404)
    await call(author, trustBase + '/visibility', 'PUT', { published: true })
    const oldVersion = (await queue()).reports.find(item => item.id === harmful.id).version
    await call(author, trustBase + '/pins/' + reportedPin, 'PATCH', { ...advice, note: 'Updated note' })
    await call(moderator, '/moderation/reports/' + harmful.id, 'PUT', { decision: 'hidden', note: 'Hide while reviewing sensitive content.', expectedVersion: oldVersion }, 409)
    const currentVersion = (await queue()).reports.find(item => item.id === harmful.id).version
    await call(moderator, '/moderation/reports/' + harmful.id, 'PUT', { decision: 'hidden', note: 'Hide while reviewing sensitive content.', expectedVersion: currentVersion })
    assert.equal((await ownTrustTrip()).pins[0].moderationState, 'hidden')
    assert.equal((await ownTrustTrip()).treditScore, 0)
    assert.equal((await publicTrust()).pins.some(pin => pin.id === reportedPin), false)
    assert.equal((await publicTrust()).pins.length, 1)
    await call(reader, '/pins/' + reportedPin + '/photo', 'GET', undefined, 404)
    await call(reader, '/pins/' + reportedPin + '/helpful', 'PUT', { enabled: true }, 404)
    await call(reader, '/pins/' + reportedPin + '/confirmation', 'PUT', { enabled: true }, 404)
    await call(reader, reportPath, 'POST', reportBody, 404)
    assert.equal((await call(author, '/recognition', 'GET', undefined, 200)).contributions.some(item => item.pinId === reportedPin), false)
    const importedModerated = await call(reader, trustBase + '/import', 'POST', {}, 201)
    const importedState = (await call(reader, '/state', 'GET', undefined, 200)).trips.find(trip => trip.id === importedModerated.id)
    assert.deepEqual(importedState.plannedStops.map(stop => stop.title), ['Other public entry'])
    await call(reader, '/trips/' + importedModerated.id, 'DELETE')
    const receivedHidden = (await call(author, '/trust', 'GET', undefined, 200)).received.find(item => item.id === harmful.id)
    assert.equal(receivedHidden.details, null)
    assert.equal(receivedHidden.canAppeal, true)
    await call(reader, '/trust/reports/' + harmful.id + '/appeal', 'POST', { details: 'Not my entry' }, 404)
    await call(author, trustBase + '/visibility', 'PUT', { published: false })
    const secondAppeal = await call(author, '/trust/reports/' + harmful.id + '/appeal', 'POST', { details: 'Please reconsider the current entry.' }, 201)
    const pendingAppeal = (await queue(reviewer)).appeals.find(item => item.id === secondAppeal.id)
    assert.equal(pendingAppeal.title, advice.title)
    await call(author, '/moderation/appeals/' + secondAppeal.id, 'PUT', { decision: 'accepted', note: 'Restore', expectedVersion: pendingAppeal.version }, 403)
    await call(reviewer, '/moderation/appeals/' + secondAppeal.id, 'PUT', { decision: 'rejected', note: 'More information required.', expectedVersion: pendingAppeal.version })
    assert.equal((await ownTrustTrip()).pins[0].moderationState, 'hidden')
    const thirdAppeal = await call(author, '/trust/reports/' + harmful.id + '/appeal', 'POST', { details: 'The place information has been reviewed again.' }, 201)
    const finalAppeal = (await queue(reviewer)).appeals.find(item => item.id === thirdAppeal.id)
    await call(reviewer, '/moderation/appeals/' + thirdAppeal.id, 'PUT', { decision: 'accepted', note: 'Current entry reviewed.', expectedVersion: finalAppeal.version })
    assert.equal((await ownTrustTrip()).pins[0].moderationState, 'visible')
    assert.equal(await publicTrust(), undefined)
    await call(author, trustBase + '/visibility', 'PUT', { published: true })
    assert.equal((await publicTrust()).pins.length, 2)
    assert.equal((await ownTrustTrip()).treditScore, 1)
    // Community spots have independent discovery, explicit consent and idempotent publication.
    const spotId = randomUUID()
    const spotBody = { id: spotId, title: 'Map refill point', place: 'Goa map fixture', category: 'water', advice: 'Ask staff about refill availability.', details: 'Availability unknown.', observedOn: '2026-01-12', lat: 15, lng: 74, publicLocation: true }
    await call(author, '/spots', 'POST', { ...spotBody, publicLocation: false }, 400)
    const uploadCount = uploaded.length
    await call(author, '/spots', 'POST', { ...spotBody, photo: image }, 201)
    await call(author, '/spots', 'POST', { ...spotBody, photo: image }, 201)
    assert.equal(uploaded.length, uploadCount + 1)
    const spot = await call(reader, '/spots/' + spotId, 'GET', undefined, 200)
    assert.equal(spot.title, spotBody.title)
    assert.equal(spot.lat, 15)
    assert.equal(spot.hasPhoto, true)
    const { spotPhoto } = await import('../src/db/spots.js')
    assert.equal(await spotPhoto(reader, spotId), uploaded.at(-1))
    assert.equal((await call(author, '/spots/mine', 'GET', undefined, 200)).length, 1)
    const { rows: [backing] } = await db.query('SELECT trip FROM pins WHERE id=$1', [spotId])
    assert.ok(!(await call(reader, '/state', 'GET', undefined, 200)).trips.some(trip => trip.id === backing.trip))
    await call(author, '/trips/' + backing.trip + '/route', 'GET', undefined, 404)
    const map = await call(reader, '/spots?bbox=14,73,16,75&zoom=10&category=water', 'GET', undefined, 200)
    assert.equal(map.clusters[0].spotId, spotId)
    assert.equal((await call(reader, '/spots/search?q=Goa', 'GET', undefined, 200))[0].id, spotId)
    assert.equal((await call(reader, '/spots/nearby?lat=15&lng=74&category=water', 'GET', undefined, 200))[0].id, spotId)
    await call(reader, '/spots?bbox=-80,-180,80,180&zoom=19', 'GET', undefined, 400)
    await call(reader, '/pins/' + spotId + '/helpful', 'PUT', { enabled: true })
    await call(reader, '/pins/' + spotId + '/confirmation', 'PUT', { enabled: true })
    assert.equal((await call(author, '/state', 'GET', undefined, 200)).spotScore, 1)
    const secondId = randomUUID()
    await call(reader, '/spots', 'POST', { ...spotBody, id: secondId, sourcePinId: reportedPin }, 404)
    await call(author, trustBase + '/visibility', 'PUT', { published: false })
    await call(author, '/spots', 'POST', { ...spotBody, id: secondId, sourcePinId: reportedPin, title: 'Shared refill note' }, 201)
    const linkedSpot = await call(reader, '/spots/' + secondId, 'GET', undefined, 200)
    for (const [sort,first] of [['helpful',spotId],['newest',secondId]]) {
      const results=await call(reader,'/spots?bbox=14.99999,73.99999,15.00001,74.00001&zoom=19&sort='+sort,'GET',undefined,200)
      assert.equal(results.clusters[0].spotId,first)
      const list=await call(reader,'/discovery/entries?sort='+sort,'GET',undefined,200)
      assert.equal(list.entries.filter(item=>[spotId,secondId].includes(item.id))[0].id,first)
    }
    assert.equal(linkedSpot.fromDiary, true)
    assert.equal(linkedSpot.sourceDiaryId, null)
    assert.equal(linkedSpot.sourcePinId, null)
    assert.ok(linkedSpot.sourceAuthor)
    await call(reader, '/pins/' + secondId + '/helpful', 'PUT', { enabled: true }, 404)
    await call(reader, '/pins/' + secondId + '/confirmation', 'PUT', { enabled: true })
    const closeMap = await call(reader, '/spots?bbox=14.99999,73.99999,15.00001,74.00001&zoom=19', 'GET', undefined, 200)
    assert.equal(closeMap.clusters.length, 2)
    await call(author, '/spots', 'POST', { ...spotBody, id: randomUUID(), sourcePinId: reportedPin }, 409)
    await call(author, '/spots/' + spotId, 'PATCH', { ...spotBody, expectedRevision: spot.revision, advice: 'Ask again before visiting.' })
    assert.equal((await call(reader, '/spots/' + spotId, 'GET', undefined, 200)).votes, 0)
    await call(author, '/spots/' + spotId + '/visibility', 'PUT', { published: false })
    await call(reader, '/spots/' + spotId, 'GET', undefined, 404)
    await assert.rejects(() => spotPhoto(reader, spotId), { status: 404 })
    await call(author, '/spots/' + spotId + '/visibility', 'PUT', { published: true })
    const closure = await call(reader, '/pins/' + spotId + '/report', 'POST', { kind: 'outdated', details: 'This spot has closed.' }, 201)
    const spotReview = (await queue()).reports.find(item => item.id === closure.id)
    assert.equal(spotReview.title, spotBody.title)
    await call(moderator, '/moderation/reports/' + closure.id, 'PUT', { decision: 'hidden', note: 'Closure confirmed.', expectedVersion: spotReview.version })
    await call(reader, '/spots/' + spotId, 'GET', undefined, 404)
    await call(author, trustBase + '/visibility', 'PUT', { published: true })

    // Catalog search, per-entry saves, source-attributed plan reuse and shared point privacy.
    const catalog = await call(reader, '/catalog?featured=1', 'GET', undefined, 200)
    assert.equal(catalog.length, 6)
    const agra=await call(reader,'/catalog/agra','GET',undefined,200)
    assert.ok(agra.guide[0].places.includes('Taj Mahal'))
    assert.ok((await call(reader, '/catalog?q=Hawa', 'GET', undefined, 200)).some(place => place.kind==='landmark'))
    assert.ok((await call(reader, '/catalog?q=Jagat', 'GET', undefined, 200)).some(place => place.kind==='village'))
    const destination = await call(reader, '/catalog/goa', 'GET', undefined, 200)
    assert.ok(destination.guide[0].source.startsWith('https://'))
    const {upsertCatalog}=await import('../src/db/catalog.js')
    const revised={...destination,aliases:'test catalog updated',guide:destination.guide,name:'Goa test'}
    await upsertCatalog(db,[revised],true)
    assert.equal((await call(reader,'/catalog/goa','GET',undefined,200)).name,'Goa test')
    await call(reader,'/discovery/entries/'+reportedPin+'/saved','PUT',{enabled:true})
    await call(reader,'/discovery/entries/'+reportedPin+'/saved','PUT',{enabled:true})
    await call(reader,'/discovery/entries/'+secondId+'/saved','PUT',{enabled:true})
    assert.equal((await call(reader,'/discovery/saved/ids','GET',undefined,200)).length,2)
    assert.equal((await call(author,'/discovery/saved/ids','GET',undefined,200)).length,0)
    assert.ok((await call(reader,'/discovery/entries?q=refill%20Goa','GET',undefined,200)).entries.some(entry=>entry.id===reportedPin))
    await call(reader,'/discovery/entries/'+spotId+'/saved','PUT',{enabled:true},404)
    const planIdForSave=randomUUID(),savedStop=randomUUID()
    await db.query("INSERT INTO trips(id,owner,title,destination,status,planned_days) VALUES($1,$2,'Saved plan','Goa','draft',2)",[planIdForSave,reader])
    const planBody={tripId:planIdForSave,day:2,stopId:savedStop}
    await call(author,'/discovery/entries/'+reportedPin+'/plan','POST',planBody,404)
    await call(reader,'/discovery/entries/'+reportedPin+'/plan','POST',planBody)
    await call(reader,'/discovery/entries/'+reportedPin+'/plan','POST',planBody)
    const {rows: stops}=await db.query('SELECT entry,day FROM planned_stops WHERE trip=$1',[planIdForSave])
    assert.equal(stops.length,1)
    assert.equal(stops[0].entry.sourceAuthor,author)
    assert.equal(stops[0].entry.lat,undefined)
    assert.equal(stops[0].entry.photoId,undefined)
    await call(author,'/spots/'+secondId+'/visibility','PUT',{published:false})
    const otherPin=(await ownTrustTrip()).pins.find(pin=>pin.title==='Other public entry')
    const otherEntry=await call(reader,'/discovery/entries/'+otherPin.id,'GET',undefined,200)
    assert.equal(otherEntry.lat,null)
    assert.equal(otherEntry.lng,null)
    const sharedMap=await call(reader,'/spots?bbox=0.9,1.9,1.1,2.1&zoom=12','GET',undefined,200)
    assert.ok(sharedMap.clusters.some(item=>item.spotId===reportedPin && item.kind==='diary'))
    assert.ok(!sharedMap.clusters.some(item=>item.spotId===otherPin.id))
    await call(author,trustBase+'/pins/'+reportedPin,'PATCH',{...advice,shareDirections:false})
    assert.equal((await call(reader,'/discovery/entries/'+reportedPin,'GET',undefined,200)).lat,null)
    assert.ok(!(await call(reader,'/spots?bbox=0.9,1.9,1.1,2.1&zoom=12','GET',undefined,200)).clusters.some(item=>item.spotId===reportedPin))
    await call(author,trustBase+'/pins/'+reportedPin,'PATCH',advice)
    await call(author,trustBase+'/visibility','PUT',{published:false})
    assert.equal((await call(reader,'/spots?bbox=0.9,1.9,1.1,2.1&zoom=12','GET',undefined,200)).clusters.length,0)
    await call(reader,'/discovery/entries/'+reportedPin,'GET',undefined,404)
    const revoked=await call(reader,'/discovery/saved','GET',undefined,200)
    assert.equal(revoked.entries.length,0)
    assert.ok(revoked.unavailable.some(item=>item.id===reportedPin))
    await call(reader,'/discovery/entries/'+reportedPin+'/plan','POST',{...planBody,stopId:randomUUID()},404)
    await call(reader,'/discovery/entries/'+reportedPin+'/saved','PUT',{enabled:false})
    await call(author,trustBase+'/visibility','PUT',{published:true})
    await call(author,'/spots/'+secondId+'/visibility','PUT',{published:true})

    await db.query(`INSERT INTO tip_reports(reporter,author,trip,pin,kind,details,reported_version,status,decision)
      SELECT $1,$2,$3,$4,'outdated','Synthetic rate budget','fixture','resolved','dismissed' FROM generate_series(1,10)`, [reader, author, trustTrip.id, reportedPin])
    await call(reader, reportPath, 'POST', reportBody, 429)

    const signal = (await queue(moderator)).signals.find(item => item.kind === 'vote-burst' && item.subject === author)
    assert.ok(signal)
    await call(moderator, '/moderation/signals', 'PUT', { kind: signal.kind, subject: signal.subject, note: 'Reviewed demo activity.', expectedLastSeen: signal.lastSeen })
    assert.equal((await queue(moderator)).signals.some(item => item.kind === signal.kind && item.subject === signal.subject), false)
    await call(author, trustBase, 'DELETE')
    await call(reader, '/spots/' + secondId, 'GET', undefined, 404)
    // Profile visibility is opt-in, and each statistic and connection list is controllable.
    const profileBody={bio:'Independent traveller',interests:['Nature','Trains'],preferences:'Slow travel',isPublic:false,showStats:false,showFollowers:false,showFollowing:false,showPreferences:false}
    const autogenerated=await call(author,'/me/profile','GET',undefined,200)
    assert.match(autogenerated.handle,/^traveller_[0-9]+$/)
    await call(author,'/me/profile','PUT',{...profileBody,handle:'@Blue_Trail'})
    await call(reader,'/me/profile','PUT',{...profileBody,handle:'blue_trail'},409)
    await call(reader,'/me/profile','PUT',{...profileBody,handle:'traveller_999999'},409)
    await call(reader,'/travellers/@blue_trail/profile','GET',undefined,404)
    await call(author,'/me/profile','PUT',profileBody)
    assert.equal((await call(author,'/me/profile','GET',undefined,200)).bio,profileBody.bio)
    await call(reader,'/travellers/'+author+'/profile','GET',undefined,404)
    await call(author,'/me/profile','PUT',{...profileBody,isPublic:true})
    const publicProfile=await call(reader,'/travellers/'+author+'/profile','GET',undefined,200)
    assert.equal(publicProfile.bio,profileBody.bio)
    assert.equal((await call(reader,'/travellers/@Blue_Trail/profile','GET',undefined,200)).id,author)
    const authored=await call(reader,'/diaries?scope=published&contributor='+author,'GET',undefined,200)
    assert.ok(authored.trips.every(trip=>trip.createdByUserId===author && trip.visibility==='published'))
    const catalogue=await call(reader,'/catalog','GET',undefined,200)
    const countries=new Set(catalogue.map(place=>place.country))
    assert.equal(countries.size,10)
    for (const country of countries) if(country!=='India')assert.equal(catalogue.filter(place=>place.country===country).length,10)
    assert.equal(publicProfile.preferences,undefined)
    assert.equal(publicProfile.stats,undefined)
    assert.equal(publicProfile.followers,undefined)
    await call(author,'/me/profile','PUT',{...profileBody,isPublic:true,showPreferences:true,showStats:true,showFollowers:true})
    assert.ok((await call(reader,'/travellers/'+author+'/profile','GET',undefined,200)).stats)
    await call(reader,'/follows/'+author,'PUT',{enabled:true})
    assert.equal((await call(reader,'/travellers/@blue_trail/profile','GET',undefined,200)).followedByMe,true)
    assert.ok(!(await call(reviewer,'/travellers/'+author+'/profile','GET',undefined,200)).followers.some(person=>person.id===reader))
    assert.ok((await call(author,'/me/profile','GET',undefined,200)).followers.some(person=>person.id===reader))
    await call(reader,'/me/profile','PUT',{...profileBody,isPublic:true})
    assert.ok((await call(reviewer,'/travellers/'+author+'/profile','GET',undefined,200)).followers.some(person=>person.id===reader))
    const visitId=randomUUID(),visit={city:'Jaipur',region:'Rajasthan',country:'India',lat:26.9,lng:75.8,visitedOn:'2026-01-12'}
    await call(author,'/me/visits/'+visitId,'PUT',visit)
    await call(reader,'/me/visits/'+visitId,'PUT',visit,404)
    assert.ok((await call(author,'/me/visits','GET',undefined,200)).manual.some(item=>item.id===visitId))
    assert.ok(!(await call(reader,'/me/visits','GET',undefined,200)).manual.some(item=>item.id===visitId))

    // Private links are recipient-bound, expiring, revocable and revoked on publication change.
    const sharedDiary=randomUUID(),sharedPin=randomUUID()
    await db.query("INSERT INTO trips(id,owner,title,destination,status) VALUES($1,$2,'Private link fixture','Jaipur','archived')",[sharedDiary,author])
    await db.query('INSERT INTO pins(id,trip,day,entry) VALUES($1,$2,1,$3)',[sharedPin,sharedDiary,{type:'spot',title:'Private landmark',locationName:'Hawa Mahal',lat:26.9,lng:75.8,ethicalNote:'Respect residents.',tipCategory:'culture',shareDirections:true}])
    const sharedPath='/trips/'+sharedDiary
    const issued=await call(author,sharedPath+'/links','POST',{recipient:reader},201)
    assert.ok(/^[a-f0-9]{64}$/.test(issued.token))
    await call(reviewer,'/share-links/redeem','POST',{token:issued.token},404)
    await call(reader,sharedPath+'/access','GET',undefined,404)
    await call(reader,'/share-links/redeem','POST',{token:issued.token},200)
    const readShared=(await call(reader,'/state','GET',undefined,200)).trips.find(trip=>trip.id===sharedDiary)
    assert.equal(readShared.pins[0].directionLat,26.9)
    assert.equal(readShared.pins[0].lat,undefined)
    assert.ok((await call(author,'/me/visits','GET',undefined,200)).recorded.some(item=>item.id==='jaipur'))
    const [link]=await call(author,sharedPath+'/links','GET',undefined,200)
    assert.equal(link.token,undefined)
    await call(author,sharedPath+'/links/'+link.id,'DELETE')
    await call(reader,sharedPath+'/access','GET',undefined,404)
    await call(reader,'/share-links/redeem','POST',{token:issued.token},404)
    const secondLink=await call(author,sharedPath+'/links','POST',{recipient:reader},201)
    await call(reader,'/share-links/redeem','POST',{token:secondLink.token},200)
    await call(author,sharedPath+'/visibility','PUT',{published:true})
    await call(author,sharedPath+'/visibility','PUT',{published:false})
    await call(reader,'/share-links/redeem','POST',{token:secondLink.token},404)
    await call(reader,sharedPath+'/access','GET',undefined,404)
    const expiring=await call(author,sharedPath+'/links','POST',{recipient:reader},201)
    await db.query("UPDATE diary_links SET expires_at=now()-interval '1 second' WHERE trip=$1",[sharedDiary])
    await call(reader,'/share-links/redeem','POST',{token:expiring.token},404)

    // Viewer and editor access applies only to a draft; revisions and receipts protect concurrent edits.
    const collaborative=randomUUID(),collabStop=randomUUID()
    await db.query("INSERT INTO trips(id,owner,title,destination,status,planned_days) VALUES($1,$2,'Collaborative plan','Jaipur','draft',3)",[collaborative,author])
    const collabPath='/trips/'+collaborative
    await call(author,collabPath+'/collaborators','PUT',{recipient:reader,role:'viewer'})
    await call(author,collabPath+'/collaborators','PUT',{recipient:moderator,role:'editor'})
    const viewerPlan=(await call(reader,'/state','GET',undefined,200)).trips.find(trip=>trip.id===collaborative)
    assert.equal(viewerPlan.collaborationRole,'viewer')
    assert.equal(viewerPlan.planDays,3)
    await call(reviewer,collabPath+'/access','GET',undefined,404)
    const op={kind:'stop-add',stopId:collabStop,operationId:randomUUID(),expectedRevision:viewerPlan.revision,fields:{type:'spot',title:'Shared heritage stop',day:2,ethicalNote:'Respect local residents.'}}
    await call(reader,collabPath+'/collaborative-edit','POST',op,403)
    await call(moderator,collabPath+'/collaborative-edit','POST',op)
    await call(moderator,collabPath+'/collaborative-edit','POST',op)
    await call(moderator,collabPath+'/collaborative-edit','POST',{...op,stopId:randomUUID(),operationId:randomUUID()},409)
    const collabRead=(await call(reader,'/state','GET',undefined,200)).trips.find(trip=>trip.id===collaborative)
    assert.equal(collabRead.plannedStops.length,1)
    assert.equal(collabRead.plannedStops[0].title,'Shared heritage stop')
    await call(author,collabPath+'/collaborators','PUT',{recipient:moderator,role:null})
    await call(moderator,collabPath+'/collaborative-edit','POST',{...op,operationId:randomUUID()},403)
    await db.query("UPDATE trips SET status='archived' WHERE id=$1",[collaborative])
    await call(reader,collabPath+'/access','GET',undefined,404)

    // User reports and feedback are visible only to permitted reviewers.
    const userReport=await call(reader,'/travellers/'+author+'/report','POST',{reason:'spam',details:'Fictional integration report.'},201)
    await call(reader,'/moderation/travellers','GET',undefined,403)
    assert.ok(!(await call(author,'/moderation/travellers','GET',undefined,200)).some(item=>item.id===userReport.id))
    assert.ok((await call(moderator,'/moderation/travellers','GET',undefined,200)).some(item=>item.id===userReport.id))
    await call(author,'/moderation/travellers/'+userReport.id,'PUT',{note:'Unavailable to subject.'},404)
    await call(moderator,'/moderation/travellers/'+userReport.id,'PUT',{note:'Reviewed fictional report.'})
    assert.equal((await call(reader,'/me/traveller-reports','GET',undefined,200))[0].status,'resolved')
    await call(reader,'/me/interaction-feedback','PUT',{comments:true,questions:true,replies:false,notifications:'digest',feedback:'Test feedback'})
    assert.equal((await call(reader,'/me/interaction-feedback','GET',undefined,200)).notifications,'digest')
    assert.equal((await call(moderator,'/moderation/interaction-feedback','GET',undefined,200)).responses,1)

    // Blocking eliminates access across discovery, media, recognition, saving, sharing and following.
    await call(author,sharedPath+'/visibility','PUT',{published:true})
    await call(reader,'/follows/'+author,'PUT',{enabled:true})
    await call(reader,'/discovery/entries/'+sharedPin+'/saved','PUT',{enabled:true})
    await call(reader,'/travellers/'+author+'/block','PUT',{enabled:true})
    assert.ok((await call(reader,'/me/blocks','GET',undefined,200)).some(item=>item.id===author))
    await call(reader,sharedPath+'/access','GET',undefined,404)
    await call(reader,'/travellers/'+author+'/profile','GET',undefined,404)
    await call(reader,'/discovery/entries/'+sharedPin,'GET',undefined,404)
    await call(reader,'/discovery/entries/'+sharedPin+'/saved','PUT',{enabled:true},404)
    await call(reader,'/pins/'+sharedPin+'/helpful','PUT',{enabled:true},404)
    await call(author,'/follows/'+reader,'PUT',{enabled:true},404)
    await call(author,sharedPath+'/share','PUT',{recipient:reader,enabled:true},404)
    assert.ok(!(await call(reader,'/spots/search?q=Private%20landmark','GET',undefined,200)).some(item=>item.id===sharedPin))
    assert.ok(!(await call(reader,'/state','GET',undefined,200)).trips.some(trip=>trip.id===sharedDiary))
    await call(reader,'/travellers/'+author+'/block','PUT',{enabled:false})
    await call(reader,sharedPath+'/access','GET',undefined,200)
    assert.ok(!(await call(author,'/me/profile','GET',undefined,200)).followers.some(person=>person.id===reader))

    // Deletion removes account data, queues photos and identity cleanup, and anonymizes copies.
    const deleted=randomUUID()
    await call(deleted,'/profile','POST',{name:'Deletion fixture'})
    const deletionTrip=(await call(deleted,'/trips','POST',{title:'Deletion diary',destination:'Goa'},201)).id
    const deletionPath='/trips/'+deletionTrip
    await call(deleted,deletionPath+'/pins','POST',{title:'Photo memory',type:'spot',photo:image,lat:1,lng:2,ethicalNote:'Useful advice'},201)
    const deletePhoto=uploaded.at(-1)
    await call(deleted,deletionPath+'/route','POST',{lat:1,lng:2})
    await call(deleted,deletionPath+'/finish','POST',{})
    await call(deleted,deletionPath+'/visibility','PUT',{published:true})
    const copy=(await call(reader,deletionPath+'/import','POST',{},201)).id
    const records=await call(deleted,'/me/export','GET',undefined,200)
    assert.equal(records.trips.length,1)
    assert.equal(records.routePoints.length,1)
    assert.ok(records.pins[0].photoDownload)
    assert.equal(records.pins[0].entry.photoId,undefined)
    await call(deleted,'/me/account','DELETE',{confirmation:'wrong'},400)
    await call(deleted,'/me/account','DELETE',{confirmation:'DELETE MY ACCOUNT'},202)
    assert.equal((await db.query('SELECT 1 FROM travellers WHERE id=$1',[deleted])).rowCount,0)
    const importedAfterDeletion=(await call(reader,'/state','GET',undefined,200)).trips.find(trip=>trip.id===copy)
    assert.equal(importedAfterDeletion.plannedStops[0].sourceAuthor,'Deleted traveller')
    assert.equal(importedAfterDeletion.plannedStops[0].sourceUserId,undefined)
    await call(deleted,'/profile','POST',{name:'Deletion fixture'},410)
    const {processAccountDeletions,requestAccountDeletion}=await import('../src/db/accounts.js')
    const identities=[]
    await processAccountDeletions(async id=>identities.push(id))
    assert.deepEqual(identities,[deleted])
    await processPhotoCleanup()
    assert.ok(removed.includes(deletePhoto))
    assert.equal((await db.query('SELECT count(*)::int AS count FROM account_deletions WHERE clerk_id IS NOT NULL')).rows[0].count,0)
    const external=randomUUID()
    await call(external,'/profile','POST',{name:'External deletion fixture'})
    await requestAccountDeletion(external,'DELETE MY ACCOUNT',true)
    await requestAccountDeletion(external,'DELETE MY ACCOUNT',true)
    assert.equal((await db.query('SELECT 1 FROM travellers WHERE id=$1',[external])).rowCount,0)
    await call(external,'/profile','POST',{name:'External deletion fixture'},410)
  },
)
