import express from 'express'
import { Readable } from 'node:stream'
import { reject } from '../diary-fields.js'
import { photoUrl } from '../photos.js'
import { budget } from './request-budget.js'
import { createSpot, mapSpots, mySpots, nearbySpots, searchSpots, setSpotVisibility, spotDetail, spotPhoto, updateSpot } from '../db/spots.js'

export const spotRoutes = express.Router()
const route = fn => (req, res, next) => Promise.resolve(fn(req, res)).catch(next)
const readWindows = new Map()
const writeWindows = new Map()


const readBudget = budget(readWindows, 90)
const writeBudget = budget(writeWindows, 12)
spotRoutes.get('/spots', readBudget, route(async (req, res) => res.json(await mapSpots(req.query,req.userId))))
spotRoutes.get('/spots/search', readBudget, route(async (req, res) => res.json(await searchSpots(req.query,req.userId))))
spotRoutes.get('/spots/nearby', readBudget, route(async (req, res) => res.json(await nearbySpots(req.query,req.userId))))
spotRoutes.get('/spots/mine', readBudget, route(async (req, res) => res.json(await mySpots(req.userId))))
spotRoutes.get('/spots/:id', readBudget, route(async (req, res) => res.json(await spotDetail(req.userId, req.params.id))))
spotRoutes.post('/spots', writeBudget, route(async (req, res) => res.status(201).json(await createSpot(req.userId, req.body))))
spotRoutes.patch('/spots/:id', writeBudget, route(async (req, res) => {
  await updateSpot(req.userId, req.params.id, req.body)
  res.sendStatus(204)
}))
spotRoutes.put('/spots/:id/visibility', writeBudget, route(async (req, res) => {
  await setSpotVisibility(req.userId, req.params.id, req.body.published)
  res.sendStatus(204)
}))
spotRoutes.get('/spots/:id/photo', readBudget, route(async (req, res) => {
  const image = await fetch(photoUrl(await spotPhoto(req.userId, req.params.id),req.query.size==='thumb'),{signal:AbortSignal.timeout(15000)})
  if (!image.ok) reject('Photo unavailable.', 502)
  res.type('jpg')
  Readable.fromWeb(image.body).on('error', () => res.destroy()).pipe(res)
}))
