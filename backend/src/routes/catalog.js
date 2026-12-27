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
