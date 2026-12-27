import { db } from './index.js'
import { originalAdvice, unreadHelpful } from './recognition.js'
import { spotSourceVisible } from './spot-visibility.js'

export const visible =
  `(NOT t.is_spot AND can_interact($1,t.owner) AND (t.owner=$1 OR t.published
    OR EXISTS (SELECT FROM shares s WHERE s.trip=t.id AND s.recipient=$1 AND t.status<>'draft')
    OR EXISTS (SELECT FROM diary_links l WHERE l.trip=t.id AND l.recipient=$1 AND l.redeemed_at IS NOT NULL AND l.expires_at>now() AND NOT t.published)
    OR EXISTS (SELECT FROM plan_collaborators c WHERE c.trip=t.id AND c.traveller=$1 AND t.status='draft')))`

export async function tripDetails(userId, id=null, includeRoute=false) {
  const { rows: trips } = await db.query(
    `
    SELECT t.id, t.owner AS "createdByUserId", u.name AS author,u.handle AS "authorHandle", EXISTS(SELECT FROM traveller_profiles p WHERE p.traveller=t.owner AND p.is_public) AS "authorPublic", t.title,t.destination,t.status,t.source,t.revision::text,
      CASE WHEN t.published THEN 'published' ELSE 'private' END AS visibility,
      t.day AS "currentDay", t.started AS "startDate", t.finished AS "endDate",
      CASE WHEN t.owner=$1 OR (t.status='draft' AND EXISTS(SELECT FROM plan_collaborators c WHERE c.trip=t.id AND c.traveller=$1)) THEN t.planned_start::text END AS "planStart",
      CASE WHEN t.owner=$1 OR (t.status='draft' AND EXISTS(SELECT FROM plan_collaborators c WHERE c.trip=t.id AND c.traveller=$1)) THEN t.planned_days END AS "planDays",
      CASE WHEN t.owner=$1 OR (t.status='draft' AND EXISTS(SELECT FROM plan_collaborators c WHERE c.trip=t.id AND c.traveller=$1)) THEN (t.planned_start + (t.planned_days-1))::text END AS "planEnd", (SELECT c.role FROM plan_collaborators c WHERE c.trip=t.id AND c.traveller=$1 AND t.status='draft') AS "collaborationRole",
      EXISTS(SELECT FROM bookmarks b WHERE b.traveller=$1 AND b.trip=t.id) AS saved,
      EXISTS(SELECT FROM follows f WHERE f.traveller=$1 AND f.contributor=t.owner) AS following,
      COALESCE((SELECT json_agg(
        (CASE WHEN t.owner=$1 THEN p.entry ELSE
          (p.entry - 'sourceUserId' - 'sourcePinId' - 'lat' - 'lng' - 'planStopId' - 'routeSampleId' - 'locationSource' - 'locationAccuracy' - 'shareDirections') ||
          CASE WHEN p.entry->>'shareDirections'='true' AND p.entry ? 'lat' AND p.entry ? 'lng'
            THEN jsonb_build_object('directionLat',p.entry->'lat','directionLng',p.entry->'lng')
            ELSE '{}'::jsonb END
          END) - 'photoId' ||
        jsonb_build_object('id',p.id,'day',p.day,'hasPhoto',p.entry ? 'photoId',
          'moderationState',p.moderation_state,'moderationCase',CASE WHEN t.owner=$1 THEN p.moderation_case END,
          'photoVersion',md5(p.entry->>'photoId'),'timestamp',p.added,
          'votes',CASE WHEN ${originalAdvice} THEN hv.total ELSE 0 END,
          'voted',hv.mine,
          'confirmations',CASE WHEN ${originalAdvice} THEN cv.total ELSE 0 END,
          'confirmed',cv.mine,
          'lastConfirmedAt',cv.last)
        ORDER BY p.day,p.position NULLS LAST,p.added,p.id) FROM pins p
        LEFT JOIN LATERAL (SELECT count(*) FILTER(WHERE traveller<>t.owner) total,coalesce(bool_or(traveller=$1),false) mine FROM helpful WHERE pin=p.id) hv ON true
        LEFT JOIN LATERAL (SELECT count(*) FILTER(WHERE traveller<>t.owner) total,coalesce(bool_or(traveller=$1),false) mine,max(confirmed_at) FILTER(WHERE traveller<>t.owner) last FROM tip_confirmations WHERE pin=p.id) cv ON true
        WHERE p.trip=t.id AND (t.owner=$1 OR p.moderation_state<>'hidden')),'[]') AS pins,
      COALESCE((SELECT json_agg((CASE WHEN t.owner=$1 THEN s.entry ELSE s.entry - 'lat' - 'lng' - 'routeSampleId' - 'locationSource' - 'locationAccuracy' - 'shareDirections' - 'sourcePinId' - 'sourceUserId' END) - 'photoId' ||
        jsonb_build_object('id',s.id,'day',s.day,'position',s.position,'visitStatus',s.visit_status,
          'hasPhoto',s.entry ? 'photoId','photoVersion',md5(s.entry->>'photoId'))
        ORDER BY s.day,s.position,s.id) FROM planned_stops s WHERE s.trip=t.id AND (t.owner=$1 OR (t.status='draft' AND EXISTS(SELECT FROM plan_collaborators c WHERE c.trip=t.id AND c.traveller=$1)))),'[]') AS "plannedStops",
      COALESCE((SELECT json_agg(json_build_array(r.latitude,r.longitude) ORDER BY r.id)
        FROM route_points r WHERE r.trip=t.id AND t.owner=$1 AND t.status='active' AND $3::boolean),'[]') AS route,
      COALESCE((SELECT json_agg(jsonb_build_object(
        'id',coalesce(r.sample_id::text,'legacy-'||r.id::text),'lat',r.latitude,'lng',r.longitude,
        'day',r.day,'segmentId',r.segment,'timestamp',r.captured_at,'accuracy',r.accuracy_m) ORDER BY r.id)
        FROM route_points r WHERE r.trip=t.id AND t.owner=$1 AND t.status='active' AND $3::boolean),'[]') AS "routeSamples"
    FROM trips t JOIN travellers u ON u.id=t.owner WHERE ${visible} AND ($2::uuid IS NULL OR t.id=$2) ORDER BY t.started DESC`,
    [userId,id,includeRoute],
  )
  for (const trip of trips) {
    trip.days = []
    if(!includeRoute&&trip.createdByUserId===userId)trip.routeComplete=false
    trip.treditScore =
      trip.visibility === 'published' ? trip.pins.reduce((n, p) => n + (p.moderationState === 'hidden' ? 0 : p.votes), 0) : 0
  }
  return trips
}

// Retained for older API clients. The current app uses session and bounded collection reads.
export async function snapshot(userId) {
  const trips=await tripDetails(userId,null,true)
  const { rows: [account] } = await db.query('SELECT EXISTS(SELECT FROM moderators WHERE traveller=$1) AS "isModerator", EXISTS(SELECT FROM travellers WHERE id=$1 AND onboarding_completed_at IS NOT NULL) AS "onboardingComplete"',[userId])
  const { rows: [spotScore] } = await db.query(`SELECT count(*)::int AS score FROM helpful h JOIN pins p ON p.id=h.pin JOIN trips t ON t.id=p.trip
    WHERE t.owner=$1 AND t.is_spot AND t.published AND p.moderation_state<>'hidden' AND ${originalAdvice} AND ${spotSourceVisible} AND h.traveller<>$1`, [userId])
  return { viewerId: userId, trips, spotScore: spotScore.score, unreadHelpful: await unreadHelpful(userId), ...account }
}
