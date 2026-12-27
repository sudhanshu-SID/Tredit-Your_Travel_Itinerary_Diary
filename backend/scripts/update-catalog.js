import { readFile } from 'node:fs/promises'
import { db, transaction, migrate } from '../src/db/index.js'
import { upsertCatalog } from '../src/db/catalog.js'

try {
  const path = process.argv[2]
  if (!path) throw new Error('Provide a reviewed catalog JSON file.')
  const entries = JSON.parse((await readFile(path, 'utf8')).replace(/^\uFEFF/, ''))
  await migrate()
  await transaction(client => upsertCatalog(client, entries, true))
  console.log('Updated destinations:', entries.length)
} catch (error) {
  console.error('Catalog update failed:',error.message)
  process.exitCode = 1
} finally {
  await db.end()
}
