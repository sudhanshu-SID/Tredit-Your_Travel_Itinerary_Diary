import { db } from './index.js'
import { coordinates, reject } from '../diary-fields.js'

const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i

export function routeFields(body, tripDay, fallbackTimestamp) {
  coordinates(body.lat, body.lng)
  if (body.day != null && body.day !== tripDay) reject('The diary day changed. Review the route before syncing.', 409)
  if (body.segmentId != null && (typeof body.segmentId !== 'string' || !uuid.test(body.segmentId)))
    reject('Invalid recording segment.')
  if (body.accuracy != null && (!Number.isFinite(body.accuracy) || body.accuracy < 0 || body.accuracy > 100))
    reject('The recorded position is too inaccurate.')
  const timestamp = new Date(body.timestamp ?? fallbackTimestamp)
  if (!Number.isFinite(timestamp.getTime())) reject('Invalid route capture time.')
  return [body.lat, body.lng, tripDay, body.segmentId ?? null, timestamp.toISOString(), body.accuracy ?? null]
}

export async function insertRoutePoint(client, tripId, tripDay, body, fallbackTimestamp, sampleId = null) {
  await client.query(
    `INSERT INTO route_points(trip,latitude,longitude,day,segment,captured_at,accuracy_m,sample_id)
     VALUES($1,$2,$3,$4,$5,$6,$7,$8)`,
    [tripId, ...routeFields(body, tripDay, fallbackTimestamp), sampleId],
  )
}

export async function loadRouteSamples(client, tripId) {
  const { rows } = await client.query(
    `SELECT coalesce(sample_id::text,'legacy-'||id::text) AS id,latitude AS lat,longitude AS lng,
       day,segment AS "segmentId",captured_at AS timestamp,accuracy_m AS accuracy
     FROM route_points WHERE trip=$1 ORDER BY id`,
    [tripId],
  )
  return rows
}

export async function resolvePinLocation(client, tripId, entry) {
  if (!entry.routeSampleId) return entry
  const sampleId = entry.routeSampleId
  const legacy = /^legacy-\d+$/.test(sampleId)
  if (legacy && BigInt(sampleId.slice(7)) > 9223372036854775807n) reject('Invalid recorded location.')
  if (!legacy && !uuid.test(sampleId)) reject('Invalid recorded location.')
  const { rows } = await client.query(
    `SELECT latitude,longitude,accuracy_m FROM route_points WHERE trip=$1 AND ${legacy ? 'id=$2::bigint' : 'sample_id=$2::uuid'}`,
    [tripId, legacy ? sampleId.slice(7) : sampleId],
  )
  if (!rows.length) reject('This recorded location is unavailable in the diary.', 409)
  const sample = rows[0]
  return {
    ...entry, lat: sample.latitude, lng: sample.longitude, locationSource: 'route',
    locationAccuracy: sample.accuracy_m ?? undefined,
  }
}

export async function loadRoutePage(owner, tripId, query) {
  const after=String(query.after??'0')
  const limit=Number(query.limit??500)
  if(!/^\d{1,19}$/.test(after)||BigInt(after)>9223372036854775807n||!Number.isInteger(limit)||limit<1||limit>1000) reject('Invalid route page.')
  // One SQL statement sees a consistent trip revision and the corresponding samples.
  const {rows:[result]}=await db.query(`SELECT t.revision::text,
    coalesce((SELECT json_agg(row ORDER BY row.cursor::bigint) FROM (
      SELECT r.id::text cursor,coalesce(r.sample_id::text,'legacy-'||r.id::text) id,r.latitude lat,r.longitude lng,
        r.day,r.segment "segmentId",r.captured_at "timestamp",r.accuracy_m accuracy
      FROM route_points r WHERE r.trip=t.id AND r.id>$3::bigint ORDER BY r.id LIMIT $4
    ) row),'[]') AS samples FROM trips t WHERE t.owner=$1 AND t.id=$2 AND NOT t.is_spot`,[owner,tripId,after,limit+1])
  if(!result)reject('Diary unavailable.',404)
  const page=result.samples.slice(0,limit)
  return {revision:result.revision,samples:page.map(({cursor,...sample})=>sample),next:result.samples.length>limit?page.at(-1).cursor:null}
}
