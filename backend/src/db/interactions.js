import { randomBytes, createHash } from 'node:crypto'
import { db, transaction } from './index.js'
import { field, reject } from '../diary-fields.js'
import { applyPlanOperation } from './planning.js'

const hash = token => createHash('sha256').update(token).digest('hex')
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i
function validId(id) { if(typeof id!=='string'||!uuid.test(id)) reject('Invalid identifier.') }
async function pairLock(client,first,second) {
  await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',['interaction:'+JSON.stringify([first,second].sort())])
}
async function target(client,actor,id) {
  field(id,128,true)
  if(actor===id) reject('Choose another traveller.')
  if(!(await client.query('SELECT 1 FROM travellers WHERE id=$1',[id])).rowCount) reject('Traveller unavailable.',404)
}
export async function ensureInteraction(client,actor,id) {
  await pairLock(client,actor,id)
  const {rows:[allowed]}=await client.query('SELECT can_interact($1,$2) AS allowed',[actor,id])
  if(!allowed.allowed) reject('This interaction is unavailable.',404)
}
export async function blockTraveller(actor,id,enabled) {
  if(typeof enabled!=='boolean') reject('Choose whether to block this traveller.')
  await transaction(async client=>{
    await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',['block-budget:'+actor])
    await pairLock(client,actor,id)
    if(!enabled) {await client.query('DELETE FROM traveller_blocks WHERE blocker=$1 AND blocked=$2',[actor,id]);return}
    await target(client,actor,id)
    const {rows:[count]}=await client.query('SELECT count(*)::int AS count FROM traveller_blocks WHERE blocker=$1',[actor])
    if(count.count>=500 && !(await client.query('SELECT 1 FROM traveller_blocks WHERE blocker=$1 AND blocked=$2',[actor,id])).rowCount)reject('Blocked traveller list is full.',409)
    await client.query('INSERT INTO traveller_blocks(blocker,blocked) VALUES($1,$2) ON CONFLICT DO NOTHING',[actor,id])
    await client.query(`DELETE FROM companion_links l USING companion_cards a,companion_cards b
      WHERE a.owner=$1 AND b.owner=$2 AND ((l.sender=a.id AND l.recipient=b.id) OR (l.sender=b.id AND l.recipient=a.id))`,[actor,id])
    await client.query('DELETE FROM follows WHERE (traveller=$1 AND contributor=$2) OR (traveller=$2 AND contributor=$1)',[actor,id])
    for(const [table,column] of [['shares','recipient'],['diary_links','recipient'],['plan_collaborators','traveller'],['bookmarks','traveller']]) {
      await client.query(`DELETE FROM ${table} a USING trips t WHERE a.trip=t.id AND ((a.${column}=$1 AND t.owner=$2) OR (a.${column}=$2 AND t.owner=$1))`,[actor,id])
    }
    for(const table of ['helpful','tip_confirmations','saved_entries']) {
      await client.query(`DELETE FROM ${table} a USING pins p,trips t WHERE a.pin=p.id AND p.trip=t.id AND ((a.traveller=$1 AND t.owner=$2) OR (a.traveller=$2 AND t.owner=$1))`,[actor,id])
    }
    await client.query('DELETE FROM helpful_notifications WHERE (traveller=$1 AND recipient=$2) OR (traveller=$2 AND recipient=$1)',[actor,id])
  })
}
export async function blocks(actor) {
  const {rows}=await db.query('SELECT u.id,u.name FROM traveller_blocks b JOIN travellers u ON u.id=b.blocked WHERE b.blocker=$1 ORDER BY b.created_at DESC LIMIT 500',[actor])
  return rows
}
export async function reportTraveller(actor,id,body) {
  if(!['harassment','spam','impersonation','safety','other'].includes(body.reason)) reject('Choose a report reason.')
  const details=field(body.details,1500,true)
  return transaction(async client=>{
    await target(client,actor,id)
    await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',['user-report:'+actor])
    const {rows:[existing]}=await client.query("SELECT id FROM traveller_reports WHERE reporter=$1 AND subject=$2 AND status='pending'",[actor,id])
    if(existing)return existing
    const {rows:[count]}=await client.query("SELECT count(*)::int AS count FROM traveller_reports WHERE reporter=$1 AND created_at>now()-interval '1 day'",[actor])
    if(count.count>=10)reject('Report limit reached. Try again tomorrow.',429)
    const {rows:[report]}=await client.query('INSERT INTO traveller_reports(reporter,subject,reason,details) VALUES($1,$2,$3,$4) RETURNING id',[actor,id,body.reason,details])
    return report
  })
}
async function requireReviewer(client,actor) {
  if(!(await client.query('SELECT 1 FROM moderators WHERE traveller=$1',[actor])).rowCount) reject('Reviewer access required.',403)
}
export async function userReports(actor) {
  await requireReviewer(db,actor)
  const {rows}=await db.query(`SELECT r.id,r.reason,r.details,r.created_at AS "createdAt",u.name AS subject FROM traveller_reports r JOIN travellers u ON u.id=r.subject
    WHERE r.status='pending' AND r.reporter<>$1 AND r.subject<>$1 ORDER BY r.created_at LIMIT 50`,[actor])
  return rows
}
export async function reviewUserReport(actor,id,body) {
  validId(id)
  await transaction(async client=>{
    await requireReviewer(client,actor)
    const note=field(body.note,1000,true)
    const result=await client.query("UPDATE traveller_reports SET status='resolved',reviewer=$1,review_note=$3,reviewed_at=now() WHERE id=$2 AND status='pending' AND reporter<>$1 AND subject<>$1",[actor,id,note])
    if(!result.rowCount)reject('Report unavailable for review.',404)
  })
}
async function ownedTrip(client,actor,id,status) {
  validId(id)
  const {rows:[trip]}=await client.query('SELECT id,status,published,owner,planned_days,revision::text FROM trips WHERE id=$1 AND owner=$2 AND NOT is_spot FOR UPDATE',[id,actor])
  if(!trip||trip.status!==status)reject('This trip is unavailable.',404)
  return trip
}
export async function listLinks(actor,id) {
  validId(id)
  const {rows}=await db.query(`SELECT l.id,u.name,l.recipient,l.expires_at AS "expiresAt",l.redeemed_at AS "redeemedAt"
    FROM diary_links l JOIN trips t ON t.id=l.trip JOIN travellers u ON u.id=l.recipient WHERE t.owner=$1 AND t.id=$2 AND l.expires_at>now() ORDER BY l.created_at DESC LIMIT 100`,[actor,id])
  return rows
}
export async function createLink(actor,id,recipient) {
  const token=randomBytes(32).toString('hex')
  await transaction(async client=>{
    await target(client,actor,recipient)
    await ensureInteraction(client,actor,recipient)
    const trip=await ownedTrip(client,actor,id,'archived')
    if(trip.published)reject('Use the public diary URL for a published diary.')
    await client.query('DELETE FROM diary_links WHERE trip=$1 AND (recipient=$2 OR expires_at<=now())',[id,recipient])
    const {rows:[count]}=await client.query('SELECT count(*)::int AS count FROM diary_links WHERE trip=$1',[id])
    if(count.count>=100)reject('Private link limit reached. Revoke one before adding another.',409)
    await client.query("INSERT INTO diary_links(trip,recipient,token_hash,expires_at) VALUES($1,$2,$3,now()+interval '7 days')",[id,recipient,hash(token)])
  })
  return {token}
}
export async function redeemLink(actor,token) {
  if(typeof token!=='string'||!/^[a-f0-9]{64}$/.test(token))reject('This link is unavailable.',404)
  return transaction(async client=>{
    const {rows:[link]}=await client.query(`SELECT l.id,l.trip,t.owner FROM diary_links l JOIN trips t ON t.id=l.trip WHERE l.token_hash=$1 AND l.recipient=$2 AND l.expires_at>now() AND NOT t.published`,[hash(token),actor])
    if(!link)reject('This link is unavailable.',404)
    await ensureInteraction(client,actor,link.owner)
    const result=await client.query("UPDATE diary_links l SET redeemed_at=coalesce(l.redeemed_at,now()) FROM trips t WHERE l.id=$1 AND l.trip=t.id AND l.expires_at>now() AND NOT t.published RETURNING l.trip AS id",[link.id])
    if(!result.rowCount)reject('This link is unavailable.',404)
    return result.rows[0]
  })
}
export async function revokeLink(actor,trip,id) {
  validId(trip);validId(id)
  await db.query('DELETE FROM diary_links l USING trips t WHERE l.id=$2 AND l.trip=$3 AND t.id=l.trip AND t.owner=$1',[actor,id,trip])
}
export async function collaborators(actor,id) {
  validId(id)
  const {rows}=await db.query(`SELECT c.traveller AS id,u.name,c.role FROM plan_collaborators c JOIN trips t ON t.id=c.trip JOIN travellers u ON u.id=c.traveller
    WHERE t.id=$1 AND t.owner=$2 AND t.status='draft' ORDER BY u.name LIMIT 50`,[id,actor])
  return rows
}
export async function setCollaborator(actor,id,body) {
  const recipient=field(body.recipient,128,true)
  if(!['viewer','editor',null].includes(body.role))reject('Choose viewer, editor or revoke access.')
  await transaction(async client=>{
    if(body.role) {
      await target(client,actor,recipient)
      await ensureInteraction(client,actor,recipient)
    }
    await ownedTrip(client,actor,id,'draft')
    if(!body.role) {await client.query('DELETE FROM plan_collaborators WHERE trip=$1 AND traveller=$2',[id,recipient]);return}
    const {rows:[count]}=await client.query('SELECT count(*)::int AS count FROM plan_collaborators WHERE trip=$1',[id])
    if(count.count>=50&&!(await client.query('SELECT 1 FROM plan_collaborators WHERE trip=$1 AND traveller=$2',[id,recipient])).rowCount)reject('Collaborator limit reached.',409)
    await client.query('INSERT INTO plan_collaborators VALUES($1,$2,$3) ON CONFLICT(trip,traveller) DO UPDATE SET role=excluded.role',[id,recipient,body.role])
  })
}
export async function editSharedPlan(actor,id,body) {
  validId(id);validId(body.operationId);validId(body.stopId)
  if(!['stop-add','stop-edit','stop-delete'].includes(body.kind))reject('Choose a permitted plan edit.')
  await transaction(async client=>{
    const {rows:[owner]}=await client.query("SELECT owner FROM trips WHERE id=$1 AND status='draft' AND NOT is_spot",[id])
    if(!owner)reject('Plan unavailable.',404)
    await ensureInteraction(client,actor,owner.owner)
    const {rows:[trip]}=await client.query(`SELECT t.id,t.status,t.planned_days,t.revision::text FROM trips t JOIN plan_collaborators c ON c.trip=t.id
      WHERE t.id=$1 AND t.status='draft' AND c.traveller=$2 AND c.role='editor' FOR UPDATE OF t,c`,[id,actor])
    if(!trip)reject('Editor access required.',403)
    const {rows:[receipt]}=await client.query('SELECT trip FROM sync_receipts WHERE traveller=$1 AND operation=$2',[actor,body.operationId])
    if(receipt) {if(receipt.trip!==id)reject('Operation already used.',409);return}
    if(trip.revision!==body.expectedRevision)reject('This plan changed. Reopen it before editing.',409)
    const op={kind:body.kind,tripId:id,stopId:body.stopId,body:body.fields || {}}
    await applyPlanOperation(client,owner.owner,op,trip,null)
    await client.query('INSERT INTO sync_receipts(traveller,operation,trip,result) VALUES($1,$2,$3,$4)',[actor,body.operationId,id,JSON.stringify({shared:true})])
  })
}
export async function feedback(actor,body) {
  if(['comments','questions','replies'].some(key=>typeof body[key]!=='boolean')||!['immediate','digest','none'].includes(body.notifications))reject('Choose feedback preferences.')
  await db.query(`INSERT INTO interaction_feedback(traveller,comments,questions,replies,notifications,feedback) VALUES($1,$2,$3,$4,$5,$6)
    ON CONFLICT(traveller) DO UPDATE SET comments=excluded.comments,questions=excluded.questions,replies=excluded.replies,notifications=excluded.notifications,feedback=excluded.feedback,updated_at=now()`,[actor,body.comments,body.questions,body.replies,body.notifications,field(body.feedback,1000)])
}
export async function ownFeedback(actor) {
  const {rows:[row]}=await db.query('SELECT comments,questions,replies,notifications,feedback FROM interaction_feedback WHERE traveller=$1',[actor])
  return row || null
}
export async function feedbackSummary(actor) {
  await requireReviewer(db,actor)
  const {rows:[row]}=await db.query(`SELECT count(*)::int AS responses,count(*) FILTER(WHERE comments)::int AS comments,count(*) FILTER(WHERE questions)::int AS questions,
    count(*) FILTER(WHERE replies)::int AS replies,count(*) FILTER(WHERE notifications='immediate')::int AS immediate,
    count(*) FILTER(WHERE notifications='digest')::int AS digest,count(*) FILTER(WHERE notifications='none')::int AS none FROM interaction_feedback`)
  const {rows:notes}=await db.query("SELECT feedback FROM interaction_feedback WHERE btrim(feedback)<>'' ORDER BY updated_at DESC LIMIT 30")
  return {...row,notes:notes.map(item=>item.feedback)}
}

export async function ownUserReports(actor) {
  const {rows}=await db.query(`SELECT r.id,u.name AS subject,r.reason,r.status,r.created_at AS "createdAt",r.reviewed_at AS "reviewedAt" FROM traveller_reports r JOIN travellers u ON u.id=r.subject WHERE r.reporter=$1 ORDER BY r.created_at DESC LIMIT 50`,[actor])
  return rows
}
