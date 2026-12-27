import express from 'express'
import { Readable } from 'node:stream'
import { reject } from '../diary-fields.js'
import { photoUrl } from '../photos.js'
import { moderationPhoto, moderationQueue, reviewAppeal, reviewReport, reviewSignal, submitAppeal, submitReport, trustActivity } from '../db/moderation.js'

export const moderationRoutes = express.Router()
const route = fn => (req, res, next) => Promise.resolve(fn(req, res)).catch(next)

moderationRoutes.post('/pins/:id/report', route(async (req, res) => res.status(201).json(await submitReport(req.userId, req.params.id, req.body))))
moderationRoutes.get('/trust', route(async (req, res) => res.json(await trustActivity(req.userId))))
moderationRoutes.post('/trust/reports/:id/appeal', route(async (req, res) => res.status(201).json(await submitAppeal(req.userId, req.params.id, req.body))))
moderationRoutes.get('/moderation', route(async (req, res) => res.json(await moderationQueue(req.userId))))
moderationRoutes.put('/moderation/reports/:id', route(async (req, res) => {
  await reviewReport(req.userId, req.params.id, req.body)
  res.sendStatus(204)
}))
moderationRoutes.put('/moderation/appeals/:id', route(async (req, res) => {
  await reviewAppeal(req.userId, req.params.id, req.body)
  res.sendStatus(204)
}))
moderationRoutes.put('/moderation/signals', route(async (req, res) => {
  await reviewSignal(req.userId, req.body)
  res.sendStatus(204)
}))
moderationRoutes.get('/moderation/reports/:id/photo', route(async (req, res) => {
  const image = await fetch(photoUrl(await moderationPhoto(req.userId, req.params.id)))
  if (!image.ok) reject('Photo unavailable.', 502)
  res.type('jpg')
  Readable.fromWeb(image.body).on('error', () => res.destroy()).pipe(res)
}))
