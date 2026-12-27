import { db, transaction } from './index.js'
import { reject } from '../diary-fields.js'
import { spotSourceVisible } from './spot-visibility.js'
import { ensureInteraction } from './interactions.js'

// These thresholds are review signals and a conservative write budget, not proof of misconduct.
const actionLimit = 30
const activityWindow = "now() - interval '10 minutes'"
export const originalAdvice = "btrim(coalesce(p.entry->>'ethicalNote','')) <> '' AND NOT (p.entry ? 'sourceAuthor')"
const publicAdvice = `t.published AND p.moderation_state<>'hidden' AND ${originalAdvice} AND ${spotSourceVisible}`

async function signal(client, kind, subject, details) {
  await client.query(`INSERT INTO recognition_signals(kind,subject,details) VALUES($1,$2,$3)
    ON CONFLICT(kind,subject) DO UPDATE SET details=excluded.details,last_seen=now(),reviewed_at=NULL,reviewed_by=NULL,review_note=NULL`, [kind, subject, details])
}

export async function detectDuplicateTips(client, author) {
  // Compare exact normalized advice at the same destination and place from the same author.
  // A match is reviewable even when the repeated advice was shared in good faith.
  await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [`recognition-author:${author}`])
  await client.query(`WITH matches AS (
    SELECT p.id, count(*) OVER (PARTITION BY lower(btrim(t.destination)), lower(btrim(coalesce(p.entry->>'locationName',''))),
      lower(regexp_replace(btrim(p.entry->>'ethicalNote'),'[[:space:]]+',' ','g'))) AS duplicates
    FROM pins p JOIN trips t ON t.id=p.trip WHERE t.owner=$1 AND ${publicAdvice}
  ) INSERT INTO recognition_signals(kind,subject,details)
    SELECT 'duplicate-tip',id::text,jsonb_build_object('author',$1,'matches',duplicates) FROM matches WHERE duplicates>1
    ON CONFLICT(kind,subject) DO UPDATE SET details=excluded.details,last_seen=now(),
      reviewed_at=CASE WHEN recognition_signals.details IS DISTINCT FROM excluded.details THEN NULL ELSE recognition_signals.reviewed_at END,
      reviewed_by=CASE WHEN recognition_signals.details IS DISTINCT FROM excluded.details THEN NULL ELSE recognition_signals.reviewed_by END,
      review_note=CASE WHEN recognition_signals.details IS DISTINCT FROM excluded.details THEN NULL ELSE recognition_signals.review_note END`, [author])
}

export async function resetTipRecognition(client, pinId) {
  await client.query('DELETE FROM helpful WHERE pin=$1', [pinId])
  await client.query('DELETE FROM tip_confirmations WHERE pin=$1', [pinId])
  await client.query('DELETE FROM helpful_notifications WHERE pin=$1', [pinId])
}

export async function setRecognition(actor, pinId, kind, enabled) {
  if (typeof enabled !== 'boolean') reject('Choose whether to add or remove your response.')
  const table = kind === 'helpful' ? 'helpful' : 'tip_confirmations'
  const result = await transaction(async client => {
    // Serialize changes for the same traveller across tabs and processes.
    await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [`recognition-actor:${actor}`])
    const { rows: [trip] } = await client.query(`SELECT t.id,t.owner,t.published,can_interact($2,t.owner) AS allowed FROM trips t JOIN pins p ON p.trip=t.id
      WHERE p.id=$1 FOR SHARE OF t`, [pinId,actor])
    if (!trip) {
      if (enabled) reject('This tip is unavailable.', 404)
      return
    }
    const { rows: [pin] } = await client.query(`SELECT ((${originalAdvice} OR ($2='confirmation' AND t.is_spot AND btrim(coalesce(p.entry->>'ethicalNote',''))<>'')) AND p.moderation_state<>'hidden' AND ${spotSourceVisible}) AS eligible
      FROM pins p JOIN trips t ON t.id=p.trip WHERE p.id=$1 FOR UPDATE OF p`, [pinId, kind])
    if (!pin) {
      if (enabled) reject('This tip is unavailable.', 404)
      return
    }
    if (enabled) await ensureInteraction(client,actor,trip.owner)
    if (enabled && (!trip.published || !trip.allowed || trip.owner === actor || !pin.eligible)) reject('This tip is unavailable.', 404)
    const exists = (await client.query(`SELECT 1 FROM ${table} WHERE traveller=$1 AND pin=$2`, [actor, pinId])).rowCount > 0
    if (exists === enabled) return

    if (enabled) {
      const { rows: [recent] } = await client.query(`SELECT count(*)::int AS count FROM recognition_activity
        WHERE actor=$1 AND enabled AND occurred_at>=${activityWindow}`, [actor])
      if (recent.count >= actionLimit) {
        await signal(client, 'action-rate', actor, { additions: recent.count, windowMinutes: 10 })
        return { limited: true }
      }
      await client.query(`INSERT INTO ${table}(traveller,pin) VALUES($1,$2)`, [actor, pinId])
      if (kind === 'helpful') {
        await client.query(`INSERT INTO helpful_notifications(traveller,pin,recipient) VALUES($1,$2,$3)
          ON CONFLICT(traveller,pin) DO NOTHING`, [actor, pinId, trip.owner])
      }
    } else {
      await client.query(`DELETE FROM ${table} WHERE traveller=$1 AND pin=$2`, [actor, pinId])
    }
    await client.query('INSERT INTO recognition_activity(actor,author,pin,kind,enabled) VALUES($1,$2,$3,$4,$5)', [actor, trip.owner, pinId, kind, enabled])
    const { rows: [repeated] } = await client.query(`SELECT count(*)::int AS count FROM recognition_activity
      WHERE actor=$1 AND pin=$2 AND kind=$3 AND occurred_at>=${activityWindow}`, [actor, pinId, kind])
    if (repeated.count >= 5) await signal(client, 'repeated-action', actor, { pinId, kind, changes: repeated.count, windowMinutes: 10 })
    if (enabled && kind === 'helpful') {
      await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [`recognition-author:${trip.owner}`])
      const { rows: [burst] } = await client.query(`SELECT count(*)::int AS votes,count(DISTINCT actor)::int AS readers
        FROM recognition_activity WHERE author=$1 AND enabled AND kind='helpful' AND occurred_at>=${activityWindow}`, [trip.owner])
      if (burst.votes >= 10 && burst.readers >= 5) await signal(client, 'vote-burst', trip.owner, { ...burst, windowMinutes: 10 })
    }
  })
  if (result?.limited) reject('You have added many community responses. Try again in a few minutes.', 429)
}

const notificationJoins = `FROM helpful_notifications n JOIN helpful h ON h.traveller=n.traveller AND h.pin=n.pin
  JOIN pins p ON p.id=n.pin JOIN trips t ON t.id=p.trip`
const notificationVisible = `n.recipient=$1 AND t.owner=$1 AND ${publicAdvice}`

export async function unreadHelpful(userId) {
  const { rows: [result] } = await db.query(`SELECT count(*)::int AS unread ${notificationJoins}
    WHERE ${notificationVisible} AND n.read_at IS NULL`, [userId])
  return result.unread
}

export async function recognition(userId) {
  const { rows: contributions } = await db.query(`SELECT p.id AS "pinId",t.id AS "tripId",p.entry->>'title' AS title,t.title AS "tripTitle",
    t.destination,p.entry->>'tipCategory' AS category,p.added AS timestamp,t.is_spot AS "isSpot",
    (SELECT count(*)::int FROM helpful h WHERE h.pin=p.id AND h.traveller<>$1) AS votes,
    (SELECT count(*)::int FROM tip_confirmations c WHERE c.pin=p.id AND c.traveller<>$1) AS confirmations
    FROM pins p JOIN trips t ON t.id=p.trip WHERE t.owner=$1 AND ${publicAdvice} ORDER BY p.added DESC,p.id`, [userId])
  const { rows: [inbox] } = await db.query(`WITH visible AS (
    SELECT p.id AS "pinId",t.id AS "tripId",p.entry->>'title' AS title,t.title AS "tripTitle",t.is_spot AS "isSpot",n.created_at,n.read_at
    ${notificationJoins} WHERE ${notificationVisible}
  ), recent AS (
    SELECT "pinId","tripId",title,"tripTitle","isSpot",count(*)::int AS votes,count(*) FILTER (WHERE read_at IS NULL)::int AS unread,max(created_at) AS latest
    FROM visible GROUP BY "pinId","tripId",title,"tripTitle","isSpot" ORDER BY latest DESC,"pinId" LIMIT 30
  ) SELECT (SELECT count(*)::int FROM visible WHERE read_at IS NULL) AS unread,
    coalesce((SELECT json_agg(recent ORDER BY latest DESC,"pinId") FROM recent),'[]') AS notifications`, [userId])
  return { viewerId: userId, contributions, ...inbox, score: contributions.reduce((sum, tip) => sum + tip.votes, 0) }
}

export async function markHelpfulRead(userId) {
  await db.query(`UPDATE helpful_notifications n SET read_at=now() FROM helpful h,pins p,trips t
    WHERE h.traveller=n.traveller AND h.pin=n.pin AND p.id=n.pin AND t.id=p.trip AND ${notificationVisible} AND n.read_at IS NULL`, [userId])
}

export async function pruneRecognitionActivity() {
  // The rolling detector needs only recent action counts. Keep review signals for a limited period.
  try {
    await db.query("DELETE FROM recognition_activity WHERE occurred_at<now()-interval '1 day'")
    await db.query("DELETE FROM recognition_signals WHERE last_seen<now()-interval '30 days'")
  } catch (error) {
    console.error('Recognition activity cleanup temporarily unavailable:', error.name)
  }
}
