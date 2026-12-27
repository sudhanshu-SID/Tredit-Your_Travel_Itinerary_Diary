import { readFile } from 'node:fs/promises'
import { field, coordinates, reject } from '../diary-fields.js'

export const catalogSeed = async () => JSON.parse((await readFile(new URL('./catalog-seed.json', import.meta.url), 'utf8')).replace(/^\uFEFF/, ''))

export async function upsertCatalog(client, records, replace = false) {
  if (!Array.isArray(records) || !records.length || records.length > 1000) reject('Provide between 1 and 1000 destinations.')
  for (const row of records) {
    const slug = field(row.slug, 100, true)
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) || !['city','town','village','region','landmark'].includes(row.kind)) reject('Invalid destination slug or kind.')
    coordinates(row.lat, row.lng)
    if (!Number.isInteger(row.zoom) || row.zoom < 2 || row.zoom > 19) reject('Invalid destination zoom.')
    if (row.featured != null && (!Number.isInteger(row.featured) || row.featured < 1 || row.featured > 100)) reject('Invalid featured position.')
    if (row.image && (!/^https:\/\//.test(row.image) || row.image.length > 1000)) reject('Use an HTTPS image URL.')
    if (!Array.isArray(row.guide) || row.guide.length > 12) reject('Invalid guide.')
    for (const guide of row.guide) {
      field(guide.title, 160, true)
      field(guide.text, 1800, true)
      field(guide.sourceName, 160, true)
      const reviewedDate = new Date(guide.reviewedOn + 'T00:00:00Z')
      if (!Number.isFinite(reviewedDate.getTime()) || reviewedDate.toISOString().slice(0,10) !== guide.reviewedOn) reject('Include a valid guide review date.')
      if (typeof guide.source !== 'string' || guide.source.length > 1000 || !/^https:\/\//.test(guide.source) || !/^\d{4}-\d{2}-\d{2}$/.test(guide.reviewedOn)) reject('Include an HTTPS source and review date.')
    }
    await client.query(`INSERT INTO destinations(slug,name,region,country,kind,latitude,longitude,zoom,image,featured,aliases,guide)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) ON CONFLICT(slug) ${replace ? 'DO UPDATE SET name=excluded.name,region=excluded.region,country=excluded.country,kind=excluded.kind,latitude=excluded.latitude,longitude=excluded.longitude,zoom=excluded.zoom,image=excluded.image,featured=excluded.featured,aliases=excluded.aliases,guide=excluded.guide,updated_at=now()' : 'DO NOTHING'}`,
      [slug,field(row.name,160,true),field(row.region,160,true),field(row.country,160,true),row.kind,row.lat,row.lng,row.zoom,row.image || null,row.featured || null,field(row.aliases,600),JSON.stringify(row.guide)])
  }
}
const fields = 'slug,name,region,country,kind,latitude AS lat,longitude AS lng,zoom,image,featured,guide'
export async function searchCatalog(client, query) {
  const q = field(query.q,100)
  const words = q.toLowerCase().match(/[\p{L}\p{N}]+/gu) || []
  if (q && !words.length) return []
  const terms = words.map(word => word + ':*').join(' & ')
  const { rows } = await client.query(`SELECT ${fields} FROM destinations
    WHERE ($1='' OR to_tsvector('simple',name||' '||region||' '||country||' '||aliases) @@ to_tsquery('simple',nullif($1,'')))
    AND (NOT $2::boolean OR featured IS NOT NULL)
    ORDER BY CASE WHEN lower(name)=lower($3) THEN 0 ELSE 1 END, featured NULLS LAST,country,region,name LIMIT 1000`, [terms,query.featured==='1',q])
  return rows
}
export async function getDestination(client, slug) {
  const { rows: [row] } = await client.query(`SELECT ${fields} FROM destinations WHERE slug=$1`, [slug])
  if (!row) reject('Destination unavailable.',404)
  return row
}
