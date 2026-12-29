import { resolveTraveller } from '../db/profiles.js'
import express from 'express'
import { companions } from './companions.js'
import { Readable } from 'node:stream'
import { db, transaction } from '../db/index.js'
import { visible, snapshot, tripDetails } from '../db/diaries.js'
import { uploadPhoto, removePhoto, photoUrl } from '../photos.js'
import { queuePhotoCleanup, processPhotoCleanup } from '../db/photo-cleanup.js'
import { reject, field, changed, pinFields } from '../diary-fields.js'
import { insertRoutePoint, loadRouteSamples, loadRoutePage, resolvePinLocation } from '../db/route-recording.js'
import { detectDuplicateTips, markHelpfulRead, recognition, resetTipRecognition, setRecognition, unreadHelpful } from '../db/recognition.js'
import { moderationRoutes } from './moderation.js'
import { spotRoutes } from './spots.js'
import { discoveryRoutes } from './discovery.js'
import { profileRoutes } from './profiles.js'
import { ensureInteraction } from '../db/interactions.js'
import { session,listDiaries,searchTips,accountScore } from '../db/diary-reads.js'
import { budget } from './request-budget.js'
import { requireActiveAccount } from '../db/accounts.js'

export const diaryRoutes = express.Router()
diaryRoutes.use((_req,res,next)=>{res.set("Cache-Control","private, no-store");next()})
diaryRoutes.use('/companions',companions)
diaryRoutes.use(moderationRoutes)
diaryRoutes.use(spotRoutes, discoveryRoutes, profileRoutes)
const route = (fn) => (req, res, next) => Promise.resolve(fn(req, res)).catch(next)
async function lockOwnedTrip(client, userId, tripId) {
  changed(await client.query('SELECT id FROM trips WHERE owner=$1 AND id=$2 AND NOT is_spot FOR UPDATE', [userId, tripId]))
}
diaryRoutes.get(
  '/state',
  budget(new Map(),60),
  route(async (req, res) => res.json(await snapshot(req.userId))),
)
const readBudget=budget(new Map(),120)
diaryRoutes.get('/session',readBudget,route(async(req,res)=>res.json(await session(req.userId))))
diaryRoutes.get('/diaries',readBudget,route(async(req,res)=>res.json(await listDiaries(req.userId,req.query))))
diaryRoutes.get('/diaries/tips',readBudget,route(async(req,res)=>res.json(await searchTips(req.userId,req.query))))
diaryRoutes.get('/trips/:id/detail',readBudget,route(async(req,res)=>{
  const [trip]=await tripDetails(req.userId,req.params.id,false)
  if(!trip)reject('Diary unavailable.',404)
  res.json(trip)
}))
diaryRoutes.get('/trips/:id/access',readBudget,route(async(req,res)=>{
  const {rows:[trip]}=await db.query(`SELECT t.id,t.revision::text,(SELECT c.role FROM plan_collaborators c WHERE c.trip=t.id AND c.traveller=$1 AND t.status='draft') AS role
    FROM trips t WHERE t.id=$2 AND ${visible}`,[req.userId,req.params.id])
  if(!trip)reject('Diary unavailable.',404)
  res.json(trip)
}))
diaryRoutes.post(
  '/profile',
  route(async (req, res) => {
    if (req.body.ownerId && req.body.ownerId !== req.userId)
      reject('Sign in with the account that saved these changes.', 403)
    const name = field(req.body.name, 100, true)
    await transaction(async client=>{
      await requireActiveAccount(client,req.userId,true)
      await client.query('INSERT INTO travellers(id,name) VALUES ($1,$2) ON CONFLICT(id) DO UPDATE SET name=excluded.name',[req.userId,name])
    })
    res.sendStatus(204)
  }),
)
diaryRoutes.post(
  '/trips',
  route(async (req, res) => {
    const { rows } = await db.query(
      'INSERT INTO trips(owner,title,destination) VALUES ($1,$2,$3) RETURNING id',
      [req.userId, field(req.body.title, 120, true), field(req.body.destination, 160, true)],
    )
    res.status(201).json(rows[0])
  }),
)
diaryRoutes.post(
  '/trips/:id/import',
  route(async (req, res) => {
    const result = await db.query(
      `
    WITH source AS (SELECT * FROM trips WHERE id=$2 AND published AND NOT is_spot AND can_interact($1,owner)),
    draft AS (INSERT INTO trips(owner,title,destination,status,source,planned_days)
      SELECT $1,title,destination,'draft',id,
        greatest(1,source.day,coalesce((SELECT max(day) FROM pins WHERE trip=source.id),1))
      FROM source RETURNING id),
    copied AS (INSERT INTO planned_stops(trip,day,entry,position)
      SELECT draft.id,p.day,(p.entry - 'photoId' - 'lat' - 'lng' - 'planStopId' - 'routeSampleId' - 'locationSource' - 'locationAccuracy' - 'shareDirections' - 'observedOn') ||
        jsonb_build_object('sourceAuthor',coalesce(p.entry->>'sourceAuthor',u.name),'sourceUserId',coalesce(p.entry->>'sourceUserId',source.owner),'sourcePinId',p.id),
        row_number() OVER (PARTITION BY p.day ORDER BY p.position NULLS LAST,p.added,p.id)
      FROM draft,source JOIN travellers u ON u.id=source.owner JOIN pins p ON p.trip=source.id WHERE p.moderation_state<>'hidden')
    SELECT id FROM draft`,
      [req.userId, req.params.id],
    )
    changed(result)
    res.status(201).json(result.rows[0])
  }),
)
diaryRoutes.patch(
  '/trips/:id',
  route(async (req, res) => {
    await transaction(async client => {
      const result = await client.query('UPDATE trips SET title=$3,destination=$4 WHERE owner=$1 AND id=$2 AND NOT is_spot RETURNING published',
        [req.userId, req.params.id, field(req.body.title, 120, true), field(req.body.destination, 160, true)])
      changed(result)
      if (result.rows[0].published) await detectDuplicateTips(client, req.userId)
    })
    res.sendStatus(204)
  }),
)
diaryRoutes.delete(
  '/trips/:id',
  route(async (req, res) => {
    await transaction(async (client) => {
      await lockOwnedTrip(client, req.userId, req.params.id)
      const { rows } = await client.query(
        "SELECT entry->>'photoId' AS photo FROM pins WHERE trip=$1 UNION ALL SELECT entry->>'photoId' FROM planned_stops WHERE trip=$1",
        [req.params.id],
      )
      await queuePhotoCleanup(client, rows.map((row) => row.photo))
      await client.query('DELETE FROM trips WHERE id=$1', [req.params.id])
    })
    void processPhotoCleanup()
    res.sendStatus(204)
  }),
)
diaryRoutes.post(
  '/trips/:id/start',
  route(async (req, res) => {
    changed(
      await db.query(
        "UPDATE trips SET status='active',started=now() WHERE id=$2 AND owner=$1 AND status='draft'",
        [req.userId, req.params.id],
      ),
    )
    res.sendStatus(204)
  }),
)
diaryRoutes.post(
  '/trips/:id/day',
  route(async (req, res) => {
    changed(
      await db.query(
        "UPDATE trips SET day=day+1 WHERE owner=$1 AND id=$2 AND status='active' AND day=$3",
        [req.userId, req.params.id, req.body.day],
      ),
    )
    res.sendStatus(204)
  }),
)
diaryRoutes.post(
  '/trips/:id/finish',
  route(async (req, res) => {
    changed(
      await db.query(
        "UPDATE trips SET status='archived',finished=coalesce(finished,now()) WHERE owner=$1 AND id=$2 AND status<>'draft' AND NOT is_spot",
        [req.userId, req.params.id],
      ),
    )
    res.sendStatus(204)
  }),
)
diaryRoutes.put(
  '/trips/:id/visibility',
  route(async (req, res) => {
    if (typeof req.body.published !== 'boolean') reject('Choose a visibility.')
    await transaction(async client => {
      changed(await client.query(
        "UPDATE trips SET published=$3 WHERE owner=$1 AND id=$2 AND status='archived' AND NOT is_spot",
        [req.userId, req.params.id, req.body.published],
      ))
      if (req.body.published) await detectDuplicateTips(client, req.userId)
    })
    res.sendStatus(204)
  }),
)
diaryRoutes.get(
  '/trips/:id/route',
  readBudget,
  route(async (req, res) => {
    if(req.query.page==='1')return res.json(await loadRoutePage(req.userId,req.params.id,req.query))
    changed(
      await db.query('SELECT FROM trips WHERE owner=$1 AND id=$2 AND NOT is_spot', [req.userId, req.params.id]),
    )
    const samples = await loadRouteSamples(db, req.params.id)
    res.json(req.query.details === '1' ? samples : samples.map(({ lat, lng }) => [lat, lng]))
  }),
)
diaryRoutes.post(
  '/trips/:id/route',
  route(async (req, res) => {
    await transaction(async client => {
      const result = await client.query(
        "SELECT day FROM trips WHERE owner=$1 AND id=$2 AND status='active' FOR UPDATE",
        [req.userId, req.params.id],
      )
      changed(result)
      await insertRoutePoint(client, req.params.id, result.rows[0].day, req.body, Date.now())
    })
    res.sendStatus(204)
  }),
)
diaryRoutes.post(
  '/trips/:id/pins',
  route(async (req, res) => {
    const { photo } = req.body
    let entry = pinFields(req.body)
    const active = "SELECT id,day FROM trips WHERE owner=$1 AND id=$2 AND status='active'"
    changed(await db.query(active, [req.userId, req.params.id]))
    entry = await resolvePinLocation(db, req.params.id, entry)
    const clientId = req.body.clientId
    if (clientId && !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(clientId))
      reject('Invalid pin identifier.')
    if (
      clientId &&
      (await db.query('SELECT FROM pins WHERE id=$1 AND trip=$2', [clientId, req.params.id]))
        .rowCount
    )
      return res.sendStatus(200)
    entry.photoId = await uploadPhoto(photo)
    try {
      const inserted = await db.query(
        `INSERT INTO pins(id,trip,day,entry) SELECT coalesce($4::uuid,gen_random_uuid()),id,day,$3::jsonb FROM (${active} FOR UPDATE) t ON CONFLICT(id) DO NOTHING`,
        [req.userId, req.params.id, JSON.stringify(entry), clientId],
      )
      if (!inserted.rowCount) {
        changed(
          await db.query('SELECT FROM pins WHERE id=$1 AND trip=$2', [clientId, req.params.id]),
        )
        if (entry.photoId) await removePhoto(entry.photoId)
      }
    } catch (error) {
      if (entry.photoId) await removePhoto(entry.photoId)
      throw error
    }
    res.sendStatus(201)
  }),
)
diaryRoutes.patch(
  '/trips/:id/pins/:pinId',
  route(async (req, res) => {
    let entry = pinFields(req.body)
    const { photo, removePhoto: removeExisting } = req.body
    if (photo && removeExisting) reject('Choose one photo action.')
    const ownedPin = 'SELECT p.entry,t.published FROM pins p JOIN trips t ON t.id=p.trip WHERE t.owner=$1 AND t.id=$2 AND p.id=$3 AND NOT t.is_spot'
    const args = [req.userId, req.params.id, req.params.pinId]
    changed(await db.query(ownedPin, args))
    const newPhoto = await uploadPhoto(photo)
    try {
      await transaction(async (client) => {
        await lockOwnedTrip(client, req.userId, req.params.id)
        const result = await client.query(ownedPin + ' FOR UPDATE OF p', args)
        changed(result)
        const old = result.rows[0].entry
        entry = await resolvePinLocation(client, req.params.id, pinFields(req.body, old))
        if (old.sourceAuthor) entry.sourceAuthor = old.sourceAuthor
        if (old.sourceUserId) entry.sourceUserId = old.sourceUserId
        if (old.sourcePinId) entry.sourcePinId = old.sourcePinId
        if (old.planStopId) entry.planStopId = old.planStopId
        entry.photoId = newPhoto || (removeExisting ? undefined : old.photoId)
        await client.query('UPDATE pins SET entry=$2 WHERE id=$1', [req.params.pinId, JSON.stringify(entry)])
        if (old.ethicalNote !== entry.ethicalNote)
          await resetTipRecognition(client, req.params.pinId)
        if (result.rows[0].published) await detectDuplicateTips(client, req.userId)
        if (old.photoId && old.photoId !== entry.photoId)
          await queuePhotoCleanup(client, [old.photoId])
      })
    } catch (error) {
      if (newPhoto) {
        await queuePhotoCleanup(db, [newPhoto])
        void processPhotoCleanup()
      }
      throw error
    }
    void processPhotoCleanup()
    res.sendStatus(204)
  }),
)
diaryRoutes.delete(
  '/trips/:id/pins/:pinId',
  route(async (req, res) => {
    await transaction(async (client) => {
      await lockOwnedTrip(client, req.userId, req.params.id)
      const result = await client.query(
        "DELETE FROM pins WHERE trip=$1 AND id=$2 RETURNING entry->>'photoId' AS photo",
        [req.params.id, req.params.pinId],
      )
      changed(result)
      await queuePhotoCleanup(client, [result.rows[0].photo])
    })
    void processPhotoCleanup()
    res.sendStatus(204)
  }),
)
diaryRoutes.put(
  '/trips/:id/pins/:pinId/order',
  route(async (req, res) => {
    const { direction } = req.body
    if (!['up', 'down'].includes(direction)) reject('Choose a direction.')
    await transaction(async (client) => {
      await lockOwnedTrip(client, req.userId, req.params.id)
      const result = await client.query(
        'SELECT id FROM pins WHERE trip=$1 AND day=(SELECT day FROM pins WHERE trip=$1 AND id=$2) ORDER BY position NULLS LAST,added,id FOR UPDATE',
        [req.params.id, req.params.pinId],
      )
      changed(result)
      const ids = result.rows.map((row) => row.id)
      const index = ids.indexOf(req.params.pinId)
      const next = index + (direction === 'up' ? -1 : 1)
      if (index < 0 || next < 0 || next >= ids.length) return
      const previous = ids[next]
      ids[next] = ids[index]
      ids[index] = previous
      await client.query(
        'UPDATE pins p SET position=ordered.n FROM unnest($1::uuid[]) WITH ORDINALITY AS ordered(id,n) WHERE p.id=ordered.id',
        [ids],
      )
    })
    res.sendStatus(204)
  }),
)
diaryRoutes.get(
  '/pins/:id/photo',
  route(async (req, res) => {
    const result = await db.query(
      `SELECT p.entry->>'photoId' AS photo FROM pins p JOIN trips t ON t.id=p.trip WHERE ${visible} AND (t.owner=$1 OR p.moderation_state<>'hidden') AND p.id=$2 AND p.entry ? 'photoId'`,
      [req.userId, req.params.id],
    )
    changed(result)
    const image = await fetch(photoUrl(result.rows[0].photo,req.query.size==='thumb'),{signal:AbortSignal.timeout(15000)})
    if (!image.ok) reject('Photo unavailable.', 502)
    res.type('jpg')
    Readable.fromWeb(image.body)
      .on('error', () => res.destroy())
      .pipe(res)
  }),
)
diaryRoutes.get(
  '/planned-stops/:id/photo',
  route(async (req, res) => {
    const result = await db.query(
      `SELECT s.entry->>'photoId' AS photo FROM planned_stops s JOIN trips t ON t.id=s.trip
       WHERE ${visible} AND (t.owner=$1 OR (t.status='draft' AND EXISTS(SELECT FROM plan_collaborators c WHERE c.trip=t.id AND c.traveller=$1))) AND s.id=$2 AND s.entry ? 'photoId'`,
      [req.userId, req.params.id],
    )
    changed(result)
    const image = await fetch(photoUrl(result.rows[0].photo,req.query.size==='thumb'),{signal:AbortSignal.timeout(15000)})
    if (!image.ok) reject('Photo unavailable.', 502)
    res.type('jpg')
    Readable.fromWeb(image.body).on('error', () => res.destroy()).pipe(res)
  }),
)
diaryRoutes.put(
  '/pins/:id/helpful',
  route(async (req, res) => {
    await setRecognition(req.userId, req.params.id, 'helpful', req.body.enabled)
    res.sendStatus(204)
  }),
)
diaryRoutes.put('/pins/:id/confirmation', route(async (req, res) => {
  await setRecognition(req.userId, req.params.id, 'confirmation', req.body.enabled)
  res.sendStatus(204)
}))
diaryRoutes.get('/recognition', route(async (req, res) => res.json(await recognition(req.userId))))
diaryRoutes.get('/recognition/score',readBudget,route(async(req,res)=>res.json(await accountScore(req.userId))))
diaryRoutes.get('/recognition/unread', route(async (req, res) => res.json({ viewerId: req.userId, unread: await unreadHelpful(req.userId) })))
diaryRoutes.put('/recognition/notifications/read', route(async (req, res) => {
  await markHelpfulRead(req.userId)
  res.sendStatus(204)
}))
diaryRoutes.put(
  '/trips/:id/bookmark',
  route(async (req, res) => {
    if(req.body.enabled) {
      await transaction(async client=>{
        const {rows:[trip]}=await client.query(`SELECT t.owner FROM trips t WHERE ${visible} AND t.id=$2`,[req.userId,req.params.id])
        if(!trip)reject('Diary unavailable.',404)
        await ensureInteraction(client,req.userId,trip.owner)
        await client.query(`INSERT INTO bookmarks SELECT $1,t.id FROM trips t WHERE ${visible} AND t.id=$2 ON CONFLICT DO NOTHING`,[req.userId,req.params.id])
      })
    } else await db.query('DELETE FROM bookmarks WHERE traveller=$1 AND trip=$2',[req.userId,req.params.id])
    res.sendStatus(204)
  }),
)
diaryRoutes.put(
  '/follows/:id',
  route(async (req, res) => {
    if (req.userId === req.params.id) reject('Choose another contributor.')
    if (req.body.enabled) {
      await transaction(async client => {
        await ensureInteraction(client,req.userId,req.params.id)
        await client.query('INSERT INTO follows VALUES ($1,$2) ON CONFLICT DO NOTHING',[req.userId,req.params.id])
      })
    } else await db.query('DELETE FROM follows WHERE traveller=$1 AND contributor=$2',[req.userId,req.params.id])
    res.sendStatus(204)
  }),
)
diaryRoutes.put(
  '/trips/:id/share',
  route(async (req, res) => {
    const recipient = await resolveTraveller(req.body.recipient)
    changed(
      await db.query('SELECT FROM trips WHERE owner=$1 AND id=$2 AND NOT is_spot', [req.userId, req.params.id]),
    )
    if (req.body.enabled) {
      await transaction(async client => {
        await ensureInteraction(client,req.userId,recipient)
        changed(await client.query('SELECT FROM travellers WHERE id=$1',[recipient]))
        await client.query('INSERT INTO shares VALUES ($1,$2) ON CONFLICT DO NOTHING',[req.params.id,recipient])
      })
    } else {
      await transaction(async client => {
        await client.query('DELETE FROM shares WHERE trip=$1 AND recipient=$2',[req.params.id,recipient])
        await client.query('DELETE FROM diary_links WHERE trip=$1 AND recipient=$2',[req.params.id,recipient])
      })
    }
    res.sendStatus(204)
  }),
)
