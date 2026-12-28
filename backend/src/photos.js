import { v2 as cloudinary } from 'cloudinary'
import { randomUUID } from 'node:crypto'

let uploads=0
const MAX_UPLOADS=3

export async function uploadPhoto(data) {
  if (!data) return undefined
  if (
    typeof data !== 'string' ||
    !/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/.test(data) ||
    data.length > 7_000_000
  )
    throw Object.assign(new Error('Choose a JPEG, PNG or WebP under 5 MB.'), { status: 400 })
  const { api_key, api_secret, cloud_name } = cloudinary.config()
  const configured = [api_key, api_secret, cloud_name].every(
    (value) => typeof value === 'string' && value.trim() && !/(?:<|>|%3c|%3e)/i.test(value),
  )
  if (!configured)
    throw Object.assign(
      new Error('Photo storage is unavailable. You can save the pin without a photo.'),
      { status: 503 },
    )
  const id = 'tredit/' + randomUUID()
  if(uploads>=MAX_UPLOADS)throw Object.assign(new Error('Photo storage is busy. Retry shortly.'),{status:503,retryAfter:10})
  uploads++
  try {
    await cloudinary.uploader.upload(data, {
      public_id: id,
      type: 'authenticated',
      resource_type: 'image',
      format: 'jpg',
      timeout:60000,
      transformation: [{ width: 1600, height: 1600, crop: 'limit' }],
    })
    return id
  } catch(error) {
    // A provider timeout may still leave an uploaded asset behind. Wait before
    // cleanup so a delayed upload has time to finish.
    try {
      const {db}=await import('./db/index.js')
      await db.query("INSERT INTO photo_cleanup(photo_id,retry_after) VALUES($1,now()+interval '5 minutes') ON CONFLICT DO NOTHING",[id])
    }catch{console.error('Could not queue a timed-out photo upload for cleanup.')}
    throw error
  } finally {uploads--}
}
export async function removePhoto(id) {
  const result = await cloudinary.uploader.destroy(id, { type: 'authenticated', invalidate: true })
  if (!['ok', 'not found'].includes(result.result)) throw new Error('Photo removal failed.')
}
export const photoUrl = (id, thumbnail=false) =>
  cloudinary.url(id + '.jpg', {
    // The server bundle omits the SDK version metadata used for URL analytics.
    urlAnalytics: false,
    type: 'authenticated',
    secure: true,
    sign_url: true,
    ...(thumbnail ? { transformation: [{ width: 480, height: 480, crop: 'limit', quality: 'auto' }] } : {}),
  })
