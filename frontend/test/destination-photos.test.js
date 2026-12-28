import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = path => readFileSync(new URL(path, import.meta.url))
test('every catalogue destination has a Cloudinary JPEG and a photo credit', () => {
  const places = JSON.parse(read('../../backend/src/db/catalog-seed.json').toString().trimStart())
  const photos = JSON.parse(read('../src/utils/destinationPhotos.json'))
  const credits = read('../public/photo-credits.html').toString()
  for (const {name,slug,image} of places) {
    const path = photos[name.toLowerCase()]
    assert.match(path, /^https:\/\/res\.cloudinary\.com\/[^/]+\/image\/upload\/v\d+\/tredit\/catalog\/[a-z0-9-]+\.jpg$/, name)
    assert.equal(path, image, name)
    assert.ok(credits.includes('id="'+slug+'"'), name)
  }
})
