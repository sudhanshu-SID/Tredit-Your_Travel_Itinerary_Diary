import 'dotenv/config'
import pg from 'pg'
import { runMigrations } from './migrations.js'
function boundedInteger(name,fallback,min,max) {
  const value=Number(process.env[name]??fallback)
  if(!Number.isInteger(value)||value<min||value>max)throw new Error('Invalid database configuration: '+name)
  return value
}
const connection = process.env.AMPLIFY_BACKEND_URL
  ? await import('@aws-amplifygen3/db-js').then(({ createDatabaseConnector }) =>
      createDatabaseConnector().pgConfig())
  : { connectionString: process.env.DATABASE_URL }

export const db = new pg.Pool({
  ...connection,
  max:boundedInteger('DB_POOL_MAX',8,1,50),
  connectionTimeoutMillis:boundedInteger('DB_CONNECT_TIMEOUT_MS',5000,1000,30000),
  idleTimeoutMillis:30000,
  statement_timeout:boundedInteger('DB_STATEMENT_TIMEOUT_MS',15000,1000,120000),
  lock_timeout:5000,
  idle_in_transaction_session_timeout:30000,
})
db.on('error',error=>console.error('Idle PostgreSQL connection failed:',error.code||error.name))
export async function migrate() {
  const applied = await runMigrations(db)
  if (applied.length) console.log('Applied database migrations:', applied.join(', '))
  return applied
}

export async function transaction(work) {
  const client = await db.connect()
  try {
    await client.query('BEGIN')
    const result = await work(client)
    await client.query('COMMIT')
    return result
  } catch (error) {
    try { await client.query('ROLLBACK') } catch { /* Preserve the original failure. */ }
    throw error
  } finally {
    client.release()
  }
}
