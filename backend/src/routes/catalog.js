import express from 'express'
import {db} from '../db/index.js'
import {getDestination,searchCatalog} from '../db/catalog.js'
import {budget} from './request-budget.js'

export const catalogRoutes=express.Router()
const readBudget=budget(new Map(),90,req=>req.ip)
const cache=new Map()
const ttl=60_000
async function cached(key,load){
  const now=Date.now()
  const existing=cache.get(key)
  if(existing&&existing.expires>now)return existing.promise
  if(cache.size>=128)cache.delete(cache.keys().next().value)
  const promise=load()
  cache.set(key,{expires:now+ttl,promise})
  try{return await promise}catch(error){if(cache.get(key)?.promise===promise)cache.delete(key);throw error}
}
function publicRead(key,load){
  return async(req,res,next)=>{
    try{
      const data=await cached(key(req),()=>load(req))
      res.set('Cache-Control','public, max-age=60')
      res.json(data)
    }catch(error){res.set('Cache-Control','no-store');next(error)}
  }
}
catalogRoutes.get('/catalog',readBudget,publicRead(req=>'catalog:'+JSON.stringify([req.query.q||'',req.query.featured==='1']),req=>searchCatalog(db,req.query)))
catalogRoutes.get('/catalog/:slug',readBudget,publicRead(req=>'destination:'+req.params.slug,req=>getDestination(db,req.params.slug)))

// Never project the authenticated diary or raw entry JSON into a guest response.
const published = "t.published AND t.status='archived' AND NOT t.is_spot"
const publicFields = 't.id,t.title,t.destination,t.day AS "currentDay"'
catalogRoutes.get('/public/diaries',readBudget,async(req,res,next)=>{
  res.set('Cache-Control','no-store')
  try {
    const q=String(req.query.q||'').trim().slice(0,120)
    const offset=Number(req.query.offset||0)
    if(!Number.isSafeInteger(offset)||offset<0||offset>2147483647)return res.sendStatus(400)
    const {rows}=await db.query(`SELECT ${publicFields} FROM trips t
      WHERE ${published} AND strpos(lower(t.title||' '||t.destination),lower($1))>0
      ORDER BY t.finished DESC NULLS LAST,t.id LIMIT 13 OFFSET $2`,[q,offset])
    res.json({items:rows.slice(0,12),more:rows.length>12})
  }catch(error){next(error)}
})
catalogRoutes.get('/public/diaries/:id',readBudget,async(req,res,next)=>{
  res.set('Cache-Control','no-store')
  try {
    if(!/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(req.params.id))return res.sendStatus(404)
    const {rows:[trip]}=await db.query(`SELECT ${publicFields},
      COALESCE((SELECT json_agg(json_build_object(
        'day',p.day,'title',p.entry->>'title','note',p.entry->>'note',
        'type',p.entry->>'type','locationName',p.entry->>'locationName',
        'ethicalNote',p.entry->>'ethicalNote','tipCategory',p.entry->>'tipCategory')
        ORDER BY p.day,p.position NULLS LAST,p.added,p.id)
        FROM pins p WHERE p.trip=t.id AND p.moderation_state<>'hidden'),'[]') AS pins
      FROM trips t WHERE t.id=$1 AND ${published}`,[req.params.id])
    if(!trip)return res.sendStatus(404)
    res.json(trip)
  }catch(error){next(error)}
})
