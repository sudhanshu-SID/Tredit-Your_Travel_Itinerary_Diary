import express from 'express'
import { db, transaction } from '../db/index.js'
import { budget } from './request-budget.js'
import { reject } from '../diary-fields.js'
import { resolveTraveller, profile, updateProfile, visits, saveVisit } from '../db/profiles.js'
import { blockTraveller, blocks, reportTraveller, userReports, reviewUserReport, listLinks, createLink, redeemLink, revokeLink, collaborators, setCollaborator, editSharedPlan, feedback, ownFeedback, feedbackSummary, ownUserReports } from '../db/interactions.js'
import { exportAccount, requestAccountDeletion, requireActiveAccount } from '../db/accounts.js'

export const profileRoutes=express.Router()
const route=fn=>(req,res,next)=>Promise.resolve(fn(req,res)).catch(next)
const read=budget(new Map(),90),write=budget(new Map(),30)
profileRoutes.put('/me/onboarding',write,route(async(req,res)=>{
  await transaction(async client=>{
    await requireActiveAccount(client,req.userId,true)
    const result=await client.query('UPDATE travellers SET onboarding_completed_at=coalesce(onboarding_completed_at,now()) WHERE id=$1 RETURNING onboarding_completed_at',[req.userId])
    if(!result.rowCount)reject('Account unavailable.',404)
  })
  res.json({viewerId:req.userId,onboardingComplete:true})
}))
profileRoutes.get('/me/profile',read,route(async(req,res)=>res.json(await profile(req.userId,req.userId))))
profileRoutes.put('/me/profile',write,route(async(req,res)=>{await updateProfile(req.userId,req.body);res.sendStatus(204)}))
profileRoutes.get('/travellers/:id/profile',read,route(async(req,res)=>res.json(await profile(req.userId,await resolveTraveller(req.params.id),true))))
profileRoutes.get('/me/visits',read,route(async(req,res)=>res.json(await visits(req.userId))))
profileRoutes.put('/me/visits/:id',write,route(async(req,res)=>{await saveVisit(req.userId,req.params.id,req.body);res.sendStatus(204)}))
profileRoutes.delete('/me/visits/:id',write,route(async(req,res)=>{await db.query('DELETE FROM personal_visits WHERE id=$1 AND traveller=$2',[req.params.id,req.userId]);res.sendStatus(204)}))
profileRoutes.get('/me/traveller-reports',read,route(async(req,res)=>res.json(await ownUserReports(req.userId))))
profileRoutes.get('/me/blocks',read,route(async(req,res)=>res.json(await blocks(req.userId))))
profileRoutes.put('/travellers/:id/block',write,route(async(req,res)=>{await blockTraveller(req.userId,await resolveTraveller(req.params.id),req.body.enabled);res.sendStatus(204)}))
profileRoutes.post('/travellers/:id/report',write,route(async(req,res)=>res.status(201).json(await reportTraveller(req.userId,req.params.id,req.body))))
profileRoutes.get('/moderation/travellers',read,route(async(req,res)=>res.json(await userReports(req.userId))))
profileRoutes.put('/moderation/travellers/:id',write,route(async(req,res)=>{await reviewUserReport(req.userId,req.params.id,req.body);res.sendStatus(204)}))
profileRoutes.get('/trips/:id/links',read,route(async(req,res)=>res.json(await listLinks(req.userId,req.params.id))))
profileRoutes.post('/trips/:id/links',write,route(async(req,res)=>res.status(201).json(await createLink(req.userId,req.params.id,await resolveTraveller(req.body.recipient)))))
profileRoutes.post('/share-links/redeem',write,route(async(req,res)=>res.json(await redeemLink(req.userId,req.body.token))))
profileRoutes.delete('/trips/:id/links/:link',write,route(async(req,res)=>{await revokeLink(req.userId,req.params.id,req.params.link);res.sendStatus(204)}))
profileRoutes.get('/trips/:id/collaborators',read,route(async(req,res)=>res.json(await collaborators(req.userId,req.params.id))))
profileRoutes.put('/trips/:id/collaborators',write,route(async(req,res)=>{await setCollaborator(req.userId,req.params.id,{...req.body,recipient:await resolveTraveller(req.body.recipient)});res.sendStatus(204)}))
profileRoutes.post('/trips/:id/collaborative-edit',write,route(async(req,res)=>{await editSharedPlan(req.userId,req.params.id,req.body);res.sendStatus(204)}))
profileRoutes.get('/me/interaction-feedback',read,route(async(req,res)=>res.json(await ownFeedback(req.userId))))
profileRoutes.put('/me/interaction-feedback',write,route(async(req,res)=>{await feedback(req.userId,req.body);res.sendStatus(204)}))
profileRoutes.get('/moderation/interaction-feedback',read,route(async(req,res)=>res.json(await feedbackSummary(req.userId))))
profileRoutes.get('/me/export',read,route(async(req,res)=>{
  res.set('Content-Disposition','attachment; filename="tredit-records.json"')
  res.json(await exportAccount(req.userId))
}))
profileRoutes.delete('/me/account',write,route(async(req,res)=>{
  await requestAccountDeletion(req.userId,req.body.confirmation)
  await req.finishDeletion?.()
  res.status(202).json({status:'deletion-requested'})
}))
