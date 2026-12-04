import express from 'express'
import { Readable } from 'node:stream'
import { db } from '../db/index.js'
import { visible, snapshot } from '../db/diaries.js'
import { uploadPhoto, removePhoto, photoUrl } from '../photos.js'

export const diaryRoutes = express.Router()
const route = (fn) => (req, res, next) => Promise.resolve(fn(req, res)).catch(next)
function reject(message, status = 400) {
  throw Object.assign(new Error(message), { status })
}
function field(value, max, required = false) {
  if (value == null && !required) return ''
  if (typeof value !== 'string' || value.length > max || (required && !value.trim()))
    reject('Check the entry and try again.')
  return value.trim()
}
function coordinates(lat, lng) {
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180)
    reject('Invalid coordinates.')
}
function changed(result) {
  if (!result.rowCount) reject('This diary or action is unavailable.', 404)
}
diaryRoutes.get(
  '/state',
  route(async (req, res) => res.json(await snapshot(req.userId))),
)
diaryRoutes.post(
  '/profile',
  route(async (req, res) => {
    const name = field(req.body.name, 100, true)
    await db.query(
      'INSERT INTO travellers VALUES ($1,$2) ON CONFLICT(id) DO UPDATE SET name=excluded.name',
      [req.userId, name],
    )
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
    WITH source AS (SELECT * FROM trips WHERE id=$2 AND published),
    draft AS (INSERT INTO trips(owner,title,destination,status,source)
      SELECT $1,title,destination,'draft',id FROM source RETURNING id),
    copied AS (INSERT INTO pins(trip,day,entry)
      SELECT draft.id,p.day,(p.entry - 'photoId' - 'lat' - 'lng') ||
        jsonb_build_object('sourceAuthor',coalesce(p.entry->>'sourceAuthor',u.name))
      FROM draft,source JOIN travellers u ON u.id=source.owner JOIN pins p ON p.trip=source.id)
    SELECT id FROM draft`,
      [req.userId, req.params.id],
    )
    changed(result)
    res.status(201).json(result.rows[0])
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
        "UPDATE trips SET status='archived',finished=coalesce(finished,now()) WHERE owner=$1 AND id=$2 AND status<>'draft'",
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
    changed(
      await db.query(
        "UPDATE trips SET published=$3 WHERE owner=$1 AND id=$2 AND status='archived'",
        [req.userId, req.params.id, req.body.published],
      ),
    )
    res.sendStatus(204)
  }),
)
diaryRoutes.get(
  '/trips/:id/route',
  route(async (req, res) => {
    changed(
      await db.query('SELECT FROM trips WHERE owner=$1 AND id=$2', [req.userId, req.params.id]),
    )
    const { rows } = await db.query(
      'SELECT latitude,longitude FROM route_points WHERE trip=$1 ORDER BY id',
      [req.params.id],
    )
    res.json(rows.map(({ latitude, longitude }) => [latitude, longitude]))
  }),
)
diaryRoutes.post(
  '/trips/:id/route',
  route(async (req, res) => {
    const { lat, lng } = req.body
    coordinates(lat, lng)
    changed(
      await db.query(
        "INSERT INTO route_points(trip,latitude,longitude) SELECT id,$3,$4 FROM trips WHERE owner=$1 AND id=$2 AND status='active'",
        [req.userId, req.params.id, lat, lng],
      ),
    )
    res.sendStatus(204)
  }),
)
diaryRoutes.post(
  '/trips/:id/pins',
  route(async (req, res) => {
    const { lat, lng, type, photo } = req.body
    if (!['note', 'food', 'spot', 'stay', 'transport'].includes(type)) reject('Choose a pin type.')
    if (lat != null || lng != null) coordinates(lat, lng)
    const entry = {
      type,
      lat,
      lng,
      title: field(req.body.title, 160, true),
      note: field(req.body.note, 4000),
      locationName: field(req.body.locationName, 160),
      ethicalNote: field(req.body.ethicalNote, 2000),
    }
    const active = "SELECT id,day FROM trips WHERE owner=$1 AND id=$2 AND status='active'"
    changed(await db.query(active, [req.userId, req.params.id]))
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
diaryRoutes.get(
  '/pins/:id/photo',
  route(async (req, res) => {
    const result = await db.query(
      `SELECT p.entry->>'photoId' AS photo FROM pins p JOIN trips t ON t.id=p.trip WHERE ${visible} AND p.id=$2 AND p.entry ? 'photoId'`,
      [req.userId, req.params.id],
    )
    changed(result)
    const image = await fetch(photoUrl(result.rows[0].photo))
    if (!image.ok) reject('Photo unavailable.', 502)
    res.type('jpg')
    Readable.fromWeb(image.body)
      .on('error', () => res.destroy())
      .pipe(res)
  }),
)
diaryRoutes.put(
  '/pins/:id/helpful',
  route(async (req, res) => {
    if (req.body.enabled === false) {
      await db.query('DELETE FROM helpful WHERE traveller=$1 AND pin=$2', [
        req.userId,
        req.params.id,
      ])
    } else {
      changed(
        await db.query(
          `SELECT FROM pins p JOIN trips t ON t.id=p.trip WHERE p.id=$2 AND t.owner<>$1 AND t.published AND p.entry->>'ethicalNote'<>'' AND NOT (p.entry ? 'sourceAuthor')`,
          [req.userId, req.params.id],
        ),
      )
      await db.query(
        `INSERT INTO helpful SELECT $1,p.id FROM pins p JOIN trips t ON t.id=p.trip WHERE p.id=$2 AND t.owner<>$1 AND t.published AND p.entry->>'ethicalNote'<>'' AND NOT (p.entry ? 'sourceAuthor') ON CONFLICT DO NOTHING`,
        [req.userId, req.params.id],
      )
    }
    res.sendStatus(204)
  }),
)
diaryRoutes.put(
  '/trips/:id/bookmark',
  route(async (req, res) => {
    if (req.body.enabled)
      await db.query(
        `INSERT INTO bookmarks SELECT $1,t.id FROM trips t WHERE ${visible} AND t.id=$2 ON CONFLICT DO NOTHING`,
        [req.userId, req.params.id],
      )
    else
      await db.query('DELETE FROM bookmarks WHERE traveller=$1 AND trip=$2', [
        req.userId,
        req.params.id,
      ])
    res.sendStatus(204)
  }),
)
diaryRoutes.put(
  '/follows/:id',
  route(async (req, res) => {
    if (req.userId === req.params.id) reject('Choose another contributor.')
    if (req.body.enabled)
      await db.query('INSERT INTO follows VALUES ($1,$2) ON CONFLICT DO NOTHING', [
        req.userId,
        req.params.id,
      ])
    else
      await db.query('DELETE FROM follows WHERE traveller=$1 AND contributor=$2', [
        req.userId,
        req.params.id,
      ])
    res.sendStatus(204)
  }),
)
diaryRoutes.put(
  '/trips/:id/share',
  route(async (req, res) => {
    const recipient = field(req.body.recipient, 128, true)
    changed(
      await db.query('SELECT FROM trips WHERE owner=$1 AND id=$2', [req.userId, req.params.id]),
    )
    if (req.body.enabled) {
      changed(await db.query('SELECT FROM travellers WHERE id=$1', [recipient]))
      await db.query('INSERT INTO shares VALUES ($1,$2) ON CONFLICT DO NOTHING', [
        req.params.id,
        recipient,
      ])
    } else
      await db.query('DELETE FROM shares WHERE trip=$1 AND recipient=$2', [
        req.params.id,
        recipient,
      ])
    res.sendStatus(204)
  }),
)
