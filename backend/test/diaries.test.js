import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import express from 'express'

test(
  'diary ownership, sharing and helpful votes',
  { skip: !process.env.TEST_DATABASE_URL },
  async (t) => {
    process.env.DATABASE_URL = process.env.TEST_DATABASE_URL
    const { db, migrate } = await import('../src/db/index.js')
    const { diaryRoutes } = await import('../src/routes/diaries.js')
    const author = randomUUID(),
      reader = randomUUID()
    await migrate()
    const app = express()
    app.use(
      express.json(),
      (req, res, next) => {
        req.userId = req.headers['test-user']
        next()
      },
      diaryRoutes,
    )
    app.use((err, req, res, next) => res.status(err.status || 500).json({ error: err.message }))
    const server = await new Promise((resolve) => {
      const listener = app.listen(0, '127.0.0.1', () => resolve(listener))
    })
    t.after(async () => {
      await new Promise((resolve) => server.close(resolve))
      await db.query('DELETE FROM trips WHERE owner=ANY($1)', [[reader, author]])
      await db.query('DELETE FROM travellers WHERE id=ANY($1)', [[author, reader]])
      await db.end()
    })
    async function call(user, path, method = 'GET', body, status = 204) {
      const res = await fetch('http://127.0.0.1:' + server.address().port + path, {
        method,
        headers: { 'test-user': user, 'content-type': 'application/json' },
        body: JSON.stringify(body),
      })
      const text = await res.text()
      assert.equal(res.status, status, text)
      if (res.headers.get('content-type')?.includes('application/json')) return JSON.parse(text)
    }
    for (const user of [author, reader]) await call(user, '/profile', 'POST', { name: user })
    const { id } = await call(
      author,
      '/trips',
      'POST',
      { title: 'Coastal walk', destination: 'Goa' },
      201,
    )
    const base = '/trips/' + id
    const getTrip = async (user) =>
      (await call(user, '/state', 'GET', undefined, 200)).trips.find((t) => t.id === id)
    assert.equal(await getTrip(reader), undefined)
    await call(author, base + '/route', 'POST', { lat: 0, lng: 0 })
    await call(author, base + '/day', 'POST', { day: 1 })
    await call(
      author,
      base + '/pins',
      'POST',
      { title: 'Refill stop', type: 'spot', ethicalNote: 'Bring a bottle', lat: 0, lng: 0 },
      201,
    )
    await call(reader, base + '/finish', 'POST', {}, 404)
    await call(author, base + '/finish', 'POST', {})
    await call(author, base + '/share', 'PUT', { recipient: reader, enabled: true })
    assert.deepEqual(await call(author, base + '/route', 'GET', undefined, 200), [[0, 0]])
    await call(reader, base + '/route', 'GET', undefined, 404)
    const shared = await getTrip(reader)
    assert.deepEqual(shared.route, [])
    assert.equal(shared.pins[0].lat, undefined)
    assert.equal(shared.pins[0].day, 2)
    const vote = '/pins/' + shared.pins[0].id + '/helpful'
    await call(reader, vote, 'PUT', { enabled: true }, 404)
    await call(author, base + '/share', 'PUT', { recipient: reader, enabled: false })
    assert.equal(await getTrip(reader), undefined)
    await call(author, base + '/visibility', 'PUT', { published: true })
    await call(author, vote, 'PUT', { enabled: true }, 404)
    await Promise.all([
      call(reader, vote, 'PUT', { enabled: true }),
      call(reader, vote, 'PUT', { enabled: true }),
    ])
    assert.equal((await getTrip(author)).treditScore, 1)
    await call(reader, base + '/bookmark', 'PUT', { enabled: true })
    await call(reader, '/follows/' + author, 'PUT', { enabled: true })
    assert.equal((await getTrip(reader)).saved, true)
    assert.equal((await getTrip(reader)).following, true)
    await call(reader, '/follows/' + author, 'PUT', { enabled: false })
    const plan = await call(reader, base + '/import', 'POST', {}, 201)
    await call(reader, '/trips/' + plan.id + '/start', 'POST', {})
    const copied = (await call(reader, '/state', 'GET', undefined, 200)).trips.find(
      (t) => t.id === plan.id,
    )
    assert.equal(copied.pins[0].sourceAuthor, author)
    await call(reader, '/trips/' + plan.id + '/finish', 'POST', {})
    await call(reader, '/trips/' + plan.id + '/visibility', 'PUT', { published: true })
    await call(author, '/pins/' + copied.pins[0].id + '/helpful', 'PUT', { enabled: true }, 404)
    await call(reader, vote, 'PUT', { enabled: false })
    assert.equal((await getTrip(author)).treditScore, 0)
  },
)
