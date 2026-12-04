import 'dotenv/config'
import express from 'express'
import { clerkMiddleware, getAuth } from '@clerk/express'
import { migrate } from './db/index.js'
import { diaryRoutes } from './routes/diaries.js'

const app = express()
app.disable('x-powered-by')
app.get('/api/health', (_req, res) => res.json({ service: 'tredit', status: 'success' }))
app.use(
  '/api',
  clerkMiddleware({ authorizedParties: [process.env.APP_ORIGIN || 'http://localhost:5173'] }),
)
app.use(
  '/api',
  (req, res, next) => {
    res.set('Cache-Control', 'private, no-store')
    req.userId = getAuth(req).userId
    if (!req.userId) return res.status(401).json({ error: 'Sign in to open your diary.' })
    if (
      req.method !== 'GET' &&
      req.headers.origin &&
      req.headers.origin !== (process.env.APP_ORIGIN || 'http://localhost:5173')
    )
      return res.sendStatus(403)
    next()
  },
  express.json({ limit: '7mb' }),
  diaryRoutes,
)
app.use((err, req, res, next) => {
  if (res.headersSent) return next(err)
  if (err.code === '23505')
    return res.status(409).json({ error: 'You already have an active trip. Refresh to open it.' })
  if (['22P02', '23503'].includes(err.code))
    return res.status(400).json({ error: 'Entry unavailable.' })
  const status =
    Number.isInteger(err.status) && err.status >= 400 && err.status < 600 ? err.status : 500
  if (status >= 500) console.error('Request failed', req.method, req.route?.path, err.name)
  res
    .status(status)
    .json({ error: status === 500 ? 'Could not save or load your diary. Try again.' : err.message })
})
const port = process.env.PORT || 5000
try {
  await migrate()
  app.listen(port, () => console.log('Tredit API is listening on port ' + port))
    .on('error', error => {
      console.error(error.code === 'EADDRINUSE'
        ? 'Port ' + port + ' is already in use. Check the existing API before starting another server.'
        : 'Could not start the API listener: ' + error.code)
      process.exit(1)
    })
} catch (error) {
  console.error('PostgreSQL startup failed (' + (error.code || error.name) + '). Check DATABASE_URL and run npm run db:start if using the local development cluster.')
  process.exit(1)
}
