import test from 'node:test'
import assert from 'node:assert/strict'
import express from 'express'
import {randomUUID} from 'node:crypto'

test('bounded diary reads, visibility, catalog cache and atomic GPS batch replay',{skip:!process.env.TEST_DATABASE_URL},async t=>{
  process.env.DATABASE_URL=process.env.TEST_DATABASE_URL
  const {db,migrate}=await import('../src/db/index.js')
  const {diaryRoutes}=await import('../src/routes/diaries.js')
  const {syncRoutes}=await import('../src/routes/sync.js')
  const {catalogRoutes}=await import('../src/routes/catalog.js')
  const owner='load-test-'+randomUUID(),reader='load-test-'+randomUUID()
  await migrate()
  await db.query('INSERT INTO travellers(id,name) VALUES($1,$1),($2,$2)',[owner,reader])
  const app=express()
  app.use(catalogRoutes,express.json(),(req,res,next)=>{req.userId=req.headers['test-user'];next()},syncRoutes,diaryRoutes)
  app.use((err,req,res,next)=>res.status(err.status||500).json({error:err.message}))
  const server=await new Promise(resolve=>{const listener=app.listen(0,'127.0.0.1',()=>resolve(listener))})
  t.after(async()=>{await new Promise(resolve=>server.close(resolve));await db.query('DELETE FROM trips WHERE owner=ANY($1)',[[owner,reader]]);await db.query('DELETE FROM travellers WHERE id=ANY($1)',[[owner,reader]]);await db.end()})
  async function call(user,path,method='GET',body,status=200){
    const res=await fetch('http://127.0.0.1:'+server.address().port+path,{method,headers:{'test-user':user,'content-type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)})
    const text=await res.text()
    assert.equal(res.status,status,text)
    return {data:text&&JSON.parse(text),headers:res.headers}
  }
  assert.equal((await call(reader,'/session')).data.onboardingComplete,false)
  await call(reader,'/me/onboarding','PUT',{},200)
  assert.equal((await call(reader,'/session')).data.onboardingComplete,true)
  assert.equal((await call(owner,'/session')).data.onboardingComplete,false)
  assert.equal((await call(reader,'/me/onboarding','PUT',{},200)).data.onboardingComplete,true)
  assert.ok((await call(reader,'/me/profile')).data.onboardingCompletedAt)
  assert.ok((await call(reader,'/me/export')).data.profile.onboardingCompletedAt)
  const {rows:publicTrips}=await db.query(`INSERT INTO trips(owner,title,destination,status,published,started)
    SELECT $1,'Unique Load Goa '||i,'Goa','archived',true,now()-i*interval '1 day' FROM generate_series(1,55) i RETURNING id`,[owner])
  const {rows:[privateTrip]}=await db.query("INSERT INTO trips(owner,title,destination,status) VALUES($1,'Unique Load private','Goa','archived') RETURNING id",[owner])
  const {rows:[active]}=await db.query("INSERT INTO trips(owner,title,destination) VALUES($1,'Active GPS','Goa') RETURNING id,revision::text",[reader])
  await db.query(`INSERT INTO pins(trip,day,entry) SELECT id,1,jsonb_build_object('title','Refill tap','type','spot','tipCategory','water','ethicalNote','Ask for drinking water','lat',15.1,'lng',74.1) FROM trips WHERE owner=$1`,[owner])
  const first=await call(reader,'/diaries?scope=published&q=Unique%20Load&limit=20')
  assert.equal(first.headers.get('cache-control'),'private, no-store')
  assert.equal(first.data.trips.length,20)
  assert.equal(first.data.more,true)
  assert(first.data.trips.every(trip=>trip.summary&&trip.pins.length===0))
  const second=(await call(reader,'/diaries?scope=published&q=Unique%20Load&limit=20&offset=20')).data
  assert(!second.trips.some(trip=>first.data.trips.some(previous=>previous.id===trip.id)))
  await call(reader,'/diaries?limit=51','GET',undefined,400)
  await call(reader,'/trips/'+privateTrip.id+'/detail','GET',undefined,404)
  const detail=(await call(reader,'/trips/'+publicTrips[0].id+'/detail')).data
  assert.equal(detail.pins.length,1)
  assert.equal(detail.pins[0].lat,undefined)
  const tips=(await call(reader,'/diaries/tips?q=drinking&category=water&limit=10')).data
  assert.equal(tips.tips.length,10)
  assert.equal(tips.more,true)
  assert(tips.tips.every(row=>row.pin.lat===undefined))
  const session=await call(reader,'/session')
  assert(session.data.paging)
  assert(session.data.trips.some(trip=>trip.id===active.id&&!trip.summary))
  assert(session.data.trips.length<=31)
  const cat=await call(reader,'/catalog?featured=1')
  assert.match(cat.headers.get('cache-control'),/^public/)
  assert.deepEqual((await call(owner,'/catalog?featured=1')).data,cat.data)
  await db.query('UPDATE trips SET published=false WHERE id=$1',[publicTrips[0].id])
  await call(reader,'/trips/'+publicTrips[0].id+'/detail','GET',undefined,404)
  await db.query('INSERT INTO shares VALUES($1,$2)',[privateTrip.id,reader])
  await call(reader,'/trips/'+privateTrip.id+'/detail')
  await db.query('DELETE FROM shares WHERE trip=$1',[privateTrip.id])
  await call(reader,'/trips/'+privateTrip.id+'/detail','GET',undefined,404)
  const ops=Array.from({length:50},(_,i)=>({id:randomUUID(),kind:'route',tripId:active.id,createdAt:new Date().toISOString(),body:{lat:15+i/10000,lng:74,day:1}}))
  const batch={ownerId:reader,expectedRevision:active.revision,operations:ops}
  const saved=(await call(reader,'/sync/route-batch','POST',batch)).data
  assert.equal(saved.results.length,50)
  assert.deepEqual((await call(reader,'/sync/route-batch','POST',batch)).data,saved)
  const route=(await call(reader,'/trips/'+active.id+'/route?page=1&limit=20')).data
  assert.equal(route.samples.length,20)
  assert(route.next)
  const page2=(await call(reader,'/trips/'+active.id+'/route?page=1&limit=20&after='+route.next)).data
  assert.equal(page2.samples.length,20)
  assert.equal(page2.revision,route.revision)
  assert(!page2.samples.some(sample=>route.samples.some(old=>old.id===sample.id)))
  await call(owner,'/trips/'+active.id+'/route?page=1','GET',undefined,404)
  await call(reader,'/sync/route-batch','POST',{...batch,operations:[...ops,ops[0]]},400)
  await call(reader,'/sync/route-batch','POST',{...batch,operations:[{...ops[0],id:randomUUID()}]},409)
  assert.equal((await db.query('SELECT count(*)::int count FROM route_points WHERE trip=$1',[active.id])).rows[0].count,50)
  // Two different operations against the same revision must serialize without
  // silently overwriting each other. The losing operation can rebase and retry.
  const {revision}=(await call(reader,'/trips/'+active.id+'/detail')).data
  const opsAtSameRevision=['Concurrent first','Concurrent second'].map(title=>({
    id:randomUUID(),tripId:active.id,pinId:randomUUID(),kind:'pin-add',expectedRevision:revision,
    createdAt:new Date().toISOString(),body:{title,type:'note'}
  }))
  const send=operation=>fetch('http://127.0.0.1:'+server.address().port+'/sync',{method:'POST',
    headers:{'test-user':reader,'content-type':'application/json'},body:JSON.stringify({ownerId:reader,operation})})
  const concurrent=await Promise.all(opsAtSameRevision.map(send))
  assert.deepEqual(concurrent.map(response=>response.status).sort(),[200,409])
  const winner=concurrent.findIndex(response=>response.status===200)
  const receipt=await concurrent[winner].json()
  assert.deepEqual(await (await send(opsAtSameRevision[winner])).json(),receipt)
  const loser=1-winner
  const retry=await send({...opsAtSameRevision[loser],expectedRevision:receipt.revision})
  assert.equal(retry.status,200)
  assert.equal((await call(reader,'/trips/'+active.id+'/detail')).data.pins.length,2)

  // The media provider sees only authorized delivery requests, even after revocation.
  const {v2:cloudinary}=await import('cloudinary')
  t.mock.method(cloudinary,'config',()=>({api_key:'fixture',api_secret:'fixture',cloud_name:'fixture'}))
  t.mock.method(cloudinary.uploader,'upload',async(_data,options)=>({public_id:options.public_id}))
  const realFetch=globalThis.fetch
  let delivered=0
  let requestedThumbnail=false
  t.mock.method(cloudinary,'url',(_id,options)=>{
    assert.equal(options.type,'authenticated')
    assert.equal(options.sign_url,true)
    if(options.transformation)requestedThumbnail=true
    return 'https://media.fixture.invalid/photo.jpg'
  })
  t.mock.method(globalThis,'fetch',async(url,options)=>{
    if(url==='https://media.fixture.invalid/photo.jpg'){
      delivered++
      return new Response(new Uint8Array([255,216,255,217]),{headers:{'Content-Type':'image/jpeg'}})
    }
    return realFetch(url,options)
  })
  const photo=randomUUID()
  const nextRevision=(await retry.json()).revision
  await call(reader,'/sync','POST',{ownerId:reader,operation:{id:randomUUID(),tripId:active.id,pinId:photo,kind:'pin-add',expectedRevision:nextRevision,createdAt:new Date().toISOString(),body:{title:'Private photo',type:'spot',photo:'data:image/png;base64,AAAA',ethicalNote:'Refill your bottle.'}}})
  const media=async(user,status)=>{
    const res=await fetch('http://127.0.0.1:'+server.address().port+'/pins/'+photo+'/photo?size=thumb',{headers:{'test-user':user}})
    assert.equal(res.status,status)
    assert.equal(res.headers.get('cache-control'),'private, no-store')
    await res.arrayBuffer()
  }
  await media(reader,200)
  assert.equal(requestedThumbnail,true)
  const before=delivered
  await media(owner,404)
  assert.equal(delivered,before)
  await call(reader,'/trips/'+active.id+'/finish','POST',{},204)
  await call(reader,'/trips/'+active.id+'/share','PUT',{recipient:owner,enabled:true},204)
  await media(owner,200)
  await call(reader,'/trips/'+active.id+'/share','PUT',{recipient:owner,enabled:false},204)
  await media(owner,404)
  await call(reader,'/trips/'+active.id+'/visibility','PUT',{published:true},204)
  await media(owner,200)
  await call(owner,'/pins/'+photo+'/helpful','PUT',{enabled:true},204)
  assert.equal((await call(reader,'/recognition/score')).data.score,1)
  await call(reader,'/trips/'+active.id+'/visibility','PUT',{published:false},204)
  assert.equal((await call(reader,'/recognition/score')).data.score,0)
  await media(owner,404)

})
