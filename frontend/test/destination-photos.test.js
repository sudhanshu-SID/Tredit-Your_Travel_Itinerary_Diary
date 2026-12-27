import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = path => readFileSync(new URL(path, import.meta.url))
test('every catalogue destination has a local JPEG and a photo credit', () => {
  const places = JSON.parse(read('../../backend/src/db/catalog-seed.json').toString().trimStart())
  const photos = JSON.parse(read('../src/utils/destinationPhotos.json'))
  const credits = read('../public/photo-credits.html').toString()
  for (const {name,slug} of places) {
    const path = photos[name.toLowerCase()]
    assert.match(path, /^\/(places|travel)\/[a-z0-9-]+\.jpg$/, name)
    const file = read('../public'+path)
    assert.ok(file.length > 1000 && file.readUInt16BE() === 0xffd8, name)
    assert.ok(credits.includes('id="'+slug+'"'), name)
  }
})
