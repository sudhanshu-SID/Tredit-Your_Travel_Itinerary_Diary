import 'dotenv/config'
import express from 'express'
import { clerkMiddleware, getAuth, clerkClient } from '@clerk/express'
import { verifyWebhook } from '@clerk/express/webhooks'
import { reverificationErrorResponse } from '@clerk/shared/authorization-errors'
import { requireActiveAccount, processAccountDeletions, requestAccountDeletion } from './db/accounts.js'
import { db } from './db/index.js'
import { migrate } from './db/index.js'
import { catalogRoutes } from './routes/catalog.js'
import { diaryRoutes } from './routes/diaries.js'
import { syncRoutes } from './routes/sync.js'
import { processPhotoCleanup } from './db/photo-cleanup.js'
import { pruneRecognitionActivity } from './db/recognition.js'

const appOrigin = process.env.APP_ORIGIN || 'http://localhost:5173'
const managed = Boolean(process.env.AMPLIFY_BACKEND_URL)
const preview = managed && process.env.TREDIT_STAGE === 'preview' &&
  appOrigin === 'https://preview-gly2--tredit.amplify.app'
if (process.env.NODE_ENV === 'production' && !preview) {
  if (!process.env.CLERK_PUBLISHABLE_KEY?.startsWith('pk_live_') ||
      !process.env.CLERK_SECRET_KEY?.startsWith('sk_live_')) {
    throw new Error('Production requires live Clerk keys.')
  }
  if (!appOrigin.startsWith('https://') || new URL(appOrigin).origin !== appOrigin) {
    throw new Error('Set APP_ORIGIN to the exact HTTPS origin of the deployed site.')
  }
}

export const app = express()
app.disable('x-powered-by')
app.use((req,res,next)=>{
  res.set('X-Content-Type-Options', 'nosniff')
  res.set('Referrer-Policy', 'strict-origin-when-cross-origin')
  const deadline=setTimeout(()=>res.destroy(),100000)
  res.once('finish',()=>clearTimeout(deadline))
  res.once('close',()=>clearTimeout(deadline))
  next()
})
// Handle external identity deletion only when the provider's signed webhook is configured.
app.post('/api/webhooks/clerk',express.raw({type:'application/json',limit:'1mb'}),async(req,res,next)=>{
  if(!process.env.CLERK_WEBHOOK_SIGNING_SECRET)return res.sendStatus(404)
  let event
  try{event=await verifyWebhook(req)}catch{return res.sendStatus(400)}
  try{
    if(event.type==='user.deleted' && event.data.id)await requestAccountDeletion(event.data.id,'DELETE MY ACCOUNT',true)
    res.sendStatus(204)
  }catch(error){next(error)}
})
const deleteIdentity = id => clerkClient.users.deleteUser(id)
let nextCleanup = 0
if (managed) app.use('/api', (req, res, next) => {
  if (Date.now() >= nextCleanup) {
    nextCleanup = Date.now() + 60_000
    void processAccountDeletions(deleteIdentity)
    void processPhotoCleanup()
    void pruneRecognitionActivity()
  }
  next()
})
app.use('/api',catalogRoutes)
app.get('/api/health', (_req, res) => res.json({ service: 'tredit', status: 'success' }))
app.use(
  '/api',
  clerkMiddleware({ authorizedParties: [appOrigin] }),
)
// Use the same Express route matching as the deletion handler.
const accountChecks = express.Router()
accountChecks.delete('/me/account', async (req, res, next) => {
  try {
    const auth = getAuth(req)
    if (!auth.sessionId) return res.sendStatus(401)
    if (!auth.has({ reverification: 'strict' })) {
      const response = reverificationErrorResponse('strict')
      return res.status(response.status).json(await response.json())
    }
    const session = await clerkClient.sessions.getSession(auth.sessionId)
    if (session.status !== 'active' || session.userId !== req.userId) return res.sendStatus(401)
    if (managed) {
      req.finishDeletion = async () => {
        await processAccountDeletions(deleteIdentity)
        await processPhotoCleanup()
      }
    }
    next()
  } catch (error) { next(error) }
})
let largeBodies=0
app.use(
  '/api',
  async (req, res, next) => {
    try {
    res.set('Cache-Control', 'private, no-store')
    const auth = getAuth(req)
    req.userId = auth.userId
    if (!req.userId) return res.status(401).json({ error: 'Sign in to open your diary.' })
    const requestedAccount = req.get('X-Tredit-Account')
    if (requestedAccount && requestedAccount !== req.userId)
      return res.status(403).json({ error: 'The active account changed. Sign in again to open your saved changes.' })
    if (
      req.method !== 'GET' &&
      req.headers.origin &&
      req.headers.origin !== appOrigin
    )
      return res.sendStatus(403)
    await requireActiveAccount(db,req.userId)
    next()
    } catch(error) { next(error) }
  },
  (req,res,next)=>{
    if(!['POST','PUT','PATCH'].includes(req.method)||(Number(req.get('Content-Length')||0)<1_000_000&&!req.get('Transfer-Encoding')))return next()
    if(largeBodies>=4){res.set('Retry-After','10');return res.status(503).json({error:'Uploads are busy. Retry shortly.'})}
    largeBodies++
    let released=false
    const release=()=>{if(!released){released=true;largeBodies--}}
    res.once('finish',release)
    res.once('close',release)
    next()
  },
  accountChecks,
  express.json({ limit: '7mb' }),
  syncRoutes,
  diaryRoutes,
)
app.use((err, req, res, next) => {
  if (res.headersSent) return next(err)
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON request.' })
  if (err.retryAfter)res.set('Retry-After',String(err.retryAfter))
  if (['57014','55P03','53300'].includes(err.code)||/timeout exceeded when trying to connect/i.test(err.message||'')){
    res.set('Retry-After','5')
    return res.status(503).json({error:'Tredit is busy. Your saved changes can be retried.'})
  }
  if (err.code === '23505')
    return res.status(409).json({ error: 'You already have an active trip. Refresh to open it.' })
  if (['22P02', '23503'].includes(err.code))
    return res.status(400).json({ error: 'Entry unavailable.' })
  const status =
    Number.isInteger(err.status) && err.status >= 400 && err.status < 600 ? err.status : 500
  if (status >= 500) {
    const location = err.stack?.split('\n').find(line => line.trim().startsWith('at '))
    console.error('Request failed', req.method, req.route?.path, err.name, err.code, location)
  }
  res
    .status(status)
    .json({ error: status >= 500 ? 'Could not save or load your diary. Try again.' : err.message })
})
const port = process.env.PORT || 5000
if (!managed) try {
  await migrate()
  void processAccountDeletions(deleteIdentity)
  setInterval(()=>void processAccountDeletions(deleteIdentity),15_000).unref()
  void processPhotoCleanup()
  setInterval(processPhotoCleanup, 60_000).unref()
  void pruneRecognitionActivity()
  setInterval(pruneRecognitionActivity, 60 * 60_000).unref()
  const listener=app.listen(port, () => console.log('Tredit API is listening on port ' + port))
    .on('error', error => {
      console.error(error.code === 'EADDRINUSE'
        ? 'Port ' + port + ' is already in use. Check the existing API before starting another server.'
        : 'Could not start the API listener: ' + error.code)
      process.exit(1)
    })
  listener.requestTimeout=90000
  listener.headersTimeout=15000
  listener.setTimeout(100000,socket=>socket.destroy())
  listener.keepAliveTimeout=5000
} catch (error) {
  console.error('PostgreSQL startup failed (' + (error.code || error.name) + '). Check DATABASE_URL and run npm run db:start if using the local development cluster.')
  process.exit(1)
}
