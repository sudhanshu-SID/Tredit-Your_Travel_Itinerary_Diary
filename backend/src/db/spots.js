import { voteCount } from './discovery-order.js'
import { db, transaction } from './index.js'
import { coordinates, field, pinFields, reject } from '../diary-fields.js'
import { uploadPhoto } from '../photos.js'
import { queuePhotoCleanup, processPhotoCleanup } from './photo-cleanup.js'
import { detectDuplicateTips, resetTipRecognition } from './recognition.js'
import { spotSourceVisible } from './spot-visibility.js'

const categories = new Set(['water', 'waste', 'transport', 'local-economy', 'wildlife', 'culture', 'stays', 'accessibility'])
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i
const publicSpot = `t.published AND p.moderation_state<>'hidden' AND ${spotSourceVisible}`
const sharedDiary = `NOT t.is_spot AND t.published AND p.moderation_state<>'hidden'
  AND p.entry @> '{"shareDirections":true}' AND jsonb_typeof(p.entry->'lat')='number' AND jsonb_typeof(p.entry->'lng')='number'
  AND NOT EXISTS(SELECT 1 FROM community_spots copy JOIN pins cp ON cp.id=copy.pin JOIN trips ct ON ct.id=cp.trip
    WHERE copy.source_pin=p.id AND ct.published AND cp.moderation_state<>'hidden')`
const sharedPoint = "point((p.entry->>'lng')::float8,(p.entry->>'lat')::float8)"
const joins = 'FROM community_spots s JOIN pins p ON p.id=s.pin JOIN trips t ON t.id=p.trip JOIN travellers u ON u.id=t.owner'
const visibleFields = `s.pin AS id,t.owner AS "ownerId",u.name AS author,p.entry->>'title' AS title,p.entry->>'locationName' AS place,
  p.entry->>'ethicalNote' AS advice,p.entry->>'note' AS details,p.entry->>'observedOn' AS "observedOn",s.category,
  s.latitude AS lat,s.longitude AS lng,s.from_diary AS "fromDiary",p.entry->>'sourceAuthor' AS "sourceAuthor",
  p.entry ? 'photoId' AS "hasPhoto",md5(p.entry->>'photoId') AS "photoVersion",p.moderation_state AS "moderationState",t.published,
  ${spotSourceVisible} AS "sourceAvailable",t.revision::text AS revision,
  (SELECT count(*)::int FROM helpful h WHERE h.pin=p.id AND h.traveller<>t.owner) AS votes,
  EXISTS(SELECT FROM helpful h WHERE h.pin=p.id AND h.traveller=$1) AS voted,
  (SELECT count(*)::int FROM tip_confirmations c WHERE c.pin=p.id AND c.traveller<>t.owner) AS confirmations,
  EXISTS(SELECT FROM tip_confirmations c WHERE c.pin=p.id AND c.traveller=$1) AS confirmed,
  (SELECT max(c.confirmed_at) FROM tip_confirmations c WHERE c.pin=p.id) AS "lastConfirmedAt",
  (SELECT source.trip FROM pins source JOIN trips diary ON diary.id=source.trip WHERE source.id=s.source_pin AND diary.published AND source.moderation_state<>'hidden') AS "sourceDiaryId",
  (SELECT source.id FROM pins source JOIN trips diary ON diary.id=source.trip WHERE source.id=s.source_pin AND diary.published AND source.moderation_state<>'hidden') AS "sourcePinId"`

function validateId(id) {
  if (typeof id !== 'string' || !uuid.test(id)) reject('Invalid spot identifier.')
}

function spotFields(body) {
  if (!categories.has(body.category)) reject('Choose a practical spot category.')
  coordinates(body.lat, body.lng)
  return pinFields({ type: 'spot', title: body.title, locationName: field(body.place, 160, true),
    ethicalNote: field(body.advice, 2000, true), note: body.details, tipCategory: body.category,
    observedOn: body.observedOn, lat: body.lat, lng: body.lng, locationSource: 'map', shareDirections: true })
}

function searchText(entry) {
  return [entry.title, entry.locationName, entry.ethicalNote, entry.note, entry.tipCategory].join(' ')
}

async function ownedSpot(client, owner, id, lock = false) {
  if (lock) await client.query(`SELECT t.id FROM community_spots s JOIN pins p ON p.id=s.pin JOIN trips t ON t.id=p.trip WHERE s.pin=$1 AND t.owner=$2 FOR UPDATE OF t`, [id, owner])
  const { rows: [spot] } = await client.query(`SELECT t.id AS trip,t.revision::text,p.entry,s.from_diary,s.source_pin FROM community_spots s JOIN pins p ON p.id=s.pin JOIN trips t ON t.id=p.trip
    WHERE s.pin=$1 AND t.owner=$2${lock ? ' FOR UPDATE OF p,s' : ''}`, [id, owner])
  return spot
}

async function sourceAttribution(client, owner, sourcePin) {
  if (!sourcePin) return null
  validateId(sourcePin)
  await client.query('SELECT t.id FROM pins p JOIN trips t ON t.id=p.trip WHERE p.id=$1 AND t.owner=$2 AND NOT t.is_spot FOR SHARE OF t', [sourcePin, owner])
  const { rows: [source] } = await client.query(`SELECT p.entry->>'sourceAuthor' AS author,u.name FROM pins p JOIN trips t ON t.id=p.trip JOIN travellers u ON u.id=t.owner
    WHERE p.id=$1 AND t.owner=$2 AND NOT t.is_spot AND p.moderation_state<>'hidden' FOR SHARE OF p`, [sourcePin, owner])
  if (!source) reject('This diary entry is unavailable to contribute.', 404)
  return source.author || source.name
}

async function cleanupUnused(photo) {
  if (!photo) return
  await queuePhotoCleanup(db, [photo])
  void processPhotoCleanup()
}

async function checkCreationBudget(client, owner) {
  const { rows: [recent] } = await client.query(`SELECT count(*)::int AS count FROM community_spots s JOIN pins p ON p.id=s.pin JOIN trips t ON t.id=p.trip
    WHERE t.owner=$1 AND s.created_at>=now()-interval '24 hours'`, [owner])
  if (recent.count >= 20) reject('You have added several map spots today. Try again tomorrow.', 429)
}

export async function createSpot(owner, body) {
  validateId(body.id)
  if (body.publicLocation !== true) reject('Confirm that this location and advice can be shared publicly.')
  const existing = await ownedSpot(db, owner, body.id)
  if (existing) return { id: body.id, revision: existing.revision }
  const entry = spotFields(body)
  await checkCreationBudget(db, owner)
  if ((await db.query('SELECT 1 FROM pins WHERE id=$1', [body.id])).rowCount) reject('This spot identifier is unavailable.', 409)
  if (body.sourcePinId) await transaction(client => sourceAttribution(client, owner, body.sourcePinId))
  const photo = await uploadPhoto(body.photo)
  let used = false
  try {
    const result = await transaction(async client => {
      await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [`spot-create:${owner}`])
      const previous = await ownedSpot(client, owner, body.id)
      if (previous) return { id: body.id, revision: previous.revision, inserted: false }
      await checkCreationBudget(client, owner)
      const attribution = await sourceAttribution(client, owner, body.sourcePinId)
      if (attribution) {
        const { rowCount } = await client.query('SELECT 1 FROM community_spots WHERE source_pin=$1', [body.sourcePinId])
        if (rowCount) reject('This diary entry already has a community spot.', 409)
        entry.sourceAuthor = attribution
      }
      if (photo) entry.photoId = photo
      const { rows: [backing] } = await client.query(`INSERT INTO trips(owner,title,destination,status,published,is_spot,finished)
        VALUES($1,$2,$3,'archived',true,true,now()) RETURNING id`, [owner, entry.title, entry.locationName])
      await client.query('INSERT INTO pins(id,trip,day,entry) VALUES($1,$2,1,$3)', [body.id, backing.id, entry])
      await client.query(`INSERT INTO community_spots(pin,source_pin,from_diary,latitude,longitude,category,search_text)
        VALUES($1,$2,$3,$4,$5,$6,$7)`, [body.id, body.sourcePinId || null, Boolean(attribution), entry.lat, entry.lng, entry.tipCategory, searchText(entry)])
      if (!attribution) await detectDuplicateTips(client, owner)
      const { rows: [result] } = await client.query('SELECT revision::text FROM trips WHERE id=$1', [backing.id])
      return { id: body.id, revision: result.revision, inserted: true }
    })
    used = result.inserted
    return { id: result.id, revision: result.revision }
  } finally {
    if (!used) await cleanupUnused(photo)
  }
}

export async function updateSpot(owner, id, body) {
  validateId(id)
  if (body.publicLocation !== true) reject('Confirm that the updated location and advice can be shared publicly.')
  if (body.photo && body.removePhoto) reject('Choose one photo action.')
  const entry = spotFields(body)
  if (!await ownedSpot(db, owner, id)) reject('This spot is unavailable.', 404)
  const photo = await uploadPhoto(body.photo)
  let used = false
  try {
    await transaction(async client => {
      const spot = await ownedSpot(client, owner, id, true)
      if (!spot) reject('This spot is unavailable.', 404)
      if (spot.revision !== body.expectedRevision) reject('This spot changed. Reopen it before saving.', 409)
      const old = spot.entry
      if (old.sourceAuthor) entry.sourceAuthor = old.sourceAuthor
      entry.photoId = photo || (body.removePhoto ? undefined : old.photoId)
      await client.query('UPDATE pins SET entry=$2 WHERE id=$1', [id, JSON.stringify(entry)])
      await client.query('UPDATE community_spots SET latitude=$2,longitude=$3,category=$4,search_text=$5 WHERE pin=$1', [id, entry.lat, entry.lng, entry.tipCategory, searchText(entry)])
      await client.query('UPDATE trips SET title=$2,destination=$3 WHERE id=$1', [spot.trip, entry.title, entry.locationName])
      if (old.ethicalNote !== entry.ethicalNote || old.note !== entry.note || old.lat !== entry.lat || old.lng !== entry.lng || old.locationName !== entry.locationName || old.tipCategory !== entry.tipCategory) await resetTipRecognition(client, id)
      if (old.photoId && old.photoId !== entry.photoId) await queuePhotoCleanup(client, [old.photoId])
      if (!spot.from_diary) await detectDuplicateTips(client, owner)
    })
    used = true
    void processPhotoCleanup()
  } finally {
    if (!used) await cleanupUnused(photo)
  }
}

export async function setSpotVisibility(owner, id, published) {
  validateId(id)
  if (typeof published !== 'boolean') reject('Choose whether to share this spot.')
  await transaction(async client => {
    const spot = await ownedSpot(client, owner, id, true)
    if (!spot) reject('This spot is unavailable.', 404)
    await client.query('UPDATE trips SET published=$2 WHERE id=$1', [spot.trip, published])
  })
}

export async function spotDetail(userId, id) {
  validateId(id)
  const { rows: [spot] } = await db.query(`SELECT ${visibleFields} ${joins} WHERE s.pin=$2 AND (t.owner=$1 OR (${publicSpot} AND can_interact($1,t.owner)))`, [userId, id])
  if (!spot) reject('This spot is unavailable.', 404)
  return spot
}

export async function mySpots(userId) {
  const { rows } = await db.query(`SELECT ${visibleFields} ${joins} WHERE t.owner=$1 ORDER BY s.created_at DESC LIMIT 100`, [userId])
  return rows
}

export async function spotPhoto(userId, id) {
  validateId(id)
  const { rows: [result] } = await db.query(`SELECT p.entry->>'photoId' AS photo ${joins} WHERE s.pin=$2 AND (t.owner=$1 OR (${publicSpot} AND can_interact($1,t.owner))) AND p.entry ? 'photoId'`, [userId, id])
  if (!result?.photo) reject('Photo unavailable.', 404)
  return result.photo
}

function bounds(value) {
  if (typeof value !== 'string') reject('Choose a map area.')
  const parts = value.split(',')
  if (parts.length !== 4 || parts.some(part => !part.trim())) reject('Choose a valid map area.')
  const [south, west, north, east] = parts.map(Number)
  coordinates(south, west)
  coordinates(north, east)
  if (south >= north || west === east) reject('Choose a valid map area.')
  return [south, west, north, east]
}

const withinBounds = `(($2::float8<$4::float8 AND point(s.longitude,s.latitude)<@box(point($2,$1),point($4,$3)))
  OR ($2::float8>$4::float8 AND (point(s.longitude,s.latitude)<@box(point($2,$1),point(180,$3)) OR point(s.longitude,s.latitude)<@box(point(-180,$1),point($4,$3)))))`

function categoryFilter(value) {
  if (value && !categories.has(value)) reject('Choose a valid spot category.')
  return value || ''
}

export async function mapSpots(query,viewer=null) {
  const area = bounds(query.bbox)
  const zoom = Number(query.zoom)
  if (!Number.isInteger(zoom) || zoom < 2 || zoom > 19) reject('Choose a supported map zoom.')
  const longitudeSpan = area[1] < area[3] ? area[3] - area[1] : 360 - area[1] + area[3]
  const maxSpan = Math.min(360, 360 / 2 ** zoom * 16)
  if (longitudeSpan > maxSpan || area[2] - area[0] > maxSpan) reject('Zoom in to load this map area.')
  const category = categoryFilter(query.category)
  const grid = 360 / 2 ** (zoom + 3)
  const { rows } = await transaction(async client => {
    await client.query("SET LOCAL statement_timeout='5000ms'")
    return client.query(`WITH points AS (
    SELECT s.pin,s.latitude,s.longitude,s.category,p.entry->>'title' AS title,'spot' AS kind,t.destination,p.added,
      floor((s.longitude+180)/$6::float8) AS x,floor((s.latitude+90)/$6::float8) AS y
      ${joins} WHERE ${publicSpot} AND can_interact($8,t.owner) AND ($5='' OR s.category=$5) AND ${withinBounds}
      UNION ALL
      SELECT p.id,(p.entry->>'lat')::float8,(p.entry->>'lng')::float8,p.entry->>'tipCategory',p.entry->>'title','diary',t.destination,p.added,
        floor(((p.entry->>'lng')::float8+180)/$6::float8), floor(((p.entry->>'lat')::float8+90)/$6::float8)
      FROM pins p JOIN trips t ON t.id=p.trip WHERE ${sharedDiary} AND can_interact($8,t.owner)
        AND ($5='' OR p.entry->>'tipCategory'=$5) AND ${withinBounds.replaceAll('point(s.longitude,s.latitude)',sharedPoint)}
  ), grouped AS (SELECT CASE WHEN $7=19 THEN min(pin::text) ELSE x::text||':'||y::text END AS id,count(*)::int AS count,avg(latitude) AS lat,avg(longitude) AS lng,
      CASE WHEN count(*)=1 THEN min(pin::text) END AS "spotId",CASE WHEN count(*)=1 THEN min(title) END AS title,
      CASE WHEN count(*)=1 THEN min(category) END AS category, CASE WHEN count(*)=1 THEN min(kind) END AS kind,
      CASE WHEN count(*)=1 THEN min(destination) END AS destination,max(added) AS added
      FROM points GROUP BY x,y,CASE WHEN $7=19 THEN pin END
      ORDER BY count(*) DESC,x,y,min(pin::text)
    ) SELECT grouped.*, (SELECT count(*)::int FROM helpful h WHERE h.pin=grouped."spotId"::uuid) AS votes
      FROM grouped ORDER BY count DESC,lower(trim(destination)),${query.sort==='newest'?'':'votes DESC,'}added DESC,id LIMIT 151`, [...area, category, grid, zoom, viewer])
  })
  return { clusters: rows.slice(0, 150), truncated: rows.length > 150 }
}

export async function searchSpots(query,viewer=null) {
  const text = field(query.q, 100, true)
  const category = categoryFilter(query.category)
  const { rows } = await db.query(`SELECT * FROM (
    SELECT s.pin AS id,p.entry->>'title' AS title,p.entry->>'locationName' AS place,s.latitude AS lat,s.longitude AS lng,s.category,'spot' AS kind,
      ts_rank(to_tsvector('simple',s.search_text),plainto_tsquery('simple',$1)) AS rank,t.destination,p.added,${voteCount} AS votes
    ${joins} WHERE ${publicSpot} AND can_interact($3,t.owner) AND ($2='' OR s.category=$2) AND to_tsvector('simple',s.search_text) @@ plainto_tsquery('simple',$1)
    UNION ALL
    SELECT p.id,p.entry->>'title',coalesce(nullif(p.entry->>'locationName',''),t.destination),(p.entry->>'lat')::float8,(p.entry->>'lng')::float8,p.entry->>'tipCategory','diary',0,t.destination,p.added,${voteCount}
    FROM pins p JOIN trips t ON t.id=p.trip WHERE ${sharedDiary} AND can_interact($3,t.owner) AND ($2='' OR p.entry->>'tipCategory'=$2)
      AND strpos(lower(concat_ws(' ',p.entry->>'title',p.entry->>'locationName',p.entry->>'ethicalNote',t.destination)),lower($1))>0
    ) matches ORDER BY ${query.sort==='newest' ? 'lower(trim(destination)),added DESC' :
      query.sort==='helpful' ? 'lower(trim(destination)),votes DESC,added DESC' : 'rank DESC'},id LIMIT 12`, [text, category, viewer])
  return rows
}

export async function nearbySpots(query,viewer=null) {
  const lat = Number(query.lat), lng = Number(query.lng)
  if (query.lat == null || query.lng == null || query.lat === '' || query.lng === '') reject('Choose a map position.')
  coordinates(lat, lng)
  const category = categoryFilter(query.category)
  const delta = 0.0018
  const lngDelta = Math.min(180, delta / Math.max(0.00001, Math.cos(lat * Math.PI / 180)))
  const wrap = value => ((value + 180) % 360 + 360) % 360 - 180
  const area = [Math.max(-90, lat - delta), lngDelta === 180 ? -180 : wrap(lng - lngDelta), Math.min(90, lat + delta), lngDelta === 180 ? 180 : wrap(lng + lngDelta)]
  const { rows } = await db.query(`SELECT s.pin AS id,p.entry->>'title' AS title,p.entry->>'locationName' AS place,s.latitude AS lat,s.longitude AS lng,s.category
    ${joins} WHERE ${publicSpot} AND can_interact($8,t.owner) AND ($5='' OR s.category=$5) AND ${withinBounds}
    ORDER BY point(s.longitude,s.latitude)<->point($7,$6) LIMIT 12`, [...area, category, lat, lng, viewer])
  return rows
}
