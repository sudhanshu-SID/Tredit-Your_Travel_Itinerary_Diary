import express from 'express'
import {budget} from './request-budget.js'
import { db, transaction } from '../db/index.js'
import { field, reject, pinFields } from '../diary-fields.js'
import { uploadPhoto } from '../photos.js'
import { queuePhotoCleanup, processPhotoCleanup } from '../db/photo-cleanup.js'
import { applyPlanOperation, planKinds, recordPlannedVisit } from '../db/planning.js'
import { insertRoutePoint, resolvePinLocation, routeFields } from '../db/route-recording.js'
import { detectDuplicateTips, resetTipRecognition } from '../db/recognition.js'

export const syncRoutes = express.Router()
syncRoutes.use('/sync',(_req,res,next)=>{res.set("Cache-Control","private, no-store");next()})
syncRoutes.use('/sync',budget(new Map(),300))
const uuidPattern = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i
const kinds = new Set([
  'create', 'start', 'rename', 'pin-add', 'pin-edit', 'pin-delete', 'pin-order',
  'route', 'day', 'day-undo', 'finish', 'delete', ...planKinds,
])

function conflict(message) {
  reject(message, 409)
}

async function receipt(client, owner, op) {
  const { rows } = await client.query(
    'SELECT result,trip FROM sync_receipts WHERE traveller=$1 AND operation=$2',
    [owner, op.id],
  )
  if (rows.length && rows[0].trip !== op.tripId) reject('Operation identifier has already been used.')
  return rows[0]?.result
}

async function getOwnedTrip(client, owner, tripId, lock = false) {
  const { rows } = await client.query(
    'SELECT id,status,day,planned_days,published,revision::text FROM trips WHERE owner=$1 AND id=$2 AND NOT is_spot' + (lock ? ' FOR UPDATE' : ''),
    [owner, tripId],
  )
  return rows[0]
}

async function verifyBaseline(client, owner, op, lock = false) {
  const trip = await getOwnedTrip(client, owner, op.tripId, lock)
  if (op.kind === 'create' || op.kind === 'plan-create') {
    if (trip) conflict('A diary with this identifier already exists.')
    if (op.kind === 'create') {
      const active = await client.query("SELECT id FROM trips WHERE owner=$1 AND status='active'", [owner])
      if (active.rowCount) conflict('Another trip is already active on your account.')
    }
    return
  }
  if (!trip) conflict('This diary was deleted or is no longer available.')
  if (trip.revision !== op.expectedRevision) conflict('This diary changed on another device.')
  if (op.kind === 'start') {
    const active = await client.query("SELECT id FROM trips WHERE owner=$1 AND status='active' AND id<>$2", [owner, op.tripId])
    if (active.rowCount) conflict('Another trip is already active on your account.')
  }
  return trip
}

function requireStatus(trip, status) {
  if (trip.status !== status) conflict('The trip status changed. Review your local draft.')
}

function operationTime(value) {
  const date = new Date(value)
  if (!Number.isFinite(date.getTime())) reject('Invalid capture time.')
  return date.toISOString()
}

async function editPin(client, op, newPhoto) {
  const { rows } = await client.query(
    'SELECT entry FROM pins WHERE trip=$1 AND id=$2 FOR UPDATE',
    [op.tripId, op.pinId],
  )
  if (!rows.length) conflict('This pin was deleted on another device.')
  const old = rows[0].entry
  const entry = await resolvePinLocation(client, op.tripId, pinFields(op.body, old))
  if (old.sourceAuthor) entry.sourceAuthor = old.sourceAuthor
  if (old.sourceUserId) entry.sourceUserId = old.sourceUserId
  if (old.sourcePinId) entry.sourcePinId = old.sourcePinId
  if (old.planStopId) entry.planStopId = old.planStopId
  entry.photoId = newPhoto || (op.body.removePhoto ? undefined : old.photoId)
  await client.query('UPDATE pins SET entry=$2 WHERE id=$1', [op.pinId, JSON.stringify(entry)])
  if (old.ethicalNote !== entry.ethicalNote)
    await resetTipRecognition(client, op.pinId)
  if (old.photoId && old.photoId !== entry.photoId)
    await queuePhotoCleanup(client, [old.photoId])
}

async function movePin(client, op) {
  if (!['up', 'down'].includes(op.body.direction)) reject('Choose a direction.')
  const { rows } = await client.query(
    'SELECT id FROM pins WHERE trip=$1 AND day=(SELECT day FROM pins WHERE trip=$1 AND id=$2) ORDER BY position NULLS LAST,added,id FOR UPDATE',
    [op.tripId, op.pinId],
  )
  const ids = rows.map((row) => row.id)
  const index = ids.indexOf(op.pinId)
  if (index < 0) conflict('This pin was deleted on another device.')
  const next = index + (op.body.direction === 'up' ? -1 : 1)
  if (next < 0 || next >= ids.length) return
  const other = ids[next]
  ids[next] = ids[index]
  ids[index] = other
  await client.query(
    'UPDATE pins p SET position=ordered.n FROM unnest($1::uuid[]) WITH ORDINALITY AS ordered(id,n) WHERE p.id=ordered.id',
    [ids],
  )
}

async function applyOperation(client, owner, op, trip, newPhoto) {
  const { kind, tripId, pinId, body } = op
  if (planKinds.has(kind)) return applyPlanOperation(client, owner, op, trip, newPhoto)
  // A queued change from the previous version may still refer to a draft pin.
  if (trip?.status === 'draft' && ['pin-edit', 'pin-delete', 'pin-order'].includes(kind))
    return applyPlanOperation(client, owner, { ...op, kind: kind.replace('pin-', 'stop-'), stopId: pinId }, trip, newPhoto, kind === 'pin-edit')
  switch (kind) {
    case 'create':
      await client.query(
        'INSERT INTO trips(id,owner,title,destination,started) VALUES($1,$2,$3,$4,$5)',
        [tripId, owner, field(body.title, 120, true), field(body.destination, 160, true), operationTime(op.createdAt)],
      )
      break
    case 'start':
      requireStatus(trip, 'draft')
      await client.query("UPDATE trips SET status='active',started=$2 WHERE id=$1", [tripId, operationTime(op.createdAt)])
      break
    case 'rename':
      await client.query('UPDATE trips SET title=$2,destination=$3 WHERE id=$1', [
        tripId, field(body.title, 120, true), field(body.destination, 160, true),
      ])
      if (trip.published) await detectDuplicateTips(client, owner)
      break
    case 'pin-add': {
      if (!(body.draftTime && trip.status==='archived')) requireStatus(trip, 'active')
      const day=body.draftTime ? body.day : trip.day
      if(!Number.isInteger(day)||day<1||day>trip.day) reject('Choose an existing diary day.')
      const entry = { ...await resolvePinLocation(client, tripId, pinFields(body)), photoId: newPhoto }
      if (body.planStopId) {
        await recordPlannedVisit(client, tripId, body.planStopId)
        entry.planStopId = body.planStopId
      }
      await client.query('INSERT INTO pins(id,trip,day,entry,added) VALUES($1,$2,$3,$4,$5)', [
        pinId, tripId, day, JSON.stringify(entry), operationTime(body.draftTime || op.createdAt),
      ])
      if(trip.published) await detectDuplicateTips(client,owner)
      break
    }
    case 'pin-edit':
      await editPin(client, op, newPhoto)
      if (trip.published) await detectDuplicateTips(client, owner)
      break
    case 'pin-delete': {
      const { rows } = await client.query(
        "DELETE FROM pins WHERE trip=$1 AND id=$2 RETURNING entry->>'photoId' AS photo",
        [tripId, pinId],
      )
      if (!rows.length) conflict('This pin was already deleted.')
      await queuePhotoCleanup(client, rows.map(row => row.photo))
      break
    }
    case 'pin-order':
      await movePin(client, op)
      break
    case 'route':
      requireStatus(trip, 'active')
      await insertRoutePoint(client, tripId, trip.day, body, op.createdAt, op.id)
      break
    case 'day':
      requireStatus(trip, 'active')
      if (trip.day !== body.day) conflict('The current diary day changed.')
      await client.query('UPDATE trips SET day=day+1 WHERE id=$1', [tripId])
      break
    case 'day-undo':
      requireStatus(trip, 'active')
      if (trip.day !== body.day || trip.day <= 1) conflict('There is no previous diary day to restore.')
      // Append the later day's pins to the previous day without dropping any memories.
      await client.query(
        `WITH ordered AS (
           SELECT id,row_number() OVER (ORDER BY day,position NULLS LAST,added,id) AS n
           FROM pins WHERE trip=$1 AND day IN ($2-1,$2)
         )
         UPDATE pins p SET day=$2-1,position=ordered.n FROM ordered WHERE p.id=ordered.id`,
        [tripId, trip.day],
      )
      await client.query(
        'UPDATE route_points SET day=$2-1,segment=coalesce(segment,$3::uuid) WHERE trip=$1 AND day=$2',
        [tripId, trip.day, op.id],
      )
      await client.query('UPDATE trips SET day=day-1 WHERE id=$1', [tripId])
      break
    case 'finish':
      requireStatus(trip, 'active')
      await client.query("UPDATE trips SET status='archived',finished=$2 WHERE id=$1", [tripId, operationTime(op.createdAt)])
      break
    case 'delete': {
      const { rows } = await client.query(
        "SELECT entry->>'photoId' AS photo FROM pins WHERE trip=$1 UNION ALL SELECT entry->>'photoId' FROM planned_stops WHERE trip=$1",
        [tripId],
      )
      await queuePhotoCleanup(client, rows.map(row => row.photo))
      await client.query('DELETE FROM trips WHERE id=$1', [tripId])
      break
    }
  }
}

syncRoutes.post('/sync', async (req, res, next) => {
  let photo
  try {
    const { ownerId, operation: op } = req.body
    if (ownerId !== req.userId) reject('Sign in with the account that saved these changes.', 403)
    if (!op || !kinds.has(op.kind) || !uuidPattern.test(op.id) || !uuidPattern.test(op.tripId) ||
      (op.kind.startsWith('pin-') && !uuidPattern.test(op.pinId)) ||
      (op.kind.startsWith('stop-') && !uuidPattern.test(op.stopId)) ||
      !(op.expectedRevision === null || (typeof op.expectedRevision === 'string' && /^\d+$/.test(op.expectedRevision))) ||
      !op.body || typeof op.body !== 'object' || Array.isArray(op.body))
      reject('Invalid diary change.')

    const previous = await receipt(db, req.userId, op)
    if (previous) return res.json(previous)
    try {
      await verifyBaseline(db, req.userId, op)
    } catch (error) {
      // Another tab may have committed this exact operation since the first lookup.
      if (error.status === 409) {
        const committed = await receipt(db, req.userId, op)
        if (committed) return res.json(committed)
      }
      throw error
    }
    if (['pin-add', 'pin-edit'].includes(op.kind)) {
      pinFields(op.body)
      if (op.body.photo && op.body.removePhoto) reject('Choose one photo action.')
      photo = await uploadPhoto(op.body.photo)
    }

    const result = await transaction(async (client) => {
      // Serialize receipts for this account, including attempts from another browser.
      await client.query('SELECT id FROM travellers WHERE id=$1 FOR UPDATE', [req.userId])
      const existing = await receipt(client, req.userId, op)
      if (existing) {
        if (photo) await queuePhotoCleanup(client, [photo])
        return existing
      }
      const trip = await verifyBaseline(client, req.userId, op, true)
      await applyOperation(client, req.userId, op, trip, photo)
      const updated = await getOwnedTrip(client, req.userId, op.tripId)
      const result = { revision: updated?.revision ?? null, deleted: !updated }
      await client.query('INSERT INTO sync_receipts VALUES($1,$2,$3,$4)', [
        req.userId, op.id, op.tripId, JSON.stringify(result),
      ])
      return result
    })
    if (photo || ['pin-edit', 'pin-delete', 'stop-edit', 'stop-delete', 'delete'].includes(op.kind)) void processPhotoCleanup()
    res.json(result)
  } catch (error) {
    if (photo) {
      try {
        await queuePhotoCleanup(db, [photo])
        void processPhotoCleanup()
      } catch {
        console.error('Could not queue an unused photo for cleanup.')
      }
    }
    next(error)
  }
})

// Only consecutive recorded points are batched. Other journal mutations retain their
// existing one-operation receipts and revision checks.
syncRoutes.post('/sync/route-batch',async(req,res,next)=>{
  try {
    const {ownerId,operations,expectedRevision}=req.body
    if(ownerId!==req.userId)reject('Sign in with the account that saved these changes.',403)
    if(!Array.isArray(operations)||operations.length<1||operations.length>50||
      typeof expectedRevision!=='string'||!/^\d+$/.test(expectedRevision))reject('Invalid route batch.')
    const tripId=operations[0]?.tripId
    if(!uuidPattern.test(tripId)||new Set(operations.map(op=>op?.id)).size!==operations.length||
      operations.some(op=>op?.kind!=='route'||op.tripId!==tripId||!uuidPattern.test(op.id)||!op.body||typeof op.body!=='object'||Array.isArray(op.body)))reject('Invalid route batch.')
    const results=await transaction(async client=>{
      await client.query('SELECT id FROM travellers WHERE id=$1 FOR UPDATE',[ownerId])
      const {rows}=await client.query('SELECT operation,trip,result FROM sync_receipts WHERE traveller=$1 AND operation=ANY($2::uuid[])',[ownerId,operations.map(op=>op.id)])
      const receipts=new Map(rows.map(row=>[row.operation,row]))
      const acknowledged=[]
      let baseline=expectedRevision
      let index=0
      for(;index<operations.length;index++){
        const existing=receipts.get(operations[index].id)
        if(!existing)break
        if(existing.trip!==tripId||existing.result.deleted||existing.result.revision==null)reject('Operation identifier has already been used.')
        acknowledged.push(existing.result)
        baseline=existing.result.revision
      }
      if(index===operations.length)return acknowledged
      if(receipts.size!==index)conflict('Route operations must be synchronized in order.')
      const trip=await verifyBaseline(client,ownerId,{kind:'route',tripId,expectedRevision:baseline},true)
      requireStatus(trip,'active')
      const pending=operations.slice(index)
      const points=pending.map(op=>{
        const [lat,lng,day,segment,timestamp,accuracy]=routeFields(op.body,trip.day,op.createdAt)
        return {id:op.id,lat,lng,day,segment,timestamp,accuracy}
      })
      await client.query(`INSERT INTO route_points(trip,latitude,longitude,day,segment,captured_at,accuracy_m,sample_id)
        SELECT $1,(point->>'lat')::float8,(point->>'lng')::float8,(point->>'day')::int,(point->>'segment')::uuid,
          (point->>'timestamp')::timestamptz,(point->>'accuracy')::float8,(point->>'id')::uuid
        FROM jsonb_array_elements($2::jsonb) WITH ORDINALITY AS items(point,n) ORDER BY n`,[tripId,JSON.stringify(points)])
      const newReceipts=pending.map((op,i)=>({operation:op.id,result:{revision:String(BigInt(baseline)+BigInt(i+1)),deleted:false}}))
      const updated=await getOwnedTrip(client,ownerId,tripId)
      if(updated.revision!==newReceipts.at(-1).result.revision)conflict('Route revision changed unexpectedly.')
      await client.query(`INSERT INTO sync_receipts(traveller,operation,trip,result)
        SELECT $1,operation,$2,result FROM jsonb_to_recordset($3::jsonb) AS r(operation uuid,result jsonb)`,[ownerId,tripId,JSON.stringify(newReceipts)])
      return [...acknowledged,...newReceipts.map(row=>row.result)]
    })
    res.json({results})
  }catch(error){next(error)}
})
