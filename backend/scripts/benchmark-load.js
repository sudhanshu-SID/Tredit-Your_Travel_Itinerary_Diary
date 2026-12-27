import pg from 'pg'
import express from 'express'
import { randomUUID } from 'node:crypto'
import { readFile, writeFile } from 'node:fs/promises'
import { performance } from 'node:perf_hooks'

// Always creates an isolated local database. Never uses the configured app database.
const password = (await readFile(new URL('../.local/admin-password', import.meta.url), 'utf8')).trim()
const adminConfig = { host:'127.0.0.1', port:55439, user:'postgres', password, database:'postgres' }
const admin = new pg.Client(adminConfig)
await admin.connect()
const database = 'tredit_load_' + randomUUID().replaceAll('-','')
await admin.query('CREATE DATABASE '+database)
process.env.DATABASE_URL = 'postgresql://postgres:'+encodeURIComponent(password)+'@127.0.0.1:55439/'+database
let db, server
const originalQuery=pg.Client.prototype.query
let capture
pg.Client.prototype.query=function(...args) {
  const started=performance.now()
  const current=capture
  if(!current || typeof args[0]!=='string') return originalQuery.apply(this,args)
  current.count++
  if(/^\s*(SELECT|WITH)\b/i.test(args[0])) current.selects.set(args[0],Array.isArray(args[1])?args[1]:undefined)
  const last=args.length-1
  if(typeof args[last]==='function'){
    const callback=args[last]
    args[last]=(...values)=>{current.dbMs+=performance.now()-started;callback(...values)}
    return originalQuery.apply(this,args)
  }
  const result=originalQuery.apply(this,args)
  return result.finally(()=>{current.dbMs+=performance.now()-started})
}
try {
  const module=await import('../src/db/index.js')
  db=module.db
  await module.migrate()
  await db.query("INSERT INTO travellers SELECT 'load-'||i,'Traveller '||i FROM generate_series(0,101) i")
  await db.query(`INSERT INTO trips(owner,title,destination,status,published,day,started,finished)
    SELECT 'load-'||(i%100+1),'Coastal journey '||i,CASE WHEN i%2=0 THEN 'Goa' ELSE 'Kerala' END,'archived',true,3,now()-i*interval '1 day',now()-i*interval '1 day'+interval '3 days'
    FROM generate_series(1,300) i`)
  await db.query(`INSERT INTO trips(owner,title,destination,status,day,started,finished)
    SELECT 'load-0','Personal journey '||i,'Goa','archived',3,now()-i*interval '1 day',now() FROM generate_series(1,30) i`)
  await db.query(`INSERT INTO pins(trip,day,entry,position)
    SELECT t.id,1+(i%3),jsonb_build_object('title','Refill place '||i,'locationName',t.destination,'type','spot','note',repeat('Travel notes ',40),'ethicalNote','Ask about refill options','tipCategory','water'),i
    FROM trips t CROSS JOIN generate_series(1,20) i`)
  await db.query(`INSERT INTO helpful(pin,traveller) SELECT p.id,'load-'||i FROM pins p CROSS JOIN generate_series(1,3) i
    JOIN trips t ON t.id=p.trip WHERE t.published AND t.owner<>'load-'||i ON CONFLICT DO NOTHING`)
  const {rows:[active]}=await db.query("INSERT INTO trips(owner,title,destination) VALUES('load-0','Active diary','Goa') RETURNING id")
  await db.query(`INSERT INTO route_points(trip,latitude,longitude,day) SELECT $1,15.1+i*0.00001,74.1,1 FROM generate_series(1,2000) i`,[active.id])
  await db.query('ANALYZE')
  const {rows:[pub]}=await db.query('SELECT id FROM trips WHERE published LIMIT 1')
  const { diaryRoutes }=await import('../src/routes/diaries.js')
  const { syncRoutes }=await import('../src/routes/sync.js')
  const app=express()
  app.use(express.json(),(req,res,next)=>{req.userId=req.headers['test-user']||'load-0';next()},syncRoutes,diaryRoutes)
  app.use((err,req,res,next)=>res.status(err.status||500).json({error:err.message}))
  server=await new Promise(resolve=>{const listener=app.listen(0,'127.0.0.1',()=>resolve(listener))})
  const base='http://127.0.0.1:'+server.address().port
  let bytes=0
  async function call(path,method='GET',body,user='load-0') {
    const response=await fetch(base+path,{method,headers:{'content-type':'application/json','test-user':user},body:body===undefined?undefined:JSON.stringify(body)})
    const data=await response.text()
    if(!response.ok)throw Object.assign(Error(method+' '+path+' '+response.status),{status:response.status})
    bytes+=Buffer.byteLength(data)
    return data?JSON.parse(data):null
  }
  const optimized=process.argv.includes('--optimized')
  const read=()=>call(optimized?'/session':'/state')
  const scenarios={
    open: read,
    search:()=>optimized?call('/diaries?scope=published&q=Goa'):read(),
    bookmark:async i=>{await call('/trips/'+pub.id+'/bookmark','PUT',{enabled:i%2===0});if(!optimized)await read()},
    pin:async i=>{const {rows:[trip]}=await db.query('SELECT revision::text FROM trips WHERE id=$1',[active.id]);const result=await call('/sync','POST',{ownerId:'load-0',operation:{id:randomUUID(),tripId:active.id,pinId:randomUUID(),kind:'pin-add',createdAt:new Date().toISOString(),expectedRevision:trip.revision,body:{title:'Benchmark '+i,type:'note'}}});if(optimized)await call('/trips/'+active.id+'/detail');else await read();return result},
  }
  const report={mode:optimized?'optimized':'baseline',fixture:{publicDiaries:300,ownArchived:30,pins:6600,routePoints:2000},cases:{}}
  for(const [name,scenario] of Object.entries(scenarios)){
    await scenario(0)
    const rows=[]
    let queries=new Map()
    for(let i=1;i<=12;i++){
      capture={count:0,dbMs:0,selects:new Map()}
      bytes=0
      const start=performance.now()
      let peak=process.memoryUsage().rss
      const timer=setInterval(()=>{peak=Math.max(peak,process.memoryUsage().rss)},5)
      try{await scenario(i)}finally{clearInterval(timer)}
      rows.push({ms:performance.now()-start,bytes,queries:capture.count,dbMs:capture.dbMs,peakRssMiB:Math.round(Math.max(peak,process.memoryUsage().rss)/1048576)})
      queries=capture.selects
      capture=null
    }
    const p95=key=>[...rows].sort((a,b)=>a[key]-b[key])[Math.ceil(rows.length*.95)-1][key]
    report.cases[name]={p95Ms:Math.round(p95('ms')*10)/10,p95DbMs:Math.round(p95('dbMs')*10)/10,responseBytes:p95('bytes'),queries:p95('queries'),peakRssMiB:p95('peakRssMiB')}
    if(name==='open'||name==='search'){
      const plans=[]
      for(const [sql,args] of queries){const {rows:[plan]}=await db.query('EXPLAIN (ANALYZE,BUFFERS,FORMAT JSON) '+sql,args);const info=plan['QUERY PLAN'][0];plans.push({executionMs:info['Execution Time'],sharedHitBlocks:info.Plan['Shared Hit Blocks'],sharedReadBlocks:info.Plan['Shared Read Blocks'],node:info.Plan['Node Type'],actualRows:info.Plan['Actual Rows']})}
      report.cases[name].plans=plans
    }
  }
  if(optimized){
    const {v2:cloudinary}=await import('cloudinary')
    const realConfig=cloudinary.config,realUpload=cloudinary.uploader.upload
    cloudinary.config=()=>({api_key:'fixture',api_secret:'fixture',cloud_name:'fixture'})
    cloudinary.uploader.upload=async(_data,options)=>{
      await new Promise(resolve=>setTimeout(resolve,100))
      return {public_id:options.public_id}
    }
    try{
      const {rows:activeRows}=await db.query(`INSERT INTO trips(owner,title,destination)
        SELECT 'load-'||i,'Concurrent diary','Goa' FROM generate_series(1,8) i RETURNING id,owner,revision::text`)
      const requests=activeRows.map(trip=>({trip,operation:{id:randomUUID(),tripId:trip.id,pinId:randomUUID(),kind:'pin-add',createdAt:new Date().toISOString(),expectedRevision:trip.revision,body:{title:'Concurrent photo',type:'note',photo:'data:image/png;base64,AAAA'}}}))
      const send=({trip,operation})=>call('/sync','POST',{ownerId:trip.owner,operation},trip.owner)
      const started=performance.now()
      const [uploads,discovery,reconnects]=await Promise.all([
        Promise.allSettled(requests.map(send)),
        Promise.allSettled(Array.from({length:12},(_,i)=>call('/diaries?scope=published&q=Goa','GET',undefined,'load-'+(i+1)))),
        Promise.allSettled(Array.from({length:8},(_,i)=>call('/session','GET',undefined,'load-'+(i+1)))),
      ])
      const limited=uploads.map((result,i)=>result.status==='rejected'?i:-1).filter(i=>i>=0)
      if(limited.some(i=>uploads[i].reason.status!==503))throw new Error('Unexpected concurrent upload failure.')
      for(const i of limited)await send(requests[i])
      const {rows:[total]}=await db.query('SELECT count(*)::int count FROM pins WHERE id=ANY($1::uuid[])',[requests.map(item=>item.operation.pinId)])
      const rejected=values=>values.filter(value=>value.status==='rejected').length
      report.concurrent={initialUploadSuccess:8-limited.length,temporaryUploadRejections:limited.length,uploadsAfterRetry:total.count,discoveryErrors:rejected(discovery),reconnectErrors:rejected(reconnects),elapsedMs:Math.round(performance.now()-started)}
      if(total.count!==8||rejected(discovery)||rejected(reconnects))throw new Error('Concurrent scenario did not recover.')
    }finally{cloudinary.config=realConfig;cloudinary.uploader.upload=realUpload}
  }
  await writeFile(new URL('../.local/load-'+report.mode+'.json',import.meta.url),JSON.stringify(report,null,2))
  console.log(JSON.stringify(report,null,2))
}finally{
  if(server)await new Promise(resolve=>server.close(resolve))
  if(db)await db.end()
  pg.Client.prototype.query=originalQuery
  await admin.query('DROP DATABASE '+database)
  await admin.end()
}
