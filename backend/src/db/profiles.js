import { db, transaction } from './index.js'
import { coordinates, field, reject } from '../diary-fields.js'
import { spotSourceVisible } from './spot-visibility.js'
import { originalAdvice } from './recognition.js'

export async function resolveTraveller(value) {
  const input=field(value,128,true)
  if (!input.startsWith('@')) return input
  const {rows:[person]}=await db.query('SELECT id FROM travellers WHERE handle=$1',[input.slice(1).toLowerCase()])
  if (!person) reject('No traveller found with that username.',404)
  return person.id
}

const profileFields = `u.id,u.handle,u.name,u.onboarding_completed_at AS "onboardingCompletedAt",coalesce(p.bio,'') AS bio,coalesce(p.interests,'{}') AS interests,coalesce(p.preferences,'') AS preferences,
  coalesce(p.is_public,false) AS "isPublic",coalesce(p.show_stats,false) AS "showStats",coalesce(p.show_followers,false) AS "showFollowers",
  coalesce(p.show_following,false) AS "showFollowing",coalesce(p.show_preferences,false) AS "showPreferences"`

export async function profile(viewer, id, publicOnly=false) {
  const { rows:[person] } = await db.query(`SELECT ${profileFields} FROM travellers u LEFT JOIN traveller_profiles p ON p.traveller=u.id
    WHERE u.id=$2 AND (($1=u.id AND NOT $3::boolean) OR (p.is_public AND can_interact($1,u.id)))`,[viewer,id,publicOnly])
  if (!person) reject('This profile is private or unavailable.',404)
  const own = viewer===id && !publicOnly
  const result = own ? person : { id:person.id,handle:person.handle,name:person.name,bio:person.bio,interests:person.interests,...(person.showPreferences ? {preferences:person.preferences} : {}) }
  if (publicOnly && viewer!==id) {
    const {rowCount}=await db.query('SELECT FROM follows WHERE traveller=$1 AND contributor=$2',[viewer,id])
    result.followedByMe=Boolean(rowCount)
  }
  if (own || person.showStats) {
    const {rows:[stats]} = await db.query(`SELECT count(*)::int AS contributions,coalesce(sum((SELECT count(*) FROM helpful h WHERE h.pin=p.id AND h.traveller<>t.owner)),0)::int AS score,
      coalesce(sum((SELECT count(*) FROM tip_confirmations c WHERE c.pin=p.id AND c.traveller<>t.owner)),0)::int AS confirmations
      FROM pins p JOIN trips t ON t.id=p.trip WHERE t.owner=$1 AND t.published AND p.moderation_state<>'hidden' AND ${originalAdvice} AND ${spotSourceVisible}`,[id])
    result.stats=stats
  }
  if (own || person.showFollowers) {
    const {rows}=await db.query(`SELECT u.id,u.name,u.handle,count(*) OVER()::int AS total,coalesce(p.is_public,false) AS public FROM follows f JOIN travellers u ON u.id=f.traveller
      LEFT JOIN traveller_profiles p ON p.traveller=u.id WHERE f.contributor=$1 AND ($3::boolean OR p.is_public) AND can_interact($2,u.id) AND can_interact($1,u.id) ORDER BY u.name,u.id LIMIT 100`,[id,viewer,own])
    result.followerCount=rows[0]?.total || 0
    result.followers=rows
  }
  if (own || person.showFollowing) {
    const {rows}=await db.query(`SELECT u.id,u.name,u.handle,count(*) OVER()::int AS total,coalesce(p.is_public,false) AS public FROM follows f JOIN travellers u ON u.id=f.contributor
      LEFT JOIN traveller_profiles p ON p.traveller=u.id WHERE f.traveller=$1 AND ($3::boolean OR p.is_public) AND can_interact($2,u.id) AND can_interact($1,u.id) ORDER BY u.name,u.id LIMIT 100`,[id,viewer,own])
    result.followingCount=rows[0]?.total || 0
    result.following=rows
  }
  return result
}

export async function updateProfile(user, body) {
  const flags=['isPublic','showStats','showFollowers','showFollowing','showPreferences']
  if (flags.some(key=>typeof body[key]!=='boolean')) reject('Choose profile visibility settings.')
  if (!Array.isArray(body.interests) || body.interests.length>12) reject('Choose up to 12 interests.')
  const interests=[...new Set(body.interests.map(item=>field(item,50,true)))]
  try {
    await transaction(async client=>{
      if (body.handle !== undefined) {
        const handle=field(body.handle,31,true).replace(/^@/,'').toLowerCase()
        if (!/^[a-z][a-z0-9_]{2,29}$/.test(handle)) reject('Use 3 to 30 letters, numbers or underscores, starting with a letter.')
        const changed=await client.query('UPDATE travellers SET handle=$2 WHERE id=$1 AND (handle=$2 OR $3)',[user,handle,!/^traveller_[0-9]+$/.test(handle)])
        if(!changed.rowCount) reject('That username is reserved. Choose another.',409)
      }
      await client.query(`INSERT INTO traveller_profiles VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT(traveller) DO UPDATE SET
    bio=excluded.bio,interests=excluded.interests,preferences=excluded.preferences,is_public=excluded.is_public,show_stats=excluded.show_stats,
    show_followers=excluded.show_followers,show_following=excluded.show_following,show_preferences=excluded.show_preferences`,
    [user,field(body.bio,600),interests,field(body.preferences,600),...flags.map(key=>body[key])])
    })
  } catch(error) {
    if(error.constraint==='traveller_handle_unique')reject('That username is taken. Choose another.',409)
    throw error
  }
}

export async function visits(user) {
  const {rows:manual}=await db.query(`SELECT id,city,region,country,latitude AS lat,longitude AS lng,visited_on::text AS "visitedOn"
    FROM personal_visits WHERE traveller=$1 ORDER BY visited_on DESC NULLS LAST,id LIMIT 500`,[user])
  const {rows:recorded}=await db.query(`SELECT DISTINCT d.slug AS id,CASE WHEN d.kind IN ('city','town','village') THEN d.name ELSE '' END AS city,
    d.name,d.region,d.country,d.latitude AS lat,d.longitude AS lng FROM destinations d JOIN trips t ON t.owner=$1 AND NOT t.is_spot AND t.status<>'draft'
    AND EXISTS(SELECT 1 FROM pins p WHERE p.trip=t.id) AND (lower(trim(split_part(t.destination,',',1)))=lower(d.name) OR EXISTS(SELECT 1 FROM pins p WHERE p.trip=t.id AND lower(p.entry->>'locationName')=lower(d.name)))
    ORDER BY d.slug LIMIT 500`,[user])
  const {rows:unmapped}=await db.query(`SELECT DISTINCT t.destination FROM trips t WHERE t.owner=$1 AND NOT t.is_spot AND t.status<>'draft' AND EXISTS(SELECT FROM pins p WHERE p.trip=t.id)
    AND NOT EXISTS(SELECT FROM destinations d WHERE lower(d.name)=lower(t.destination)) ORDER BY t.destination LIMIT 100`,[user])
  return {manual,recorded,unmapped}
}
export async function saveVisit(user,id,body) {
  if (!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(id)) reject('Invalid visit identifier.')
  const city=field(body.city,120),region=field(body.region,120),country=field(body.country,120,true)
  if (body.lat!=null || body.lng!=null) coordinates(body.lat,body.lng)
  const date=body.visitedOn || null
  if(date && (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date+'T00:00:00Z')) || new Date(date+'T00:00:00Z').toISOString().slice(0,10)!==date || date>new Date(Date.now()+86400000).toISOString().slice(0,10))) reject('Choose a valid visit date.')
  await transaction(async client=>{
    await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',['visits:'+user])
    const {rows:[count]}=await client.query('SELECT count(*)::int AS count FROM personal_visits WHERE traveller=$1',[user])
    if(count.count>=500 && !(await client.query('SELECT 1 FROM personal_visits WHERE id=$1 AND traveller=$2',[id,user])).rowCount) reject('Your private map has reached its visit limit.',409)
    const result=await client.query(`INSERT INTO personal_visits(id,traveller,city,region,country,latitude,longitude,visited_on) VALUES($1,$2,$3,$4,$5,$6,$7,$8)
      ON CONFLICT(id) DO UPDATE SET city=excluded.city,region=excluded.region,country=excluded.country,latitude=excluded.latitude,longitude=excluded.longitude,visited_on=excluded.visited_on
      WHERE personal_visits.traveller=$2`,[id,user,city,region,country,body.lat ?? null,body.lng ?? null,date])
    if(!result.rowCount) reject('Visit unavailable.',404)
  })
}
