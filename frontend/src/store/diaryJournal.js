import { planEndDate } from '../utils/planDates.js'
import { normalizeRouteSamples } from '../utils/routeGeometry.js'

function pinData(body, previous = {}) {
  const ethicalNote = body.ethicalNote || ''
  const category = body.tipCategory === undefined ? previous.tipCategory : body.tipCategory
  return {
    title: body.title.trim(),
    type: body.type,
    note: body.note || '',
    ethicalNote,
    tipCategory: ethicalNote.trim() && category ? category : null,
    observedOn: body.observedOn === undefined ? previous.observedOn ?? null : body.observedOn || null,
    locationName: body.locationName || '',
    lat: body.lat,
    lng: body.lng,
    routeSampleId: body.routeSampleId,
    locationSource: body.locationSource,
    locationAccuracy: body.locationAccuracy,
    shareDirections: body.shareDirections === true,
  }
}

function planFields(body) {
  return {
    planStart: body.planStart || null,
    planDays: body.planDays,
    planEnd: planEndDate(body.planStart, body.planDays),
  }
}

function normalizePlan(trip) {
  if (trip.plannedStops) return trip
  if (trip.status !== 'draft') return { ...trip, plannedStops: [] }
  // A cached upcoming diary from the preceding version still contains copied pins.
  const plannedStops = (trip.pins || []).map((pin, index) => ({
    ...pin, position: index + 1, visitStatus: 'pending',
  }))
  return {
    ...trip, pins: [], plannedStops,
    planDays: trip.planDays || Math.max(1, ...plannedStops.map(stop => stop.day)),
  }
}

const sortedStops = stops => [...stops].sort((a, b) => a.day - b.day || a.position - b.position)
const nextStopPosition = (stops, day) => Math.max(0, ...stops.filter(stop => stop.day === day).map(stop => stop.position)) + 1

function applyPlanChange(trip, op, acknowledged, legacyPinEdit = false) {
  const { kind, body, stopId } = op
  const stops = trip.plannedStops
  if (kind === 'plan-schedule') return { ...trip, ...planFields(body) }
  if (kind === 'stop-add') {
    if (stops.some(stop => stop.id === stopId)) return trip
    const stop = {
      ...pinData(body), id: stopId, day: body.day, position: nextStopPosition(stops, body.day), visitStatus: 'pending',
    }
    return { ...trip, plannedStops: sortedStops([...stops, stop]) }
  }
  if (kind === 'stop-delete') return { ...trip, plannedStops: stops.filter(stop => stop.id !== stopId) }
  if (kind === 'stop-status') return {
    ...trip,
    plannedStops: stops.map(stop => stop.id === stopId ? { ...stop, visitStatus: body.visitStatus } : stop),
  }
  if (kind === 'stop-edit') return {
    ...trip,
    plannedStops: sortedStops(stops.map(stop => {
      if (stop.id !== stopId) return stop
      const day = body.day ?? stop.day
      const updated = applyPinEdit(stop, op, acknowledged)
      return {
        ...updated, day,
        ...(legacyPinEdit ? {} : { lat: stop.lat, lng: stop.lng }),
        position: day === stop.day ? stop.position : nextStopPosition(stops, day),
      }
    })),
  }
  if (kind === 'stop-order') {
    const ordered = sortedStops(stops)
    const index = ordered.findIndex(stop => stop.id === stopId)
    const next = index + (body.direction === 'up' ? -1 : 1)
    if (index < 0 || ordered[next]?.day !== ordered[index].day) return trip
    const previous = ordered[index]
    ordered[index] = ordered[next]
    ordered[next] = previous
    return { ...trip, plannedStops: ordered.map((stop, index) => ({ ...stop, position: index + 1 })) }
  }
  return trip
}

function applyPinEdit(pin, op, acknowledged) {
  const { body } = op
  const edited = { ...pin, ...pinData(body, pin) }
  if (pin.ethicalNote !== edited.ethicalNote) Object.assign(edited, { votes: 0, voted: false, confirmations: 0, confirmed: false, lastConfirmedAt: null })
  if (body.photo) {
    edited.hasPhoto = true
    edited.localPhoto = acknowledged ? undefined : body.photo
    edited.photoVersion = op.id
  } else if (body.removePhoto) {
    edited.hasPhoto = false
    edited.localPhoto = undefined
    edited.photoVersion = undefined
  }
  return edited
}

export function applyOperation(trips, op, owner, acknowledged = false) {
  const { kind, tripId, pinId, body, createdAt } = op
  trips = trips.map(normalizePlan)
  if (kind === 'create' || kind === 'plan-create') {
    if (trips.some(trip => trip.id === tripId)) return trips
    return [{
      id: tripId, createdByUserId: owner.id, author: owner.name,
      title: body.title.trim(), destination: body.destination.trim(),
      status: kind === 'plan-create' ? 'draft' : 'active', visibility: 'private', startDate: createdAt,
      currentDay: 1, pins: [], plannedStops: [], days: [], route: [], routeSamples: [], routeComplete:true, treditScore: 0, revision: null,
      ...(kind === 'plan-create' ? planFields(body) : {}),
    }, ...trips]
  }
  if (kind === 'delete') return trips.filter(trip => trip.id !== tripId)
  return trips.map((trip) => {
    if (trip.id !== tripId) return trip
    if (kind.startsWith('stop-') || kind === 'plan-schedule') return applyPlanChange(trip, op, acknowledged)
    if (trip.status === 'draft' && ['pin-edit', 'pin-delete', 'pin-order'].includes(kind))
      return applyPlanChange(trip, { ...op, kind: kind.replace('pin-', 'stop-'), stopId: pinId }, acknowledged, kind === 'pin-edit')
    switch (kind) {
      case 'start':
        return { ...trip, status: 'active', startDate: createdAt }
      case 'rename':
        return { ...trip, title: body.title.trim(), destination: body.destination.trim() }
      case 'pin-add': {
        if (trip.pins.some(pin => pin.id === pinId)) return trip
        const pin = applyPinEdit({
          id: pinId, day: body.draftTime ? body.day : trip.currentDay, timestamp: body.draftTime || createdAt, votes: 0, voted: false,
          planStopId: body.planStopId,
        }, op, acknowledged)
        const pins = [...trip.pins, pin].sort((a, b) => a.day - b.day)
        const plannedStops = trip.plannedStops.map(stop =>
          stop.id === body.planStopId ? { ...stop, visitStatus: 'visited' } : stop,
        )
        return { ...trip, pins, plannedStops }
      }
      case 'pin-edit':
        return { ...trip, pins: trip.pins.map(pin => pin.id === pinId ? applyPinEdit(pin, op, acknowledged) : pin) }
      case 'pin-delete':
        return { ...trip, pins: trip.pins.filter(pin => pin.id !== pinId) }
      case 'pin-order': {
        const pins = [...trip.pins]
        const index = pins.findIndex(pin => pin.id === pinId)
        const next = index + (body.direction === 'up' ? -1 : 1)
        if (index >= 0 && pins[next]?.day === pins[index].day) {
          const old = pins[index]
          pins[index] = pins[next]
          pins[next] = old
        }
        return { ...trip, pins }
      }
      case 'route': {
        const samples = normalizeRouteSamples(trip.routeSamples, trip.route)
        if (samples.some(sample => sample.id === op.id)) return trip
        const point = {
          id: op.id, lat: body.lat, lng: body.lng, day: body.day ?? trip.currentDay,
          segmentId: body.segmentId ?? null, timestamp: body.timestamp || createdAt, accuracy: body.accuracy ?? null,
        }
        return { ...trip, route: [...samples.map(sample => [sample.lat, sample.lng]), [point.lat, point.lng]], routeSamples: [...samples, point] }
      }
      case 'day':
        return { ...trip, currentDay: trip.currentDay + 1 }
      case 'day-undo': {
        const previous = trip.currentDay - 1
        return {
          ...trip,
          currentDay: previous,
          pins: trip.pins.map(pin => pin.day === trip.currentDay ? { ...pin, day: previous } : pin),
          routeSamples: normalizeRouteSamples(trip.routeSamples, trip.route).map(sample =>
            sample.day === trip.currentDay ? { ...sample, day: previous, segmentId: sample.segmentId || op.id } : sample,
          ),
        }
      }
      case 'finish':
        return { ...trip, status: 'archived', endDate: createdAt }
      default:
        return trip
    }
  })
}

export function localTrips(journal) {
  const trips = journal.pending.reduce(
    (trips, op) => applyOperation(trips, op, journal.owner),
    journal.trips.map(normalizePlan),
  )
  return trips.map(trip => ({
    ...trip,
    treditScore: trip.visibility === 'published' ? trip.summary ? trip.treditScore || 0 : trip.pins.reduce((sum, pin) => sum + (pin.ethicalNote?.trim() && !pin.sourceAuthor && pin.moderationState !== 'hidden' ? pin.votes || 0 : 0), 0) : 0,
  }))
}

export function mergeServer(journal, serverTrips, owner) {
  const pendingIds = new Set(journal.pending.map(op => op.tripId))
  const existing = new Map(journal.trips.map(trip => [trip.id, trip]))
  const own = serverTrips.filter(trip => trip.createdByUserId === owner.id && !(journal.deletedTrips || []).includes(trip.id))
  // Keep the previous server revision for every diary with queued work.
  const trips = own.filter(trip => !pendingIds.has(trip.id)).map(trip => {
    const cached = existing.get(trip.id)
    if (cached?.revision && trip.revision && BigInt(cached.revision) > BigInt(trip.revision)) return cached
    if (trip.status === 'archived' && !trip.route.length && (cached?.route?.length || cached?.routeSamples?.length))
      return { ...trip, route: cached.route, routeSamples: cached.routeSamples }
    return trip
  })
  for (const trip of journal.trips) {
    if (pendingIds.has(trip.id)) trips.push(trip)
  }
  return { ...journal, owner, trips }
}

export function mergeDiaryPage(journal, records, owner) {
  const pendingIds = new Set(journal.pending.map(op => op.tripId))
  const trips = new Map(journal.trips.map(trip => [trip.id, trip]))
  for (const record of records) {
    if (record.createdByUserId !== owner.id || pendingIds.has(record.id) || (journal.deletedTrips || []).includes(record.id)) continue
    const cached = trips.get(record.id)
    if (cached?.revision && record.revision && BigInt(cached.revision) > BigInt(record.revision)) continue
    if (record.summary && cached && !cached.summary) {
      // A summary never removes previously downloaded memories or their revision.
      trips.set(record.id, {...cached, saved:record.saved, following:record.following,
        remoteRevision:record.revision===cached.revision?null:record.revision})
    } else if (!record.summary && cached && !record.route?.length) {
      trips.set(record.id,{...record,route:cached.route||[],routeSamples:cached.routeSamples||[],
        routeComplete:cached.revision===record.revision && cached.routeComplete===true,remoteRevision:null})
    } else trips.set(record.id,record)
  }
  return {...journal,owner,trips:[...trips.values()]}
}

export function acknowledge(journal, op, result) {
  if (journal.pending[0]?.id !== op.id) return journal
  const trips = applyOperation(journal.trips, op, journal.owner, true).map(trip =>
    trip.id === op.tripId ? { ...trip, revision: result.revision } : trip,
  )
  return {
    ...journal, trips, pending: journal.pending.slice(1), blocked: null,
    deletedTrips: op.kind === 'delete' ? [...(journal.deletedTrips || []), op.tripId] : journal.deletedTrips,
  }
}

export function captureOperation(path, method, body = {}, uuid = () => crypto.randomUUID()) {
  const parts = path.split('/').filter(Boolean)
  if (parts[0] !== 'trips') return null
  let kind, tripId = parts[1], pinId = parts[3], stopId
  if (tripId === 'plans' && method === 'POST' && parts.length === 2) {
    kind = 'plan-create'
    tripId = body.clientId || uuid()
  } else if (!tripId && method === 'POST') {
    kind = 'create'
    tripId = uuid()
  } else if (parts.length === 2) {
    if (method === 'PATCH') kind = 'rename'
    if (method === 'DELETE') kind = 'delete'
  } else if (parts[2] === 'plan' && method === 'PATCH') {
    kind = 'plan-schedule'
  } else if (parts[2] === 'stops') {
    stopId = parts[3]
    if (parts.length === 3 && method === 'POST') {
      kind = 'stop-add'
      stopId = body.clientId || uuid()
    } else if (parts.length === 4 && method === 'PATCH') kind = 'stop-edit'
    else if (parts.length === 4 && method === 'DELETE') kind = 'stop-delete'
    else if (parts[4] === 'order' && method === 'PUT') kind = 'stop-order'
    else if (parts[4] === 'status' && method === 'PUT') kind = 'stop-status'
  } else if (parts[2] === 'pins') {
    if (parts.length === 3 && method === 'POST') {
      kind = 'pin-add'
      pinId = body.clientId || uuid()
    } else if (parts.length === 4 && method === 'PATCH') kind = 'pin-edit'
    else if (parts.length === 4 && method === 'DELETE') kind = 'pin-delete'
    else if (parts[4] === 'order' && method === 'PUT') kind = 'pin-order'
  } else if (parts[2] === 'day' && parts[3] === 'undo' && method === 'POST') {
    kind = 'day-undo'
  } else if (method === 'POST' && ['start', 'route', 'day', 'finish'].includes(parts[2])) {
    kind = parts[2]
  }
  return kind ? { id: uuid(), kind, tripId, pinId, stopId, body, createdAt: new Date().toISOString() } : null
}
