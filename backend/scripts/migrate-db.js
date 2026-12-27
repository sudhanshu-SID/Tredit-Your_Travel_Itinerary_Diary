import { db, migrate } from '../src/db/index.js'

try {
  const applied=await migrate()
  if(!applied.length)console.log('Database schema is up to date.')
} catch(error) {
  console.error('Database migration failed:',error.code||error.name,error.message)
  process.exitCode=1
} finally {
  await db.end()
}
