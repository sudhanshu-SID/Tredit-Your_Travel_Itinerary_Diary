import { discoveryOrder, voteCount } from './discovery-order.js'
import { db, transaction } from './index.js'
import { field, reject } from '../diary-fields.js'
import { spotSourceVisible } from './spot-visibility.js'
import { ensureInteraction } from './interactions.js'

const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i
const validate = id => { if (typeof id !== 'string' || !uuid.test(id)) reject('Invalid entry identifier.') }
const publiclyAvailable = `can_interact($1,t.owner) AND t.published AND p.moderation_state<>'hidden' AND ${spotSourceVisible}`
const joins = 'FROM pins p JOIN trips t ON p.trip=t.id JOIN travellers u ON t.owner=u.id'
const projection = `p.id,CASE WHEN t.is_spot THEN 'spot' ELSE 'diary' END AS kind,
  CASE WHEN NOT t.is_spot THEN t.id END AS "tripId", t.destination,
  t.owner AS "ownerId", coalesce(p.entry->>'sourceAuthor',u.name) AS author,
  p.entry->>'type' AS type,p.entry->>'title' AS title,p.entry->>'locationName' AS place,
  p.entry->>'ethicalNote' AS advice,p.entry->>'note' AS details,p.entry->>'tipCategory' AS category,
  p.entry->>'observedOn' AS "observedOn",p.moderation_state AS "moderationState",
  CASE WHEN p.entry @> '{"shareDirections":true}' THEN p.entry->'lat' END AS lat,
  CASE WHEN p.entry @> '{"shareDirections":true}' THEN p.entry->'lng' END AS lng,
  ${voteCount} AS votes,p.added AS timestamp,
  p.entry ? 'photoId' AS "hasPhoto",
  EXISTS(SELECT FROM saved_entries b WHERE b.traveller=$1 AND b.pin=p.id) AS saved`

export async function findEntries(user, query) {
  const q = field(query.q,100)
  const type = field(query.type,20)
  if (type && !['note','food','spot','stay','transport'].includes(type)) reject('Invalid entry category.')
  const offset = Number(query.offset || 0)
  if (!Number.isInteger(offset) || offset < 0 || offset > 5000) reject('Invalid result page.')
  const { rows } = await transaction(async client => {
    await client.query("SET LOCAL statement_timeout='5000ms'")
    return client.query(`SELECT ${projection} ${joins}
      WHERE ${publiclyAvailable} AND NOT EXISTS(SELECT 1 FROM unnest($2::text[]) AS word WHERE strpos(lower(concat_ws(' ',p.entry->>'title',p.entry->>'locationName',p.entry->>'note',p.entry->>'ethicalNote',p.entry->>'tipCategory',t.destination,u.name)),word)=0)
      AND ($3='' OR p.entry->>'type'=$3)
      AND ($5='' OR (t.owner=$5 AND EXISTS(SELECT FROM traveller_profiles WHERE traveller=t.owner AND is_public)))
      AND ($6='' OR ($6='spots' AND t.is_spot) OR ($6='tips' AND NOT t.is_spot AND btrim(coalesce(p.entry->>'ethicalNote',''))<>'' AND NOT (p.entry ? 'sourceAuthor')))
      ORDER BY ${discoveryOrder(query.sort)} LIMIT 31 OFFSET $4`, [user,q.toLowerCase().split(/\s+/).filter(Boolean),type,offset,field(query.contributor,128),field(query.collection,10)])
  })
  return { entries:rows.slice(0,30), more:rows.length>30 }
}
export async function getEntry(user,id) {
  validate(id)
  const { rows:[entry] } = await db.query(`SELECT ${projection} ${joins} WHERE p.id=$2 AND ${publiclyAvailable}`,[user,id])
  if (!entry) reject('This entry is unavailable.',404)
  return entry
}
export async function savedEntries(user, query = {}) {
  const offset = Number(query.offset || 0)
  if (!Number.isInteger(offset) || offset < 0 || offset > 500) reject('Invalid saved entry page.')
  const { rows: page } = await db.query('SELECT pin AS id FROM saved_entries WHERE traveller=$1 ORDER BY saved_at DESC,pin LIMIT 31 OFFSET $2', [user, offset])
  const ids = page.slice(0,30).map(row => row.id)
  if (!ids.length) return { entries: [], unavailable: [], more: false }
  const { rows } = await db.query(`SELECT ${projection} ${joins} JOIN saved_entries b ON b.pin=p.id AND b.traveller=$1
    WHERE p.id=ANY($2::uuid[]) AND ${publiclyAvailable} ORDER BY b.saved_at DESC,b.pin`, [user,ids])
  const visibleIds = new Set(rows.map(row => row.id))
  return { entries: rows, unavailable: ids.filter(id => !visibleIds.has(id)).map(id => ({id})), more: page.length>30 }
}
export async function savedIds(user) {
  const {rows} = await db.query('SELECT pin AS id FROM saved_entries WHERE traveller=$1 LIMIT 500',[user])
  return rows.map(row => row.id)
}
export async function setSaved(user,id,enabled) {
  validate(id)
  if (typeof enabled !== 'boolean') reject('Choose whether to save this entry.')
  await transaction(async client => {
    await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',['saved-entries:'+user])
    if (!enabled) {
      await client.query('DELETE FROM saved_entries WHERE traveller=$1 AND pin=$2',[user,id])
      return
    }
    const { rows:[source] } = await client.query(`SELECT t.owner ${joins} WHERE p.id=$2 AND ${publiclyAvailable}`,[user,id])
    if (!source) reject('This entry is unavailable.',404)
    await ensureInteraction(client,user,source.owner)
    if ((await client.query('SELECT 1 FROM saved_entries WHERE traveller=$1 AND pin=$2',[user,id])).rowCount) return
    const {rows:[result]}=await client.query('SELECT count(*)::int AS count FROM saved_entries WHERE traveller=$1',[user])
    if (result.count>=500) reject('Your saved entries are full. Remove one before saving another.',409)
    await client.query('INSERT INTO saved_entries(traveller,pin) VALUES($1,$2) ON CONFLICT DO NOTHING',[user,id])
  })
}

export async function addEntryToPlan(user,id,body) {
  validate(id)
  validate(body.tripId)
  validate(body.stopId)
  await transaction(async client => {
    const {rows:[plan]}=await client.query("SELECT id,planned_days FROM trips WHERE id=$1 AND owner=$2 AND status='draft' AND NOT is_spot FOR UPDATE",[body.tripId,user])
    if (!plan) reject('Choose an available upcoming plan.',404)
    if (!Number.isInteger(body.day) || body.day<1 || body.day>plan.planned_days) reject('Choose a day within the plan.')
    const {rows:[existing]} = await client.query('SELECT trip,entry FROM planned_stops WHERE id=$1',[body.stopId])
    if (existing) {
      if (existing.trip===plan.id && existing.entry.sourcePinId===id) return
      reject('This stop identifier is unavailable.',409)
    }
    const {rows:[source]}=await client.query(`SELECT p.entry,u.name,t.destination,t.owner ${joins} WHERE p.id=$2 AND ${publiclyAvailable} FOR SHARE OF t,p`,[user,id])
    if (!source) reject('This entry is unavailable.',404)
    await ensureInteraction(client,user,source.owner)
    const e=source.entry
    const entry={type:e.type,title:e.title,locationName:e.locationName || source.destination,note:e.note,ethicalNote:e.ethicalNote,tipCategory:e.tipCategory,sourceAuthor:e.sourceAuthor || source.name,sourceUserId:e.sourceUserId || source.owner,sourcePinId:id}
    const {rows:[position]}=await client.query('SELECT coalesce(max(position),0)+1 AS next FROM planned_stops WHERE trip=$1 AND day=$2',[plan.id,body.day])
    await client.query('INSERT INTO planned_stops(id,trip,day,position,entry) VALUES($1,$2,$3,$4,$5)',[body.stopId,plan.id,body.day,position.next,entry])
  })
}
