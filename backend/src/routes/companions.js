import express from 'express'
import { db, transaction } from '../db/index.js'
import { field, reject, changed } from '../diary-fields.js'
import { blockTraveller, reportTraveller, ensureInteraction } from '../db/interactions.js'
import { budget } from './request-budget.js'

const cities = ['Manali','Goa','Rishikesh','Jaipur','Kasol','McLeod Ganj']
const tags = ['Trekking','Photography','Local food','Cafés','Culture','Nature','Shared rides','Slow travel','Volunteering','Backpacking']
const activities = ['Morning hike','Photo walk','Local food walk','Café meetup','Shared cab','Trail cleanup']
const today = "(now() AT TIME ZONE 'Asia/Kolkata')::date"
const route = fn => (req,res,next) => Promise.resolve(fn(req,res)).catch(next)
const read = budget(new Map(),90), write = budget(new Map(),30)
export const companions = express.Router()

function uuid(value) {
  if(typeof value!=='string'||!(/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value))) reject('Invalid selection.')
  return value
}
async function quota(client,user,action,limit,period='day') {
  const result=await client.query(`
    INSERT INTO companion_limits VALUES($1,$2,date_trunc($3::text,now()),1)
    ON CONFLICT(traveller,action) DO UPDATE SET bucket=excluded.bucket,
      used=CASE WHEN companion_limits.bucket=excluded.bucket THEN companion_limits.used+1 ELSE 1 END
    RETURNING used`,[user,action,period])
  if(result.rows[0].used>limit) reject('Please wait before trying again.',429)
}
async function plans(client,user) {
  const {rows}=await client.query(`SELECT t.id,t.title,c.city,planned_start::text AS start,
      (planned_start+planned_days-1)::text AS finish
    FROM trips t JOIN unnest($2::text[]) AS c(city)
      ON lower(trim(split_part(t.destination,',',1)))=lower(c.city)
    WHERE owner=$1 AND NOT is_spot AND status IN ('draft','active') AND planned_days BETWEEN 1 AND 31
      AND planned_start<=${today}+180 AND planned_start+planned_days-1>=${today}
    ORDER BY planned_start LIMIT 100`,[user,cities])
  return rows
}

// Use the same visibility predicate for discovery, requests and every chat read/write.
const pairs = `FROM companion_cards me JOIN companion_cards peer ON peer.city=me.city AND peer.owner<>me.owner
  JOIN travellers u ON u.id=peer.owner
  LEFT JOIN companion_links l ON (l.sender=me.id AND l.recipient=peer.id) OR (l.recipient=me.id AND l.sender=peer.id)
  WHERE me.owner=$1 AND least(me.last_day,peer.last_day)>=${today}
    AND greatest(me.first_day,peer.first_day)-least(me.last_day,peer.last_day)
      <= CASE WHEN me.flexible AND peer.flexible THEN 3 ELSE 0 END
    AND can_interact(me.owner,peer.owner) AND l.state IS DISTINCT FROM 'closed'`
const joinable = `peer.event_day BETWEEN greatest(me.first_day,${today}) AND me.last_day`
const available = `peer.seats-coalesce((SELECT sum(g.party)::int FROM companion_links a
  JOIN companion_cards g ON g.id=a.sender WHERE a.recipient=peer.id AND a.adventure AND a.state='accepted'),0)`
const summary = `SELECT peer.id,u.handle,peer.party,peer.interests,
  to_char(peer.first_day,'Mon YYYY') AS month,
  greatest(me.first_day,peer.first_day)<=least(me.last_day,peer.last_day) AS overlap,
  ARRAY(SELECT unnest(me.interests) INTERSECT SELECT unnest(peer.interests)) AS shared,
  CASE WHEN ${joinable} THEN peer.activity END AS activity,
  CASE WHEN ${joinable} THEN ${available} END AS remaining,
  l.state,l.sender=me.id AS outgoing,l.adventure,
  CASE WHEN l.adventure AND l.state='accepted' THEN
    (CASE WHEN l.sender=me.id THEN peer.event_day ELSE me.event_day END)::text END AS meetup,
  (SELECT max(sent_at) FROM companion_messages WHERE thread=l.id) AS latest`

companions.get('/summary',read,route(async(req,res)=>{
  // A count is enough for Home and My trips. No other traveller's details here.
  const {rows:[counts]}=await db.query(`SELECT me.city,
    count(*) FILTER (WHERE l.state='pending' AND l.recipient=me.id)::int AS incoming,
    count(*) FILTER (WHERE l.state='accepted')::int AS connected,
    count(*) FILTER (WHERE l.id IS NULL)::int AS suggestions
    ${pairs} GROUP BY me.city`,[req.userId])
  res.json(counts||{})
}))

companions.get('/',read,route(async(req,res)=>{
  const user=req.userId
  // Expiry is enforced on every read. Also remove expired data in bounded batches.
  await db.query(`DELETE FROM companion_cards WHERE id IN
    (SELECT id FROM companion_cards WHERE last_day<${today} ORDER BY last_day LIMIT 25 FOR UPDATE SKIP LOCKED)`)
  const {rows:[me]}=await db.query(`SELECT u.handle,p.interests,c.id,c.city,c.trip,c.party,c.activity,c.seats,
      c.first_day::text AS start,c.last_day::text AS finish,c.event_day::text AS event,c.interests AS selected,c.flexible
    FROM travellers u LEFT JOIN traveller_profiles p ON p.traveller=u.id
    LEFT JOIN companion_cards c ON c.owner=u.id AND c.last_day>=${today} WHERE u.id=$1`,[user])
  if(!me) reject('Sign in to continue.',403)
  const matches=me.id?(await db.query(`${summary} ${pairs}
    ORDER BY (l.id IS NOT NULL) DESC,overlap DESC,cardinality(ARRAY(SELECT unnest(me.interests) INTERSECT SELECT unnest(peer.interests))) DESC,
      peer.created_at DESC LIMIT 60`,[user])).rows:[]
  res.json({cities,tags,activities,me,matches,plans:await plans(db,user)})
}))

companions.post('/',write,route(async(req,res)=>{
  const {adult,trip,party,flexible,interests,activity,event,seats}=req.body
  if(adult!==true||![1,2].includes(party)||typeof flexible!=='boolean'||!Array.isArray(interests)||
    !interests.length||interests.length>6||new Set(interests).size!==interests.length||interests.some(i=>!tags.includes(i)))
    reject('Confirm you are 18 or older and select 1 to 6 interests.')
  await transaction(async client=>{
    await quota(client,req.userId,'publish',3)
    changed(await client.query('SELECT id FROM trips WHERE owner=$1 AND id=$2 FOR UPDATE',[req.userId,uuid(trip)]))
    const plan=(await plans(client,req.userId)).find(p=>p.id===trip)
    if(!plan) reject('Choose an eligible plan.')
    if(activity && (!activities.includes(activity)||!Number.isInteger(seats)||seats<1||seats>5||
      typeof event!=='string'||!/^\d{4}-\d\d-\d\d$/.test(event)||event<plan.start||event>plan.finish||
      !Number.isFinite(Date.parse(event))||new Date(event).toISOString().slice(0,10)!==event||
      !(await client.query(`SELECT 1 WHERE $1::date>=${today}`,[event])).rowCount))
      reject('Choose an activity date during the trip and 1 to 5 open places.')
    await client.query(`DELETE FROM companion_cards WHERE owner=$1 AND last_day<${today}`,[req.userId])
    const result=await client.query(`INSERT INTO companion_cards(owner,trip,city,first_day,last_day,party,flexible,interests,activity,event_day,seats)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) ON CONFLICT DO NOTHING`,
      [req.userId,trip,plan.city,plan.start,plan.finish,party,flexible,interests,activity||null,activity?event:null,activity?seats:0])
    if(!result.rowCount) reject('Withdraw your existing listing first.',409)
  })
  res.sendStatus(204)
}))
companions.put('/interests',write,route(async(req,res)=>{
  const {interests}=req.body
  if(!Array.isArray(interests)||interests.length>12||interests.some(i=>!tags.includes(i))) reject('Choose valid interests.')
  const saved=await db.query(`INSERT INTO traveller_profiles(traveller,interests) VALUES($1,$2)
    ON CONFLICT(traveller) DO UPDATE SET interests=excluded.interests
    WHERE NOT traveller_profiles.is_public AND cardinality(traveller_profiles.interests)=0`,[req.userId,[...new Set(interests)]])
  if(!saved.rowCount) reject('Update your existing interests in Profile → About.',409)
  res.sendStatus(204)
}))

companions.delete('/:card',write,route(async(req,res)=>{
  changed(await db.query('DELETE FROM companion_cards WHERE id=$1 AND owner=$2',[uuid(req.params.card),req.userId]))
  res.sendStatus(204)
}))

companions.get('/:peer/chat',read,route(async(req,res)=>{
  const messages=await db.query(`SELECT m.id,m.author=$1 AS mine,m.body,m.sent_at AS sent
    FROM companion_messages m WHERE thread=(SELECT l.id ${pairs} AND l.state='accepted' AND peer.id=$2)
    ORDER BY m.sent_at DESC LIMIT 80`,[req.userId,uuid(req.params.peer)])
  res.json(messages.rows.reverse())
}))

companions.post('/:peer',write,route(async(req,res)=>{
  const user=req.userId, id=uuid(req.params.peer), {action,body}=req.body
  const args=[user,id]
  const {rows:[target]}=await db.query(`SELECT peer.owner ${pairs} AND peer.id=$2`,args)
  if(!target) reject('This match is unavailable.',404)
  if(action==='block') await blockTraveller(user,target.owner,true)
  else if(action==='report') await reportTraveller(user,target.owner,{reason:'safety',details:field(body,1300,true)})
  else await transaction(async client=>{
    await ensureInteraction(client,user,target.owner)
    // Lock both cards in a fixed order before rechecking capacity and consent.
    await client.query('SELECT id FROM companion_cards WHERE owner=$1 OR id=$2 ORDER BY id FOR UPDATE',args)
    const {rows:[pair]}=await client.query(`SELECT me.id,l.id AS thread,l.state,l.recipient=me.id AS incoming,
      l.adventure,me.party,peer.party AS guests,(${joinable}) AS eligible,${available} AS free,
      me.event_day>=${today} AS upcoming ${pairs} AND peer.id=$2`,args)
    if(!pair) reject('This match is unavailable.',404)
    if(action==='request'||action==='join'){
      if(pair.thread) reject('You already have a request with this traveller.',409)
      if(action==='join'&&(!pair.eligible||pair.free<pair.party)) reject('This outing is unavailable.',409)
      await quota(client,user,'request',8)
      await client.query('INSERT INTO companion_links(sender,recipient,adventure) VALUES($1,$2,$3)',[pair.id,id,action==='join'])
    } else if(action==='accept'&&pair.incoming&&pair.state==='pending'){
      if(pair.adventure){
        const {rows:[host]}=await client.query(`SELECT ${available} AS free FROM companion_cards peer WHERE peer.id=$1`,[pair.id])
        if(!pair.upcoming||host.free<pair.guests) reject('This outing has ended or is full.',409)
      }
      await client.query("UPDATE companion_links SET state='accepted' WHERE id=$1",[pair.thread])
    } else if(action==='close'&&pair.thread){
      await client.query("UPDATE companion_links SET state='closed' WHERE id=$1",[pair.thread])
      await client.query('DELETE FROM companion_messages WHERE thread=$1',[pair.thread])
    } else if(action==='message'&&pair.state==='accepted'){
      await quota(client,user,'chat',15,'minute')
      await client.query('INSERT INTO companion_messages(thread,author,body) VALUES($1,$2,$3)',[pair.thread,user,field(body,800,true)])
    } else reject('Action unavailable.',403)
  })
  res.sendStatus(204)
}))
