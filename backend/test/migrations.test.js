import test from 'node:test'
import assert from 'node:assert/strict'
import pg from 'pg'
import { randomUUID } from 'node:crypto'
import { mkdtemp, writeFile, unlink, rmdir } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

async function isolatedSchema(t) {
  const admin = new pg.Pool({ connectionString: process.env.TEST_DATABASE_URL })
  const schema = 'migration_test_' + randomUUID().replaceAll('-', '')
  await admin.query('CREATE SCHEMA ' + schema)
  const pool = new pg.Pool({ connectionString: process.env.TEST_DATABASE_URL, options: '-c search_path=' + schema })
  t.after(async () => {
    await pool.end()
    await admin.query('DROP SCHEMA ' + schema + ' CASCADE')
    await admin.end()
  })
  return pool
}

test('versioned migrations upgrade an unversioned diary, preserve existing records, and run once across simultaneous startups', { skip: !process.env.TEST_DATABASE_URL }, async t => {
  const pool = await isolatedSchema(t)
  await pool.query(`
    CREATE TABLE travellers(id text PRIMARY KEY,name text NOT NULL);
    CREATE TABLE trips(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),owner text NOT NULL REFERENCES travellers,
      title text NOT NULL,destination text NOT NULL,status text NOT NULL DEFAULT 'active' CHECK(status IN ('active','archived','draft')),
      published boolean NOT NULL DEFAULT false,source uuid REFERENCES trips,day integer NOT NULL DEFAULT 1,
      started timestamptz NOT NULL DEFAULT now(),finished timestamptz);
    CREATE TABLE pins(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),trip uuid NOT NULL REFERENCES trips ON DELETE CASCADE,
      day integer NOT NULL,entry jsonb NOT NULL,added timestamptz NOT NULL DEFAULT now());
    CREATE TABLE route_points(id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,trip uuid NOT NULL REFERENCES trips ON DELETE CASCADE,
      latitude double precision NOT NULL,longitude double precision NOT NULL);
    INSERT INTO travellers VALUES ('legacy','Legacy traveller');
  `)
  const { rows: [trip] } = await pool.query("INSERT INTO trips(owner,title,destination,status) VALUES('legacy','Old plan','Goa','draft') RETURNING id")
  const { rows: [pin] } = await pool.query("INSERT INTO pins(trip,day,entry) VALUES($1,4,'{\"title\":\"Old stop\",\"type\":\"spot\",\"sourceAuthor\":\"Original traveller\",\"photoId\":\"tredit/legacy\"}') RETURNING id", [trip.id])
  const { rows: [archived] } = await pool.query("INSERT INTO trips(owner,title,destination,status) VALUES('legacy','Old diary','Goa','archived') RETURNING id")
  await pool.query('INSERT INTO route_points(trip,latitude,longitude) VALUES($1,12,77)',[archived.id])
  const { runMigrations } = await import('../src/db/migrations.js')
  const results = await Promise.all([runMigrations(pool), runMigrations(pool)])
  assert.equal(results.filter(applied => applied.length > 0).length, 1)
  const { rows: [plan] } = await pool.query('SELECT planned_days,revision FROM trips WHERE id=$1',[trip.id])
  const { rows: [stop] } = await pool.query('SELECT id,day,entry FROM planned_stops WHERE trip=$1',[trip.id])
  assert.equal(plan.planned_days,4)
  assert.equal(stop.id,pin.id)
  assert.equal(stop.day,4)
  assert.equal(stop.entry.sourceAuthor,'Original traveller')
  assert.equal(stop.entry.photoId,'tredit/legacy')
  const { rows:[route] } = await pool.query('SELECT latitude,longitude,day,segment FROM route_points WHERE trip=$1',[archived.id])
  assert.deepEqual(route,{latitude:12,longitude:77,day:null,segment:null})
  assert.equal((await pool.query('SELECT * FROM pins WHERE trip=$1',[trip.id])).rowCount,0)
  assert.equal((await pool.query('SELECT onboarding_completed_at FROM travellers WHERE id=$1',['legacy'])).rows[0].onboarding_completed_at,null)
  await pool.query("UPDATE destinations SET name='A customized Goa' WHERE slug='goa'")
  assert.deepEqual(await runMigrations(pool),[])
  assert.equal((await pool.query('SELECT revision FROM trips WHERE id=$1',[trip.id])).rows[0].revision,plan.revision)
  assert.equal((await pool.query("SELECT name FROM destinations WHERE slug='goa'")).rows[0].name,'A customized Goa')
})

test('failed migrations roll back their changes and can recover on retry without rewriting history', { skip: !process.env.TEST_DATABASE_URL }, async t => {
  const pool = await isolatedSchema(t)
  const directory = await mkdtemp(join(tmpdir(),'tredit-migration-'))
  const first=join(directory,'0001-first.sql'), second=join(directory,'0002-second.sql')
  t.after(async()=>{await unlink(first);await unlink(second);await rmdir(directory)})
  await writeFile(first,'CREATE TABLE sample(id integer PRIMARY KEY); INSERT INTO sample VALUES(1);')
  const { runMigrations } = await import('../src/db/migrations.js')
  assert.deepEqual(await runMigrations(pool,directory),['0001-first.sql'])
  await writeFile(second,'CREATE TABLE failed_change(id integer); SELECT * FROM missing_table;')
  await assert.rejects(runMigrations(pool,directory),/missing_table/)
  assert.equal((await pool.query("SELECT to_regclass('failed_change') AS relation")).rows[0].relation,null)
  assert.equal((await pool.query('SELECT count(*)::int count FROM schema_migrations')).rows[0].count,1)
  await writeFile(second,'CREATE TABLE failed_change(id integer); INSERT INTO failed_change VALUES(42);')
  assert.deepEqual(await runMigrations(pool,directory),['0002-second.sql'])
  assert.equal((await pool.query('SELECT id FROM failed_change')).rows[0].id,42)
  await writeFile(first,'CREATE TABLE sample(id integer PRIMARY KEY); INSERT INTO sample VALUES(2);')
  await assert.rejects(runMigrations(pool,directory),/checksum|changed/i)
  assert.equal((await pool.query('SELECT id FROM sample')).rows[0].id,1)
})
