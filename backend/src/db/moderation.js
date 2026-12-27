import { db, transaction } from './index.js'
import { field, reject } from '../diary-fields.js'
import { spotSourceVisible } from './spot-visibility.js'
import { ensureInteraction } from './interactions.js'

const reportKinds = new Set(['outdated', 'correction', 'misleading', 'harmful', 'sensitive'])
const reportDecisions = new Set(['dismissed', 'correction_requested', 'hidden'])
const pinVersion = "md5(p.entry::text || ':' || p.moderation_state || ':' || coalesce(p.moderation_case::text,''))"

async function requireModerator(client, userId) {
  const { rowCount } = await client.query('SELECT 1 FROM moderators WHERE traveller=$1 FOR SHARE', [userId])
  if (!rowCount) reject('Moderation access is required.', 403)
}

async function lockTarget(client, pinId) {
  if (!pinId) return null
  const { rows: [trip] } = await client.query(`SELECT t.id AS trip,t.owner,t.published FROM trips t JOIN pins p ON p.trip=t.id
    WHERE p.id=$1 FOR UPDATE OF t`, [pinId])
  if (!trip) return null
  const { rows: [pin] } = await client.query(`SELECT p.id,p.moderation_state AS state,p.moderation_case AS "caseId",${pinVersion} AS version,${spotSourceVisible} AS "sourceAvailable"
    FROM pins p JOIN trips t ON t.id=p.trip WHERE p.id=$1 FOR UPDATE OF p`, [pinId])
  return pin ? { ...trip, ...pin } : null
}

async function lockReport(client, id) {
  const { rows: [initial] } = await client.query('SELECT pin FROM tip_reports WHERE id=$1', [id])
  if (!initial) reject('This report is unavailable.', 404)
  // All content changes take the diary lock before the pin and review records.
  const target = await lockTarget(client, initial.pin)
  const { rows: [report] } = await client.query('SELECT * FROM tip_reports WHERE id=$1 FOR UPDATE', [id])
  if (!report) reject('This report is unavailable.', 404)
  return { report, target }
}

async function submissionLimit(client, actor, table, column, max) {
  const { rows: [recent] } = await client.query(`SELECT count(*)::int AS count FROM ${table}
    WHERE ${column}=$1 AND created_at>=now()-interval '24 hours'`, [actor])
  if (recent.count >= max) reject('You have submitted several requests today. Please try again tomorrow.', 429)
}

export async function submitReport(reporter, pinId, body) {
  if (!reportKinds.has(body.kind)) reject('Choose a reason for your report.')
  const details = field(body.details, 1500, true)
  return transaction(async client => {
    await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [`reporter:${reporter}`])
    const target = await lockTarget(client, pinId)
    if (!target || !target.published || !target.sourceAvailable || target.state === 'hidden' || target.owner === reporter) reject('This entry is unavailable for reporting.', 404)
    await ensureInteraction(client,reporter,target.owner)
    const { rows: [existing] } = await client.query("SELECT id,kind,details FROM tip_reports WHERE reporter=$1 AND pin=$2 AND status='pending'", [reporter, pinId])
    if (existing) {
      if (existing.kind === body.kind && existing.details === details) return { id: existing.id }
      reject('You already have a report awaiting review for this entry.', 409)
    }
    await submissionLimit(client, reporter, 'tip_reports', 'reporter', 10)
    const { rows: [created] } = await client.query(`INSERT INTO tip_reports(reporter,author,trip,pin,kind,details,reported_version)
      VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING id`, [reporter, target.owner, target.trip, pinId, body.kind, details, target.version])
    return created
  })
}

export async function trustActivity(userId) {
  const { rows: sent } = await db.query(`SELECT r.id,r.kind,r.details,r.status,r.decision,r.decision_note AS "decisionNote",r.created_at AS "createdAt",r.reviewed_at AS "reviewedAt",
    CASE WHEN t.published AND p.moderation_state<>'hidden' AND ${spotSourceVisible} AND can_interact($1,t.owner) THEN p.entry->>'title' END AS title,
    CASE WHEN t.published AND p.moderation_state<>'hidden' AND ${spotSourceVisible} AND can_interact($1,t.owner) THEN p.id END AS "pinId",
    CASE WHEN t.published AND p.moderation_state<>'hidden' AND ${spotSourceVisible} AND can_interact($1,t.owner) THEN t.id END AS "tripId",t.is_spot AS "isSpot"
    FROM tip_reports r LEFT JOIN pins p ON p.id=r.pin LEFT JOIN trips t ON t.id=p.trip WHERE r.reporter=$1
    ORDER BY r.created_at DESC LIMIT 50`, [userId])
  const { rows: received } = await db.query(`SELECT r.id,r.kind,CASE WHEN r.kind IN ('correction','outdated') THEN r.details END AS details,
    r.status,r.decision,r.decision_note AS "decisionNote",r.created_at AS "createdAt",r.reviewed_at AS "reviewedAt",p.entry->>'title' AS title,
    p.id AS "pinId",p.trip AS "tripId",p.moderation_state AS "moderationState",t.is_spot AS "isSpot",
    coalesce(p.moderation_case=r.id AND p.moderation_state<>'visible' AND NOT EXISTS(SELECT FROM tip_appeals a WHERE a.report=r.id AND a.status='pending'),false) AS "canAppeal"
    FROM tip_reports r LEFT JOIN pins p ON p.id=r.pin LEFT JOIN trips t ON t.id=p.trip WHERE r.author=$1
      AND (r.kind IN ('correction','outdated') OR r.status='resolved')
    ORDER BY (p.moderation_case=r.id) DESC NULLS LAST,r.created_at DESC LIMIT 50`, [userId])
  const { rows: appeals } = await db.query(`SELECT a.id,a.report AS "reportId",a.details,a.status,a.decision_note AS "decisionNote",a.created_at AS "createdAt",a.reviewed_at AS "reviewedAt",
    p.entry->>'title' AS title,p.id AS "pinId",p.trip AS "tripId",t.is_spot AS "isSpot"
    FROM tip_appeals a JOIN tip_reports r ON r.id=a.report LEFT JOIN pins p ON p.id=r.pin LEFT JOIN trips t ON t.id=p.trip WHERE a.appellant=$1
    ORDER BY a.created_at DESC LIMIT 50`, [userId])
  return { viewerId: userId, sent, received, appeals }
}

export async function reviewReport(reviewer, reportId, body) {
  if (!reportDecisions.has(body.decision)) reject('Choose a review decision.')
  const note = field(body.note, 1000, true)
  await transaction(async client => {
    await requireModerator(client, reviewer)
    const { report, target } = await lockReport(client, reportId)
    if (reviewer === report.author || reviewer === report.reporter) reject('Another moderator must review this report.', 403)
    if (report.status !== 'pending') reject('This report has already been reviewed.', 409)
    const currentVersion = target?.published ? target.version : null
    if (body.expectedVersion !== currentVersion) reject('The entry changed. Refresh the queue before deciding.', 409)
    if (body.decision !== 'dismissed') {
      if (!target || !target.published || target.state === 'hidden') reject('This entry is already hidden or unavailable. Close the report instead.', 409)
      if (target.caseId) await client.query(`UPDATE tip_appeals SET status='superseded',decision_note='A newer moderation decision superseded this appeal.',reviewer=$2,reviewed_at=now()
        WHERE report=$1 AND status='pending'`, [target.caseId, reviewer])
      await client.query('UPDATE pins SET moderation_state=$2,moderation_case=$3 WHERE id=$1', [target.id, body.decision, reportId])
    }
    await client.query(`UPDATE tip_reports SET status='resolved',decision=$2,decision_note=$3,reviewer=$4,reviewed_at=now() WHERE id=$1`, [reportId, body.decision, note, reviewer])
  })
}

export async function submitAppeal(appellant, reportId, body) {
  const details = field(body.details, 1500, true)
  return transaction(async client => {
    await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [`appellant:${appellant}`])
    const { report, target } = await lockReport(client, reportId)
    if (report.author !== appellant || !target || target.owner !== appellant || target.caseId !== reportId || target.state === 'visible' || report.status !== 'resolved') reject('This decision is unavailable for appeal.', 404)
    const { rows: [existing] } = await client.query("SELECT id,details FROM tip_appeals WHERE report=$1 AND status='pending'", [reportId])
    if (existing) {
      if (existing.details === details) return { id: existing.id }
      reject('Your appeal is already awaiting review.', 409)
    }
    await submissionLimit(client, appellant, 'tip_appeals', 'appellant', 5)
    const { rows: [created] } = await client.query('INSERT INTO tip_appeals(report,appellant,details) VALUES($1,$2,$3) RETURNING id', [reportId, appellant, details])
    return created
  })
}

export async function reviewAppeal(reviewer, appealId, body) {
  if (!['accepted', 'rejected'].includes(body.decision)) reject('Choose an appeal decision.')
  const note = field(body.note, 1000, true)
  await transaction(async client => {
    await requireModerator(client, reviewer)
    const { rows: [initial] } = await client.query('SELECT report FROM tip_appeals WHERE id=$1', [appealId])
    if (!initial) reject('This appeal is unavailable.', 404)
    const { report, target } = await lockReport(client, initial.report)
    const { rows: [appeal] } = await client.query('SELECT * FROM tip_appeals WHERE id=$1 FOR UPDATE', [appealId])
    if (reviewer === report.author || reviewer === report.reporter || reviewer === appeal?.appellant) reject('Another moderator must review this appeal.', 403)
    if (appeal?.status !== 'pending') reject('This appeal has already been reviewed.', 409)
    if (body.expectedVersion !== (target?.version || null)) reject('The entry changed. Refresh the queue before deciding.', 409)
    if (body.decision === 'accepted') {
      if (!target || target.caseId !== report.id || target.state === 'visible') reject('This decision is no longer the current restriction.', 409)
      await client.query("UPDATE pins SET moderation_state='visible',moderation_case=NULL WHERE id=$1", [target.id])
    }
    await client.query('UPDATE tip_appeals SET status=$2,decision_note=$3,reviewer=$4,reviewed_at=now() WHERE id=$1', [appealId, body.decision, note, reviewer])
  })
}

// A moderation view exposes only public entry fields; an appellant explicitly submits their own entry for review.
const entryFields = condition => `CASE WHEN ${condition} THEN ${pinVersion} END AS version,
  CASE WHEN ${condition} THEN p.entry->>'title' END AS title,
  CASE WHEN ${condition} THEN p.entry->>'note' END AS note,
  CASE WHEN ${condition} THEN p.entry->>'ethicalNote' END AS advice,
  CASE WHEN ${condition} THEN p.entry->>'locationName' END AS place,
  CASE WHEN ${condition} THEN p.entry->>'observedOn' END AS "observedOn",
  CASE WHEN ${condition} THEN t.destination END AS destination,
  CASE WHEN ${condition} THEN p.moderation_state END AS "moderationState",
  CASE WHEN ${condition} AND p.entry->>'shareDirections'='true' THEN p.entry->'lat' END AS "directionLat",
  CASE WHEN ${condition} AND p.entry->>'shareDirections'='true' THEN p.entry->'lng' END AS "directionLng",
  coalesce(${condition} AND p.entry ? 'photoId',false) AS "hasPhoto"`

export async function moderationQueue(userId) {
  return transaction(async client => {
    await requireModerator(client, userId)
    const { rows: reports } = await client.query(`SELECT r.id,r.kind,r.details,r.created_at AS "createdAt",r.reported_version AS "reportedVersion",
      coalesce(r.author=$1 OR r.reporter=$1,false) AS "ownCase",${entryFields('t.published')}
      FROM tip_reports r LEFT JOIN pins p ON p.id=r.pin LEFT JOIN trips t ON t.id=p.trip WHERE r.status='pending' AND r.author IS DISTINCT FROM $1 AND r.reporter IS DISTINCT FROM $1 ORDER BY r.created_at,r.id LIMIT 50`, [userId])
    const { rows: appeals } = await client.query(`SELECT a.id,r.id AS "reportId",r.decision,r.decision_note AS "originalDecision",a.details,a.created_at AS "createdAt",
      coalesce(a.appellant=$1 OR r.reporter=$1,false) AS "ownCase",${entryFields('p.moderation_case=r.id AND a.appellant=t.owner')}
      FROM tip_appeals a JOIN tip_reports r ON r.id=a.report LEFT JOIN pins p ON p.id=r.pin LEFT JOIN trips t ON t.id=p.trip
      WHERE a.status='pending' AND a.appellant IS DISTINCT FROM $1 AND r.reporter IS DISTINCT FROM $1 ORDER BY a.created_at,a.id LIMIT 50`, [userId])
    const { rows: signals } = await client.query(`SELECT kind,subject,details,last_seen AS "lastSeen",
      coalesce(subject=$1 OR details->>'author'=$1,false) AS "ownCase" FROM recognition_signals WHERE reviewed_at IS NULL AND subject<>$1 AND details->>'author' IS DISTINCT FROM $1 ORDER BY last_seen DESC LIMIT 50`, [userId])
    const { rows: decisions } = await client.query(`SELECT kind,decision,note,"reviewedAt" FROM (
      SELECT 'Report' AS kind,decision,decision_note AS note,reviewed_at AS "reviewedAt" FROM tip_reports WHERE status='resolved'
      UNION ALL SELECT 'Appeal',status,decision_note,reviewed_at FROM tip_appeals WHERE status<>'pending'
      UNION ALL SELECT 'Recognition signal','reviewed',review_note,reviewed_at FROM recognition_signals WHERE reviewed_at IS NOT NULL AND subject<>$1 AND details->>'author' IS DISTINCT FROM $1
    ) history ORDER BY "reviewedAt" DESC NULLS LAST LIMIT 30`, [userId])
    return { viewerId: userId, reports, appeals, signals, decisions }
  })
}

export async function reviewSignal(reviewer, body) {
  const kind = field(body.kind, 40, true), subject = field(body.subject, 128, true), note = field(body.note, 1000, true)
  await transaction(async client => {
    await requireModerator(client, reviewer)
    const { rows: [signal] } = await client.query('SELECT details,reviewed_at,last_seen FROM recognition_signals WHERE kind=$1 AND subject=$2 FOR UPDATE', [kind, subject])
    if (!signal || signal.reviewed_at) reject('This signal is no longer awaiting review.', 409)
    if (subject === reviewer || signal.details.author === reviewer) reject('Another moderator must review this signal.', 403)
    if (body.expectedLastSeen !== signal.last_seen.toISOString()) reject('New activity was recorded. Refresh the queue before reviewing.', 409)
    await client.query('UPDATE recognition_signals SET reviewed_at=now(),reviewed_by=$3,review_note=$4 WHERE kind=$1 AND subject=$2', [kind, subject, reviewer, note])
  })
}

export async function moderationPhoto(userId, reportId) {
  return transaction(async client => {
    await requireModerator(client, userId)
    const { rows: [result] } = await client.query(`SELECT p.entry->>'photoId' AS photo FROM tip_reports r JOIN pins p ON p.id=r.pin JOIN trips t ON t.id=p.trip
      WHERE r.id=$1 AND r.author IS DISTINCT FROM $2 AND r.reporter IS DISTINCT FROM $2 AND p.entry ? 'photoId' AND (
        (r.status='pending' AND t.published) OR EXISTS(SELECT FROM tip_appeals a WHERE a.report=r.id AND a.status='pending' AND a.appellant=t.owner AND p.moderation_case=r.id))`, [reportId, userId])
    if (!result?.photo) reject('Photo unavailable.', 404)
    return result.photo
  })
}
