import { createHash } from 'node:crypto'
import { readFile, readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const migrationsDirectory = join(fileURLToPath(import.meta.url), '..', 'migrations')

async function readMigrations(directory) {
  const names = (await readdir(directory)).filter(name => name.endsWith('.sql')).sort()
  if (!names.length) throw new Error('No database migrations were found.')
  const versions = new Set()
  const migrations = []
  for (const name of names) {
    const match = /^(\d{4})-[a-z0-9-]+\.sql$/.exec(name)
    if (!match || versions.has(Number(match[1]))) throw new Error('Invalid or duplicate migration version: ' + name)
    const version = Number(match[1])
    versions.add(version)
    // Normalize line endings so a checkout on Windows and Linux has the same history.
    const sql = (await readFile(join(directory, name), 'utf8')).replace(/^\uFEFF/, '').replace(/\r\n/g, '\n')
    migrations.push({ version, name, sql, checksum: createHash('sha256').update(sql).digest('hex') })
  }
  return migrations
}

/** Apply pending SQL migrations in one atomic transaction, serialized across processes. */
export async function runMigrations(pool, directory = migrationsDirectory) {
  const migrations = await readMigrations(directory)
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    await client.query("SET LOCAL statement_timeout='120s'")
    await client.query("SET LOCAL lock_timeout='30s'")
    await client.query("SELECT pg_advisory_xact_lock(hashtextextended('tredit-schema-migrations',0))")
    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations(
        version integer PRIMARY KEY,
        filename text NOT NULL UNIQUE,
        checksum text NOT NULL,
        applied_at timestamptz NOT NULL DEFAULT now()
      )
    `)
    const { rows: history } = await client.query('SELECT version,filename,checksum FROM schema_migrations ORDER BY version')
    // History must be an immutable prefix. Missing, changed or backdated files require explicit repair.
    for (const [index, applied] of history.entries()) {
      const expected = migrations[index]
      if (!expected || applied.version !== expected.version || applied.filename !== expected.name)
        throw new Error('Migration history changed or a migration is missing: ' + applied.filename)
      if (applied.checksum !== expected.checksum)
        throw new Error('Migration checksum changed: ' + applied.filename)
    }
    const applied = []
    for (const migration of migrations.slice(history.length)) {
      await client.query(migration.sql)
      await client.query('INSERT INTO schema_migrations(version,filename,checksum) VALUES($1,$2,$3)',
        [migration.version, migration.name, migration.checksum])
      applied.push(migration.name)
    }
    await client.query('COMMIT')
    return applied
  } catch (error) {
    try { await client.query('ROLLBACK') } catch { /* Keep the original failure. */ }
    throw error
  } finally {
    client.release()
  }
}
