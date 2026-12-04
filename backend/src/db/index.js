import 'dotenv/config'
import pg from 'pg'
import { readFile } from 'node:fs/promises'
export const db = new pg.Pool({ connectionString: process.env.DATABASE_URL })
export async function migrate() {
  await db.query(await readFile(new URL('./schema.sql', import.meta.url), 'utf8'))
}
