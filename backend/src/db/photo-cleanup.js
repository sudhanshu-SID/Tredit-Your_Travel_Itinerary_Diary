import { db } from './index.js'
import { removePhoto } from '../photos.js'

export async function queuePhotoCleanup(client, photoIds) {
  const unique = [...new Set(photoIds.filter(Boolean))]
  if (unique.length)
    await client.query(
      'INSERT INTO photo_cleanup(photo_id) SELECT unnest($1::text[]) ON CONFLICT DO NOTHING',
      [unique],
    )
}

let processing
export function processPhotoCleanup() {
  if (!processing) processing = drainPhotoCleanup().finally(() => { processing = undefined })
  return processing
}

async function drainPhotoCleanup() {
  try {
    const { rows } = await db.query(
      `SELECT photo_id FROM photo_cleanup c WHERE retry_after<=now()
       AND NOT EXISTS (SELECT FROM pins p WHERE p.entry ? 'photoId' AND p.entry->>'photoId'=c.photo_id)
       AND NOT EXISTS (SELECT FROM planned_stops s WHERE s.entry ? 'photoId' AND s.entry->>'photoId'=c.photo_id)
       ORDER BY queued_at LIMIT 20`,
    )
    for (const { photo_id: id } of rows) {
      try {
        await removePhoto(id)
        await db.query('DELETE FROM photo_cleanup WHERE photo_id=$1', [id])
      } catch {
        await db.query(
          "UPDATE photo_cleanup SET retry_after=now()+interval '5 minutes' WHERE photo_id=$1",
          [id],
        )
      }
    }
  } catch (error) {
    console.error('Photo cleanup temporarily unavailable:', error.name)
  }
}
