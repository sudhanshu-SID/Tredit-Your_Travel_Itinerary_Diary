import process from 'node:process'
import express from 'express'

const accounts=new Set(process.argv.slice(2))
if(!process.env.TEST_DATABASE_URL||!process.send||accounts.size!==2||[...accounts].some(id=>!/^journey-[a-z0-9-]+$/.test(id)))
  throw new Error('A disposable database and two synthetic accounts are required.')
process.env.DATABASE_URL=process.env.TEST_DATABASE_URL
const {db,migrate}=await import('../src/db/index.js')
const {catalogRoutes}=await import('../src/routes/catalog.js')
const {diaryRoutes}=await import('../src/routes/diaries.js')
const {syncRoutes}=await import('../src/routes/sync.js')
const {requireActiveAccount}=await import('../src/db/accounts.js')
await migrate()
const app=express()
// The fixture identity adapter exists only in this isolated loopback child process.
app.use('/api',catalogRoutes,express.json(),async(req,res,next)=>{
  try{
    req.userId=req.get('X-Tredit-Account')
    if(!accounts.has(req.userId))return res.status(401).json({error:'Test account unavailable.'})
    await requireActiveAccount(db,req.userId)
    next()
  }catch(error){next(error)}
},syncRoutes,diaryRoutes)
app.use((error,req,res,next)=>{
  if(res.headersSent)return next(error)
  res.status(error.status||500).json({error:error.status?error.message:'Fixture request failed.'})
})
const server=await new Promise(resolve=>{
  const listener=app.listen(0,'127.0.0.1',()=>resolve(listener))
})
process.send({port:server.address().port})
let stopping=false
async function stop(){
  if(stopping)return
  stopping=true
  await new Promise(resolve=>server.close(resolve))
  await db.end()
  if(process.connected)process.disconnect()
}
process.on('message',message=>{if(message==='stop')void stop()})
process.on('disconnect',()=>void stop())
