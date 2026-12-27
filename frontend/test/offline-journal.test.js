import 'fake-indexeddb/auto'
import assert from 'node:assert/strict'
import test from 'node:test'
import { useStore } from '../src/store/useStore.js'
import { acknowledge, applyOperation, localTrips, mergeServer, mergeDiaryPage } from '../src/store/diaryJournal.js'
import { readJournal, rememberedAccount, writeEditor, readEditor, deleteEditor, listEditors } from '../src/store/offlineStorage.js'

const traveller = { id: 'first-traveller', name: 'First' }
const other = { id: 'second-traveller', name: 'Second' }

test('offline entries, photos and routes survive reopening and sync exactly once after a lost response', async (t) => {
  const storage = new Map()
  const originalNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator')
  const device = { onLine: true, storage: { estimate: async () => ({ usage: 0, quota: 100_000_000 }), persist: async () => true } }
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: device })
  globalThis.localStorage = {
    getItem: key => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, value),
    removeItem: key => storage.delete(key),
  }
  t.after(() => {
    useStore.getState().reset()
    Object.defineProperty(globalThis, 'navigator', originalNavigator)
    delete globalThis.localStorage
  })
  const receipts = new Map()
  const server = new Map()
  let signedIn = traveller
  let dropPinResponse = true
  let acceptedPins = 0
  let routeBatches=0
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    if (!device.onLine) throw new TypeError('Offline')
    const body = options.body ? JSON.parse(options.body) : {}
    assert.equal(options.headers['X-Tredit-Account'], signedIn.id)
    if (url === '/api/profile') {
      assert.equal(body.ownerId, signedIn.id)
      return new Response(null, { status: 204 })
    }
    if(url==='/api/session')return Response.json({viewerId:signedIn.id,paging:true,trips:server.get(signedIn.id)||[]})
    if(url.startsWith('/api/trips/')&&url.endsWith('/detail')){const trip=(server.get(signedIn.id)||[]).find(t=>url==='/api/trips/'+t.id+'/detail');return trip?Response.json(trip):Response.json({error:'Unavailable'},{status:404})}
    if(url==='/api/catalog?featured=1'||url==='/api/discovery/saved/ids')return Response.json([])
    if (url === '/api/state') return Response.json({ viewerId: signedIn.id, trips: server.get(signedIn.id) || [] })
    if(url==='/api/sync/route-batch'){
      routeBatches++
      assert.equal(body.operations.length,2)
      let trips=server.get(signedIn.id)||[]
      assert.equal(body.expectedRevision,trips.find(trip=>trip.id===body.operations[0].tripId).revision)
      const results=[]
      for(const op of body.operations){
        const revision=String(Number(trips.find(trip=>trip.id===op.tripId).revision)+1)
        trips=applyOperation(trips,op,signedIn,true).map(trip=>trip.id===op.tripId?{...trip,revision}:trip)
        const result={revision,deleted:false};receipts.set(op.id,result);results.push(result)
      }
      server.set(signedIn.id,trips)
      return Response.json({results})
    }
    assert.equal(url, '/api/sync')
    assert.equal(body.ownerId, signedIn.id)
    const op = body.operation
    if (receipts.has(op.id)) return Response.json(receipts.get(op.id))
    const trips = server.get(signedIn.id) || []
    const baseline = trips.find(trip => trip.id === op.tripId)?.revision ?? null
    assert.equal(op.expectedRevision, baseline)
    const revision = String(Number(baseline ?? -1) + 1)
    const changed = applyOperation(trips, op, signedIn, true).map(trip =>
      trip.id === op.tripId ? { ...trip, revision } : trip,
    )
    server.set(signedIn.id, changed)
    const result = { revision, deleted: false }
    receipts.set(op.id, result)
    if (op.kind === 'pin-add') {
      acceptedPins++
      if (dropPinResponse) {
        dropPinResponse = false
        throw new TypeError('The response was lost after commit')
      }
    }
    return Response.json(result)
  })
  await useStore.getState().open(traveller)
  assert.equal(rememberedAccount(), traveller.id)
  const workingFetch = globalThis.fetch
  globalThis.fetch = async () => new Response(null, {status:503})
  await useStore.getState().open(traveller)
  assert.equal(useStore.getState().syncStatus, 'failed')
  globalThis.fetch = workingFetch
  const retry = useStore.getState().reconnect()
  assert.equal(useStore.getState().syncStatus, 'syncing')
  await retry
  assert.equal(useStore.getState().syncStatus, 'saved')
  device.onLine = false
  assert.equal(await useStore.getState().startTrip({ title: 'Offline trip', destination: 'Goa' }), true)
  const tripId = useStore.getState().activeTrip.id
  const pinId = crypto.randomUUID()
  assert.equal(await useStore.getState().addPin({
    clientId: pinId, title: 'Refill', type: 'spot', photo: 'data:image/png;base64,AAAA',
  }), true)
  useStore.getState().resumeRecording()
  await useStore.getState().addRoutePoint([12, 77])
  await useStore.getState().addRoutePoint([12.001, 77.001])
  useStore.getState().pauseRecording()
  await useStore.getState().addRoutePoint([13, 78])
  assert.equal(await useStore.getState().endDay(), true)
  assert.equal(await useStore.getState().finishTrip(), true)
  assert.equal(useStore.getState().pendingCount, 6)
  useStore.getState().reset()
  await useStore.getState().openOffline(traveller.id)
  const draft = useStore.getState().trips.find(trip => trip.id === tripId)
  assert.equal(draft.status, 'archived')
  assert.deepEqual(draft.route, [[12, 77],[12.001,77.001]])
  assert.equal(draft.pins[0].id, pinId)
  assert.equal(draft.pins[0].localPhoto, 'data:image/png;base64,AAAA')
  assert.equal(useStore.getState().isRecording, false)
  await useStore.getState().openOffline(other.id)
  assert.equal(useStore.getState().ready, false)
  assert.equal(useStore.getState().trips.length, 0)

  device.onLine = true
  signedIn = other
  await useStore.getState().open(other)
  assert.equal(useStore.getState().pendingCount, 0)
  assert.equal(useStore.getState().trips.length, 0)
  assert.equal((await readJournal(traveller.id)).pending.length, 6)

  signedIn = traveller
  await useStore.getState().open(traveller)
  await useStore.getState().sync(true)
  assert.ok(useStore.getState().pendingCount > 0)
  assert.equal(useStore.getState().syncStatus, 'failed')
  await useStore.getState().sync(true)
  assert.equal(useStore.getState().pendingCount, 0)
  assert.equal(acceptedPins, 1)
  const synced = server.get(traveller.id)[0]
  assert.equal(synced.pins.length, 1)
  assert.equal(synced.status, 'archived')
  assert.deepEqual(synced.route, [[12, 77],[12.001,77.001]])
  assert.equal(routeBatches,1)
  assert.equal(synced.currentDay, 2)
})

test('a pending edit keeps its old baseline when the server diary changes or disappears', () => {
  const base = { id: 'trip', createdByUserId: traveller.id, title: 'Original', destination: 'Goa', pins: [], route: [], revision: '3' }
  const edit = { id: 'operation', tripId: 'trip', kind: 'rename', body: { title: 'Offline edit', destination: 'Goa' } }
  const journal = { owner: traveller, trips: [base], pending: [edit], blocked: null }
  for (const server of [[{ ...base, title: 'Remote edit', revision: '4' }], []]) {
    const merged = mergeServer(journal, server, traveller)
    assert.equal(merged.trips[0].revision, '3')
    assert.equal(localTrips(merged)[0].title, 'Offline edit')
    assert.equal(merged.pending[0].id, edit.id)
  }
})

test('editor drafts are keyed by account and trip', async () => {
  await writeEditor(traveller.id, 'trip:new', { title: 'Private draft', photo: 'data:image/png;base64,AAAA' })
  assert.equal((await readEditor(traveller.id, 'trip:new')).title, 'Private draft')
  assert.equal(await readEditor(other.id, 'trip:new'), undefined)
  assert.equal(await readEditor(traveller.id, 'another-trip:new'), undefined)
  assert.equal((await listEditors(traveller.id)).length, 1)
  assert.deepEqual(await listEditors(other.id), [])
  await deleteEditor(traveller.id, 'trip:new')
  assert.equal(await readEditor(traveller.id, 'trip:new'), undefined)
})

test('planned stops and actual diary entries remain distinct while offline changes are acknowledged', () => {
  const tripId = 'future-trip'
  function operation(kind, body = {}, stopId, pinId) {
    return { id: crypto.randomUUID(), kind, tripId, body, stopId, pinId, createdAt: '2027-01-10T05:00:00Z' }
  }
  const operations = [
    operation('plan-create', { title: 'Kerala plan', destination: 'Kerala', planStart: '2027-02-27', planDays: 3 }),
    operation('stop-add', { title: 'Beach', type: 'spot', day: 1 }, 'beach'),
    operation('stop-add', { title: 'Café', type: 'food', day: 3 }, 'cafe'),
    operation('stop-edit', { title: 'Café', type: 'food', day: 1 }, 'cafe'),
    operation('stop-order', { direction: 'up' }, 'cafe'),
    operation('plan-schedule', { planStart: '2027-02-27', planDays: 2 }),
    operation('start'),
    operation('stop-status', { visitStatus: 'skipped' }, 'beach'),
    operation('day', { day: 1 }),
    operation('pin-add', { title: 'Actual café visit', type: 'food', planStopId: 'cafe' }, undefined, 'entry'),
    operation('finish'),
  ]
  let journal = { owner: traveller, trips: [], pending: operations, blocked: null }
  function verify(trip) {
    assert.equal(trip.status, 'archived')
    assert.equal(trip.planEnd, '2027-02-28')
    assert.deepEqual(trip.plannedStops.map(stop => [stop.id, stop.title, stop.day, stop.visitStatus]), [
      ['cafe', 'Café', 1, 'visited'],
      ['beach', 'Beach', 1, 'skipped'],
    ])
    assert.deepEqual(trip.pins.map(pin => [pin.id, pin.title, pin.day, pin.planStopId]), [
      ['entry', 'Actual café visit', 2, 'cafe'],
    ])
  }
  verify(localTrips(journal)[0])
  for (const [index, op] of operations.entries()) journal = acknowledge(journal, op, { revision: String(index) })
  assert.equal(journal.pending.length, 0)
  verify(localTrips(journal)[0])
})

test('an older cached imported draft retains its attribution when projected as a plan', () => {
  const oldDraft = {
    id: 'old-plan', status: 'draft', createdByUserId: traveller.id, title: 'Imported plan', destination: 'Goa',
    pins: [{ id: 'copied', title: 'Water stop', type: 'spot', day: 3, sourceAuthor: other.name }],
    route: [], revision: '5',
  }
  const journal = {
    owner: traveller, trips: [oldDraft],
    pending: [{ id: 'old-edit', kind: 'pin-edit', tripId: 'old-plan', pinId: 'copied', body: { title: 'Updated stop', type: 'spot', lat: 12, lng: 77 } }],
  }
  const plan = localTrips(journal)[0]
  assert.equal(plan.planDays, 3)
  assert.equal(plan.pins.length, 0)
  assert.equal(plan.plannedStops[0].title, 'Updated stop')
  assert.equal(plan.plannedStops[0].sourceAuthor, other.name)
  assert.equal(plan.plannedStops[0].lat, 12)
  assert.equal(plan.plannedStops[0].lng, 77)
})

test('summary pages preserve loaded private content and the baseline of pending diary edits',()=>{
  const trip={id:'old',createdByUserId:traveller.id,title:'Old diary',destination:'Goa',status:'archived',visibility:'private',revision:'3',pins:[{id:'pin',title:'Memory'}],plannedStops:[],route:[[12,77]],routeSamples:[]}
  const journal={owner:traveller,trips:[trip],pending:[]}
  const summary={...trip,summary:true,revision:'4',title:'Remote title',pins:[],route:[]}
  const merged=mergeDiaryPage(journal,[summary],traveller)
  assert.equal(merged.trips[0].pins[0].title,'Memory')
  assert.equal(merged.trips[0].revision,'3')
  assert.equal(merged.trips[0].remoteRevision,'4')
  const operation={id:'op',tripId:'old',kind:'rename',body:{title:'My edit',destination:'Goa'}}
  const pending=mergeDiaryPage({...journal,pending:[operation]},[summary],traveller)
  assert.equal(pending.trips[0].revision,'3')
  assert.equal(localTrips(pending)[0].title,'My edit')
  const detail=mergeDiaryPage(merged,[{...trip,revision:'4',title:'Remote title',pins:[{id:'new',title:'New memory'}],route:[]}],traveller)
  assert.equal(detail.trips[0].pins[0].title,'New memory')
  assert.deepEqual(detail.trips[0].route,[[12,77]])
})
