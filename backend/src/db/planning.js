import { field, pinFields, reject } from '../diary-fields.js'
import { queuePhotoCleanup } from './photo-cleanup.js'

export const planKinds = new Set([
  'plan-create', 'plan-schedule', 'stop-add', 'stop-edit', 'stop-delete',
  'stop-order', 'stop-status',
])

export function scheduleFields(body) {
  const { planStart, planDays } = body
  if (!Number.isInteger(planDays) || planDays < 1 || planDays > 3660)
    reject('Choose a trip duration between 1 and 3660 days.')
  if (planStart != null && planStart !== '') {
    if (typeof planStart !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(planStart) || planStart.startsWith('0000'))
      reject('Choose a valid departure date.')
    const date = new Date(planStart + 'T00:00:00Z')
    if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== planStart)
      reject('Choose a valid departure date.')
    date.setUTCDate(date.getUTCDate() + planDays - 1)
    if (date.getUTCFullYear() > 9999) reject('The final planned day must be a valid calendar date.')
  }
  return { planStart: planStart || null, planDays }
}

function dayNumber(day, trip) {
  if (!Number.isInteger(day) || day < 1 || day > trip.planned_days)
    reject('Choose a day within your planned trip.')
  return day
}

async function getStop(client, tripId, stopId) {
  const { rows } = await client.query(
    'SELECT id,day,position,entry FROM planned_stops WHERE trip=$1 AND id=$2 FOR UPDATE',
    [tripId, stopId],
  )
  if (!rows.length) reject('This planned stop is no longer available.', 409)
  return rows[0]
}

async function nextPosition(client, tripId, day) {
  const { rows } = await client.query(
    'SELECT coalesce(max(position),0)+1 AS position FROM planned_stops WHERE trip=$1 AND day=$2',
    [tripId, day],
  )
  return rows[0].position
}

function stopFields(body, previous) {
  const { type, title, note, locationName, ethicalNote, tipCategory } = pinFields(body, previous)
  return { type, title, note, locationName, ethicalNote, tipCategory }
}

export async function applyPlanOperation(client, owner, op, trip, newPhoto, legacyPinEdit = false) {
  const { kind, tripId, stopId, body } = op
  if (kind === 'plan-create') {
    const { planStart, planDays } = scheduleFields(body)
    await client.query(
      "INSERT INTO trips(id,owner,title,destination,status,planned_start,planned_days) VALUES($1,$2,$3,$4,'draft',$5,$6)",
      [tripId, owner, field(body.title, 120, true), field(body.destination, 160, true), planStart, planDays],
    )
    return
  }
  if (kind === 'stop-status') {
    if (!['active', 'archived'].includes(trip.status)) reject('Start the trip before recording a visit.', 409)
    if (!['pending', 'visited', 'skipped'].includes(body.visitStatus)) reject('Choose a visit status.')
    await getStop(client, tripId, stopId)
    await client.query('UPDATE planned_stops SET visit_status=$2 WHERE id=$1', [stopId, body.visitStatus])
    return
  }
  if (trip.status !== 'draft') reject('The original itinerary is kept after departure.', 409)
  if (kind === 'plan-schedule') {
    const { planStart, planDays } = scheduleFields(body)
    const outside = await client.query('SELECT FROM planned_stops WHERE trip=$1 AND day>$2 LIMIT 1', [tripId, planDays])
    if (outside.rowCount) reject('Move or remove later stops before shortening this trip.', 409)
    await client.query('UPDATE trips SET planned_start=$2,planned_days=$3 WHERE id=$1', [tripId, planStart, planDays])
    return
  }
  if (kind === 'stop-add') {
    const day = dayNumber(body.day, trip)
    const position = await nextPosition(client, tripId, day)
    await client.query(
      'INSERT INTO planned_stops(id,trip,day,position,entry) VALUES($1,$2,$3,$4,$5)',
      [stopId, tripId, day, position, JSON.stringify(stopFields(body))],
    )
    return
  }
  const stop = await getStop(client, tripId, stopId)
  if (kind === 'stop-edit') {
    const day = dayNumber(body.day ?? stop.day, trip)
    const position = day === stop.day ? stop.position : await nextPosition(client, tripId, day)
    const entry = { ...stop.entry, ...stopFields(body, stop.entry) }
    if (legacyPinEdit) {
      const { lat, lng } = pinFields(body)
      Object.assign(entry, { lat, lng })
    }
    entry.photoId = newPhoto || (body.removePhoto ? undefined : stop.entry.photoId)
    await client.query('UPDATE planned_stops SET day=$2,position=$3,entry=$4 WHERE id=$1', [
      stopId, day, position, JSON.stringify(entry),
    ])
    if (stop.entry.photoId !== entry.photoId) await queuePhotoCleanup(client, [stop.entry.photoId])
  } else if (kind === 'stop-delete') {
    await queuePhotoCleanup(client, [stop.entry.photoId])
    await client.query('DELETE FROM planned_stops WHERE id=$1', [stopId])
  } else if (kind === 'stop-order') {
    if (!['up', 'down'].includes(body.direction)) reject('Choose a direction.')
    const { rows } = await client.query(
      'SELECT id FROM planned_stops WHERE trip=$1 AND day=$2 ORDER BY position,id FOR UPDATE',
      [tripId, stop.day],
    )
    const ids = rows.map(row => row.id)
    const index = ids.indexOf(stopId)
    const next = index + (body.direction === 'up' ? -1 : 1)
    if (next >= 0 && next < ids.length) {
      const other = ids[next]
      ids[next] = ids[index]
      ids[index] = other
      await client.query(
        'UPDATE planned_stops s SET position=ordered.n FROM unnest($1::uuid[]) WITH ORDINALITY AS ordered(id,n) WHERE s.id=ordered.id',
        [ids],
      )
    }
  }
}

export async function recordPlannedVisit(client, tripId, stopId) {
  if (typeof stopId !== 'string' || !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(stopId))
    reject('Invalid planned stop.')
  await getStop(client, tripId, stopId)
  await client.query("UPDATE planned_stops SET visit_status='visited' WHERE id=$1", [stopId])
}
