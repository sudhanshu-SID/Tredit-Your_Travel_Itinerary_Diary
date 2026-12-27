import { discoveryOrder } from './discovery-order.js'
﻿import { db } from './index.js'
import { visible, tripDetails } from './diaries.js'
import { originalAdvice, unreadHelpful } from './recognition.js'
import { spotSourceVisible } from './spot-visibility.js'
import { field, reject } from '../diary-fields.js'

const seasons = {winter:[12,1,2],spring:[3,4,5],summer:[6,7,8],autumn:[9,10,11]}
const styles = {food:['food','local-economy'],nature:['','wildlife'],culture:['','culture'],transport:['transport','transport'],stay:['stay','stays']}
const categories = ['water','waste','transport','local-economy','wildlife','culture','stays','accessibility']
const categorySearch = {
  water:'Water conservation drinking water refill bottle', waste:'Waste management garbage rubbish trash recycling litter disposal',
  transport:'Public transport bus train metro transit', 'local-economy':'Local economy local businesses food restaurant cafe shopping',
  wildlife:'Wildlife protection animals nature habitat', culture:'Cultural respect customs etiquette heritage photography',
  stays:'Sustainable stays accommodation guesthouse hotel homestay', accessibility:'Accessibility wheelchair step-free ramp accessible',
}
const scopes = {
  published:'t.published',
  own:'t.owner=$1',
  past:"t.owner=$1 AND t.status='archived'",
  future:"t.owner=$1 AND t.status='draft'",
  'my-published':'t.owner=$1 AND t.published',
  copies:'t.owner=$1 AND t.source IS NOT NULL',
  saved:'EXISTS(SELECT FROM bookmarks b WHERE b.traveller=$1 AND b.trip=t.id)',
  following:'t.published AND EXISTS(SELECT FROM follows f WHERE f.traveller=$1 AND f.contributor=t.owner)',
  shared:'t.owner<>$1 AND NOT t.published',
}
export function pageOptions(query={}) {
  const limit=Number(query.limit??24), offset=Number(query.offset??0)
  if(!Number.isInteger(limit)||limit<1||limit>50||!Number.isInteger(offset)||offset<0||offset>100000) reject('Invalid result page.')
  return {limit,offset}
}

export async function listDiaries(user, query={}) {
  const {limit,offset}=pageOptions(query)
  const scope=field(query.scope,20)||'published'
  if(!Object.hasOwn(scopes,scope)) reject('Invalid diary collection.')
  const q=field(query.q,100).toLowerCase()
  const category=field(query.category,20).toLowerCase()
  const duration=field(query.duration,12), season=field(query.season,12), style=field(query.style,20)
  const destination=field(query.destination,160).toLowerCase()
  if(category && !['all','note','food','spot','stay','transport'].includes(category) ||
     duration && !['short','week','long'].includes(duration) ||
     season && !Object.hasOwn(seasons,season) || style && !Object.hasOwn(styles,style)) reject('Invalid diary filter.')
  const [styleType,styleTip]=styles[style]||['','']
  const {rows}=await db.query(`WITH page AS MATERIALIZED (
    SELECT t.*,u.handle,u.name AS author FROM trips t JOIN travellers u ON u.id=t.owner
    WHERE ${visible} AND ${scopes[scope]}
      AND ($2='' OR strpos(lower(t.title),$2)>0 OR strpos(lower(t.destination),$2)>0 OR strpos(lower(u.name),$2)>0 OR strpos('@'||u.handle,$2)>0)
      AND ($12='' OR (t.owner=$12 AND t.published AND EXISTS(SELECT FROM traveller_profiles WHERE traveller=t.owner AND is_public)))
      AND ($3='' OR $3='all' OR EXISTS(SELECT FROM pins p WHERE p.trip=t.id AND p.moderation_state<>'hidden' AND p.entry->>'type'=$3))
      AND ($4='' OR $4='short' AND t.day<=3 OR $4='week' AND t.day BETWEEN 4 AND 7 OR $4='long' AND t.day>=8)
      AND (cardinality($5::int[])=0 OR extract(month FROM t.started AT TIME ZONE 'UTC')=ANY($5))
      AND ($6='' OR EXISTS(SELECT FROM pins p WHERE p.trip=t.id AND p.moderation_state<>'hidden' AND (($7<>'' AND p.entry->>'type'=$7) OR p.entry->>'tipCategory'=$8)))
      AND ($9='' OR strpos(lower(t.destination),$9)>0 OR EXISTS(SELECT FROM pins p WHERE p.trip=t.id AND p.moderation_state<>'hidden' AND (strpos(lower(p.entry->>'title'),$9)>0 OR strpos(lower(p.entry->>'locationName'),$9)>0)))
    ORDER BY t.started DESC,t.id DESC LIMIT $10 OFFSET $11
  )
  SELECT t.id,t.owner AS "createdByUserId",t.author,t.handle AS "authorHandle",t.title,t.destination,t.status,t.source,t.revision::text,
    CASE WHEN t.published THEN 'published' ELSE 'private' END AS visibility,
    t.day AS "currentDay",t.started AS "startDate",t.finished AS "endDate",
    CASE WHEN t.owner=$1 OR t.status='draft' THEN t.planned_start::text END AS "planStart",
    CASE WHEN t.owner=$1 OR t.status='draft' THEN t.planned_days END AS "planDays",
    CASE WHEN t.owner=$1 OR t.status='draft' THEN (t.planned_start+t.planned_days-1)::text END AS "planEnd",
    (SELECT role FROM plan_collaborators WHERE trip=t.id AND traveller=$1 AND t.status='draft') AS "collaborationRole",
    EXISTS(SELECT FROM traveller_profiles WHERE traveller=t.owner AND is_public) AS "authorPublic",
    EXISTS(SELECT FROM bookmarks WHERE traveller=$1 AND trip=t.id) AS saved,
    EXISTS(SELECT FROM follows WHERE traveller=$1 AND contributor=t.owner) AS following,
    (SELECT count(*)::int FROM pins p WHERE p.trip=t.id AND (t.owner=$1 OR p.moderation_state<>'hidden')) AS "pinCount",
    CASE WHEN t.owner=$1 OR t.status='draft' THEN (SELECT count(*)::int FROM planned_stops s WHERE s.trip=t.id) ELSE 0 END AS "stopCount",
    ARRAY(SELECT p.entry->>'type' FROM pins p WHERE p.trip=t.id AND p.moderation_state<>'hidden' ORDER BY p.day,p.position NULLS LAST,p.added,p.id LIMIT 3) AS "pinTypes",
    (SELECT json_build_object('id',p.id,'photoVersion',md5(p.entry->>'photoId')) FROM pins p WHERE p.trip=t.id AND p.moderation_state<>'hidden' AND p.entry ? 'photoId' ORDER BY p.day,p.position NULLS LAST,p.added,p.id LIMIT 1) AS "coverPin",
    CASE WHEN t.owner=$1 OR t.status='draft' THEN (SELECT json_build_object('id',s.id,'photoVersion',md5(s.entry->>'photoId')) FROM planned_stops s WHERE s.trip=t.id AND s.entry ? 'photoId' ORDER BY s.day,s.position,s.id LIMIT 1) END AS "coverStop",
    CASE WHEN t.published THEN (SELECT count(*)::int FROM pins p JOIN helpful h ON h.pin=p.id AND h.traveller<>t.owner WHERE p.trip=t.id AND p.moderation_state<>'hidden' AND ${originalAdvice}) ELSE 0 END AS "treditScore",
    true AS summary,'[]'::json AS pins,'[]'::json AS "plannedStops",'[]'::json AS route,'[]'::json AS "routeSamples",'[]'::json AS days
  FROM page t ORDER BY t.started DESC,t.id DESC`,[user,q,category,duration,seasons[season]||[],style,styleType,styleTip,destination,limit+1,offset,field(query.contributor,128)])
  return {trips:rows.slice(0,limit),more:rows.length>limit,nextOffset:offset+limit}
}

export async function session(user) {
  const {rows:[active]}=await db.query("SELECT id FROM trips WHERE owner=$1 AND status='active' AND NOT is_spot",[user])
  const [own,preview,activeTrips,account]=await Promise.all([
    listDiaries(user,{scope:'own',limit:24}),listDiaries(user,{scope:'published',limit:6}),
    active?tripDetails(user,active.id,false):Promise.resolve([]),
    db.query(`SELECT EXISTS(SELECT FROM moderators WHERE traveller=$1) AS "isModerator",
      EXISTS(SELECT FROM travellers WHERE id=$1 AND onboarding_completed_at IS NOT NULL) AS "onboardingComplete",
      (SELECT count(*)::int FROM helpful h JOIN pins p ON p.id=h.pin JOIN trips t ON t.id=p.trip WHERE t.owner=$1 AND t.published AND p.moderation_state<>'hidden' AND ${originalAdvice} AND ${spotSourceVisible} AND h.traveller<>$1) AS score,
      (SELECT count(*)::int FROM helpful h JOIN pins p ON p.id=h.pin JOIN trips t ON t.id=p.trip WHERE t.owner=$1 AND t.is_spot AND t.published AND p.moderation_state<>'hidden' AND ${originalAdvice} AND ${spotSourceVisible} AND h.traveller<>$1) AS "spotScore"`,[user]),
  ])
  const records=new Map([...own.trips,...preview.trips,...activeTrips].map(trip=>[trip.id,trip]))
  return {viewerId:user,activeId:active?.id||null,trips:[...records.values()],ownMore:own.more,previewMore:preview.more,...account.rows[0],unreadHelpful:await unreadHelpful(user),paging:true}
}

export async function searchTips(user, query={}) {
  const {limit,offset}=pageOptions(query)
  const words=field(query.q,100).toLowerCase().split(/\s+/).filter(Boolean)
  const category=field(query.category,30)
  if(category && category!=='general' && !categories.includes(category))reject('Invalid tip category.')
  const destination=field(query.destination,160).toLowerCase()
  const {rows}=await db.query(`WITH page AS MATERIALIZED (
    SELECT p.id FROM pins p JOIN trips t ON t.id=p.trip JOIN travellers u ON t.owner=u.id
    WHERE t.published AND NOT t.is_spot AND can_interact($1,t.owner) AND p.moderation_state<>'hidden' AND btrim(coalesce(p.entry->>'ethicalNote',''))<>''
    AND ($2='' OR $2='general' AND NOT coalesce(p.entry->>'tipCategory','')=ANY($3::text[]) OR p.entry->>'tipCategory'=$2)
    AND ($4='' OR strpos(lower(t.destination),$4)>0 OR strpos(lower(p.entry->>'title'),$4)>0 OR strpos(lower(p.entry->>'locationName'),$4)>0)
    AND NOT EXISTS(SELECT FROM unnest($5::text[]) word WHERE strpos(lower(concat_ws(' ',p.entry->>'title',p.entry->>'type',p.entry->>'locationName',p.entry->>'ethicalNote',coalesce($6::jsonb->>(p.entry->>'tipCategory'),'General advice'),t.destination,t.title,u.name,p.entry->>'sourceAuthor')),word)=0)
    ORDER BY ${discoveryOrder(query.sort)} LIMIT $7 OFFSET $8
  )
  SELECT json_build_object('id',t.id,'title',t.title,'destination',t.destination,'author',u.name,'createdByUserId',t.owner,'visibility','published') AS trip,
    (p.entry-'photoId'-'lat'-'lng'-'sourcePinId'-'sourceUserId'-'routeSampleId'-'locationSource'-'locationAccuracy'-'planStopId'-'shareDirections') ||
    CASE WHEN p.entry @> '{"shareDirections":true}' THEN jsonb_build_object('directionLat',p.entry->'lat','directionLng',p.entry->'lng') ELSE '{}'::jsonb END ||
    jsonb_build_object('id',p.id,'timestamp',p.added,'moderationState',p.moderation_state,
      'votes',CASE WHEN ${originalAdvice} THEN hv.total ELSE 0 END,'voted',hv.mine,
      'confirmations',CASE WHEN ${originalAdvice} THEN cv.total ELSE 0 END,'confirmed',cv.mine,'lastConfirmedAt',cv.last) AS pin
  FROM page JOIN pins p ON p.id=page.id JOIN trips t ON t.id=p.trip JOIN travellers u ON t.owner=u.id
  LEFT JOIN LATERAL (SELECT count(*) FILTER(WHERE traveller<>t.owner)::int total,coalesce(bool_or(traveller=$1),false) mine FROM helpful WHERE pin=p.id) hv ON true
  LEFT JOIN LATERAL (SELECT count(*) FILTER(WHERE traveller<>t.owner)::int total,coalesce(bool_or(traveller=$1),false) mine,max(confirmed_at) FILTER(WHERE traveller<>t.owner) last FROM tip_confirmations WHERE pin=p.id) cv ON true
  ORDER BY ${discoveryOrder(query.sort)}`,[user,category,categories,destination,words,JSON.stringify(categorySearch),limit+1,offset])
  return {tips:rows.slice(0,limit),more:rows.length>limit,nextOffset:offset+limit}
}

export async function accountScore(user){
  const {rows:[row]}=await db.query(`SELECT count(*)::int score FROM helpful h JOIN pins p ON p.id=h.pin JOIN trips t ON t.id=p.trip
    WHERE t.owner=$1 AND t.published AND p.moderation_state<>'hidden' AND ${originalAdvice} AND ${spotSourceVisible} AND h.traveller<>$1`,[user])
  return {viewerId:user,score:row.score,unread:await unreadHelpful(user)}
}
