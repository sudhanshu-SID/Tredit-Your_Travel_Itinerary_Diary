import express from 'express'
import { budget } from './request-budget.js'
import { db } from '../db/index.js'
import { getDestination, searchCatalog } from '../db/catalog.js'
import { addEntryToPlan, findEntries, getEntry, savedEntries, savedIds, setSaved } from '../db/discovery.js'
export const discoveryRoutes = express.Router()
const readBudget=budget(new Map(),90)
const writeBudget=budget(new Map(),24)
const route = fn => (req,res,next) => Promise.resolve(fn(req,res)).catch(next)
discoveryRoutes.get('/catalog',readBudget,route(async(req,res)=>res.json(await searchCatalog(db,req.query))))
discoveryRoutes.get('/catalog/:slug',readBudget,route(async(req,res)=>res.json(await getDestination(db,req.params.slug))))
discoveryRoutes.get('/discovery/entries',readBudget,route(async(req,res)=>res.json(await findEntries(req.userId,req.query))))
discoveryRoutes.get('/discovery/saved',readBudget,route(async(req,res)=>res.json(await savedEntries(req.userId,req.query))))
discoveryRoutes.get('/discovery/saved/ids',readBudget,route(async(req,res)=>res.json(await savedIds(req.userId))))
discoveryRoutes.get('/discovery/entries/:id',readBudget,route(async(req,res)=>res.json(await getEntry(req.userId,req.params.id))))
discoveryRoutes.put('/discovery/entries/:id/saved',writeBudget,route(async(req,res)=>{await setSaved(req.userId,req.params.id,req.body.enabled);res.sendStatus(204)}))
discoveryRoutes.post('/discovery/entries/:id/plan',writeBudget,route(async(req,res)=>{await addEntryToPlan(req.userId,req.params.id,req.body);res.sendStatus(204)}))
