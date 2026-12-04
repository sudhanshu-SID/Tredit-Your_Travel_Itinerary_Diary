import { db } from './index.js'

export const visible =
  '(t.owner=$1 OR t.published OR EXISTS (SELECT FROM shares s WHERE s.trip=t.id AND s.recipient=$1))'

export async function snapshot(userId) {
  const { rows: trips } = await db.query(
    `
    SELECT t.id, t.owner AS "createdByUserId", u.name AS author, t.title,t.destination,t.status,t.source,
      CASE WHEN t.published THEN 'published' ELSE 'private' END AS visibility,
      t.day AS "currentDay", t.started AS "startDate", t.finished AS "endDate",
      EXISTS(SELECT FROM bookmarks b WHERE b.traveller=$1 AND b.trip=t.id) AS saved,
      EXISTS(SELECT FROM follows f WHERE f.traveller=$1 AND f.contributor=t.owner) AS following,
      COALESCE((SELECT json_agg(
        (CASE WHEN t.owner=$1 THEN p.entry ELSE p.entry - 'lat' - 'lng' END) - 'photoId' ||
        jsonb_build_object('id',p.id,'day',p.day,'hasPhoto',p.entry ? 'photoId','timestamp',p.added,
          'votes',(SELECT count(*) FROM helpful h WHERE h.pin=p.id),
          'voted',EXISTS(SELECT FROM helpful h WHERE h.pin=p.id AND h.traveller=$1))
        ORDER BY p.added) FROM pins p WHERE p.trip=t.id),'[]') AS pins,
      COALESCE((SELECT json_agg(json_build_array(r.latitude,r.longitude) ORDER BY r.id)
        FROM route_points r WHERE r.trip=t.id AND t.owner=$1 AND t.status='active'),'[]') AS route
    FROM trips t JOIN travellers u ON u.id=t.owner WHERE ${visible} ORDER BY t.started DESC`,
    [userId],
  )
  for (const trip of trips) {
    trip.days = []
    trip.treditScore =
      trip.visibility === 'published' ? trip.pins.reduce((n, p) => n + p.votes, 0) : 0
  }
  return { trips }
}
