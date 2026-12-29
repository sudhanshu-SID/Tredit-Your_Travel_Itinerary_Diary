import { createHash } from 'node:crypto'
import { db, transaction } from './index.js'
import { reject } from '../diary-fields.js'
import { queuePhotoCleanup, processPhotoCleanup } from './photo-cleanup.js'
import { trustActivity } from './moderation.js'
import { profile, visits } from './profiles.js'

const accountHash = id => createHash('sha256').update(id).digest('hex')
export async function requireActiveAccount(client,id,lock=false) {
  const key=accountHash(id)
  if(lock) await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',['account:'+key])
  if((await client.query('SELECT 1 FROM account_deletions WHERE account_hash=$1',[key])).rowCount) reject('This account is being deleted or is unavailable.',410)
}
export async function exportAccount(id) {
  // Never return internal photo identifiers, tokens, other travellers' private records or anonymous reporter identities.
  const {rows:trips}=await db.query('SELECT id,title,destination,status,published,started,finished,day,planned_start,planned_days,is_spot FROM trips WHERE owner=$1 ORDER BY started',[id])
  const {rows:pins}=await db.query(`SELECT p.id,p.trip,p.day,p.position,p.added,p.entry-'photoId' AS entry,
    CASE WHEN p.entry ? 'photoId' THEN CASE WHEN t.is_spot THEN '/api/spots/'||p.id||'/photo' ELSE '/api/pins/'||p.id||'/photo' END END AS "photoDownload"
    FROM pins p JOIN trips t ON t.id=p.trip WHERE t.owner=$1 ORDER BY p.trip,p.day,p.position`,[id])
  const {rows:stops}=await db.query(`SELECT s.id,s.trip,s.day,s.position,s.visit_status,s.entry-'photoId' AS entry,
    CASE WHEN s.entry ? 'photoId' THEN '/api/planned-stops/'||s.id||'/photo' END AS "photoDownload"
    FROM planned_stops s JOIN trips t ON t.id=s.trip WHERE t.owner=$1 ORDER BY s.trip,s.day,s.position`,[id])
  const {rows:routes}=await db.query('SELECT r.* FROM route_points r JOIN trips t ON t.id=r.trip WHERE t.owner=$1 ORDER BY r.trip,r.id',[id])
  const {rows:saved}=await db.query('SELECT pin,saved_at FROM saved_entries WHERE traveller=$1',[id])
  const {rows:bookmarks}=await db.query('SELECT trip FROM bookmarks WHERE traveller=$1',[id])
  const {rows:shares}=await db.query('SELECT s.trip,s.recipient FROM shares s JOIN trips t ON t.id=s.trip WHERE t.owner=$1',[id])
  const {rows:collaborators}=await db.query('SELECT c.trip,c.traveller,c.role FROM plan_collaborators c JOIN trips t ON t.id=c.trip WHERE t.owner=$1 OR c.traveller=$1',[id])
  const {rows:blocked}=await db.query('SELECT blocked,created_at FROM traveller_blocks WHERE blocker=$1',[id])
  const {rows:feedback}=await db.query('SELECT comments,questions,replies,notifications,feedback,updated_at FROM interaction_feedback WHERE traveller=$1',[id])
  const {rows:spotMetadata}=await db.query('SELECT s.pin,s.source_pin,s.from_diary,s.latitude,s.longitude,s.category,s.created_at FROM community_spots s JOIN pins p ON p.id=s.pin JOIN trips t ON t.id=p.trip WHERE t.owner=$1',[id])
  const {rows:userReports}=await db.query('SELECT subject,reason,details,status,created_at FROM traveller_reports WHERE reporter=$1',[id])
  const {rows:connections}=await db.query('SELECT traveller,contributor FROM follows WHERE traveller=$1 OR contributor=$1',[id])
  const {rows:links}=await db.query('SELECT l.trip,l.recipient,l.created_at,l.expires_at,l.redeemed_at FROM diary_links l JOIN trips t ON t.id=l.trip WHERE t.owner=$1 OR l.recipient=$1',[id])
  const {rows:responses}=await db.query("SELECT pin,'helpful' AS kind FROM helpful WHERE traveller=$1 UNION ALL SELECT pin,'confirmation' FROM tip_confirmations WHERE traveller=$1",[id])
  const {rows:companionCards}=await db.query('SELECT * FROM companion_cards WHERE owner=$1',[id])
  const {rows:companionMessages}=await db.query('SELECT thread,body,sent_at FROM companion_messages WHERE author=$1',[id])
  return { exportedAt:new Date().toISOString(),profile:await profile(id,id),visits:await visits(id),trips,pins,plannedStops:stops,routePoints:routes,spotMetadata,savedEntries:saved,bookmarks,shares,links,connections,collaborators,blocked,feedback,userReports,responses,companionCards,companionMessages,trust:await trustActivity(id) }
}

export async function requestAccountDeletion(id,confirmation,identityAlreadyDeleted=false) {
  if(confirmation!=='DELETE MY ACCOUNT') reject('Type DELETE MY ACCOUNT to confirm.')
  await transaction(async client=>{
    const key=accountHash(id)
    await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',['account:'+key])
    const {rows:[existing]}=await client.query('SELECT account_hash FROM account_deletions WHERE account_hash=$1',[key])
    if(existing) {
      if(identityAlreadyDeleted)await client.query('UPDATE account_deletions SET clerk_id=NULL,completed_at=coalesce(completed_at,now()) WHERE account_hash=$1',[key])
      return
    }
    const {rows:[person]}=await client.query('SELECT name FROM travellers WHERE id=$1 FOR UPDATE',[id])
    if(!person && !identityAlreadyDeleted)reject('Account unavailable.',404)
    await client.query('INSERT INTO account_deletions(account_hash,clerk_id,completed_at) VALUES($1,$2,CASE WHEN $2::text IS NULL THEN now() END)',[key,identityAlreadyDeleted?null:id])
    if(!person)return
    const {rows:photos}=await client.query(`SELECT p.entry->>'photoId' AS photo FROM pins p JOIN trips t ON t.id=p.trip WHERE t.owner=$1
      UNION ALL SELECT s.entry->>'photoId' FROM planned_stops s JOIN trips t ON t.id=s.trip WHERE t.owner=$1`,[id])
    await queuePhotoCleanup(client,photos.map(row=>row.photo))
    // Preserve the copied travel content and anonymize identifiable attribution; copies remain ineligible for recognition.
    for(const table of ['pins','planned_stops']) {
      await client.query(`UPDATE ${table} e SET entry=(e.entry-'sourceUserId'-'sourcePinId')||jsonb_build_object('sourceAuthor','Deleted traveller')
        FROM trips t WHERE e.trip=t.id AND t.owner<>$1 AND (e.entry->>'sourceUserId'=$1 OR
        (e.entry->>'sourceAuthor'=$2 AND (t.source IN (SELECT id FROM trips WHERE owner=$1) OR e.entry->>'sourcePinId' IN (SELECT p.id::text FROM pins p JOIN trips original ON original.id=p.trip WHERE original.owner=$1))))`,[id,person.name])
    }
    await client.query("DELETE FROM tip_reports WHERE author=$1 OR (reporter=$1 AND status='pending')",[id])
    await client.query("UPDATE tip_reports SET reporter=NULL,details='Report submitted by a deleted traveller.' WHERE reporter=$1",[id])
    await client.query('DELETE FROM tip_appeals WHERE appellant=$1',[id])
    await client.query("DELETE FROM recognition_signals WHERE subject=$1 OR details->>'author'=$1",[id])
    await client.query('DELETE FROM helpful WHERE traveller=$1',[id])
    await client.query('DELETE FROM follows WHERE traveller=$1 OR contributor=$1',[id])
    await client.query('DELETE FROM bookmarks WHERE traveller=$1',[id])
    await client.query('DELETE FROM shares WHERE recipient=$1',[id])
    await client.query('DELETE FROM trips WHERE owner=$1',[id])
    await client.query('DELETE FROM travellers WHERE id=$1',[id])
  })
  void processPhotoCleanup()
}

let processing
export function processAccountDeletions(deleteIdentity) {
  if(!processing) processing=drain(deleteIdentity).finally(()=>{processing=undefined})
  return processing
}
async function drain(deleteIdentity) {
  try {
    const {rows}=await db.query('SELECT account_hash,clerk_id FROM account_deletions WHERE clerk_id IS NOT NULL AND retry_after<=now() LIMIT 10')
    for(const row of rows) {
      try {
        try {await deleteIdentity(row.clerk_id)} catch(error){if(error.status!==404 && error.statusCode!==404)throw error}
        await db.query('UPDATE account_deletions SET clerk_id=NULL,completed_at=now() WHERE account_hash=$1',[row.account_hash])
      }catch{
        await db.query("UPDATE account_deletions SET retry_after=now()+interval '5 minutes' WHERE account_hash=$1 AND clerk_id IS NOT NULL",[row.account_hash])
      }
    }
    await db.query("DELETE FROM account_deletions WHERE completed_at<now()-interval '1 day'")
  }catch(error){console.error('Account deletion retry unavailable:',error.name)}
}
