import { v2 as cloudinary } from 'cloudinary'
import { randomUUID } from 'node:crypto'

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
  await cloudinary.uploader.upload(data, {
    public_id: id,
    type: 'authenticated',
    resource_type: 'image',
    format: 'jpg',
    transformation: [{ width: 1600, height: 1600, crop: 'limit' }],
  })
  return id
}
export const removePhoto = (id) => cloudinary.uploader.destroy(id, { type: 'authenticated' })
export const photoUrl = (id) =>
  cloudinary.url(id + '.jpg', { type: 'authenticated', secure: true, sign_url: true })
