import 'dotenv/config'
import { db, migrate } from '../src/db/index.js'

try {
  const connection = new URL(process.env.DATABASE_URL)
  if (process.env.NODE_ENV === 'production' || !['localhost', '127.0.0.1', '[::1]'].includes(connection.hostname)) {
    throw new Error('This command provisions moderators only in a local development database.')
  }
  await migrate()
  const requested = process.argv.slice(2).find(arg => arg.startsWith('--owner='))?.slice('--owner='.length)
  const { rows } = await db.query("SELECT id FROM travellers WHERE id NOT LIKE 'tredit-demo-%' ORDER BY id")
  const owner = requested || (rows.length === 1 ? rows[0].id : null)
  if (!owner || !rows.some(row => row.id === owner)) throw new Error('Sign in first, or specify an existing traveller ID with --owner=<traveller ID>.')
  await db.query('INSERT INTO moderators(traveller) VALUES($1) ON CONFLICT DO NOTHING', [owner])
  console.log('Moderator access granted for the selected local traveller. Refresh the profile.')
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
} finally {
  await db.end()
}
