import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import express from 'express'

test('companion consent, matching privacy, capacity, chat and withdrawal', {skip:!process.env.TEST_DATABASE_URL},async t=>{
  process.env.DATABASE_URL=process.env.TEST_DATABASE_URL
  const {db,migrate}=await import('../src/db/index.js')
  const {diaryRoutes}=await import('../src/routes/diaries.js')
  const {blockTraveller}=await import('../src/db/interactions.js')
  await migrate()
  const app=express()
  app.use(express.json(),(req,res,next)=>{req.userId=req.headers.actor;next()},diaryRoutes)
  app.use((err,req,res,next)=>res.status(err.status||500).json({error:err.message}))
  const server=app.listen(0,'127.0.0.1')
  await new Promise(resolve=>server.once('listening',resolve))
  const users=Array.from({length:6},()=>randomUUID())
  const [a,b,c,d,e,f]=users
  t.after(async()=>{
    server.close()
    await db.query('DELETE FROM trips WHERE owner=ANY($1)',[users])
    await db.query('DELETE FROM travellers WHERE id=ANY($1)',[users])
    await db.end()
  })
  const call=async(actor,path='',body,expected=204,method=body?'POST':'GET')=>{
    const r=await fetch('http://127.0.0.1:'+server.address().port+'/companions'+path,
      {method,headers:{actor,'Content-Type':'application/json'},body:JSON.stringify(body)})
    const text=await r.text()
    assert.equal(r.status,expected,method+' '+path+' '+text.slice(0,150))
    if(text)return JSON.parse(text)
  }
  const feed=user=>call(user,'',undefined,200)
  const cards=[]
  for(const user of users){
    await db.query("INSERT INTO travellers(id,name) VALUES($1,'Private name')",[user])
    const {rows:[trip]}=await db.query(`INSERT INTO trips(owner,title,destination,status,planned_start,planned_days)
      VALUES($1,'Secret hotel',$2,'draft',current_date+$3::int,4) RETURNING id,planned_start::text AS start`,
      [user,user===d?'Jaipur':user===f?'Shimla':'Manali, India',user===e?10:5])
    cards.push({trip:trip.id,party:1,flexible:user!==c,adult:true,interests:['Photography'],
      ...(user===a?{activity:'Photo walk',seats:1,event:trip.start}:{})})
  }
  await call(a,'/interests',{interests:['Nature']},204,'PUT')
  assert.deepEqual((await feed(a)).me.interests,['Nature'])
  await call(a,'',{...cards[0],adult:false},400)
  await call(a,'',cards[1],404)
  await call(f,'',cards[5],400)
  for(const [index,user] of users.slice(0,5).entries()) await call(user,'',cards[index])
  assert.deepEqual((await feed(f)).matches,[])
  const host=await feed(a), aid=host.me.id
  assert.equal(host.matches.length,3)
  assert.equal(host.matches[2].overlap,false)
  assert.equal((await feed(c)).matches.length,2)
  assert.equal((await feed(d)).matches.length,0)
  const preview=(await feed(b)).matches.find(m=>m.id===aid)
  for(const secret of [a,cards[0].trip,cards[0].event,'Secret hotel','Private name']) assert.ok(!JSON.stringify(preview).includes(secret))
  const bid=(await feed(b)).me.id,cid=(await feed(c)).me.id
  const act=(actor,peer,action,expected=204)=>call(actor,'/'+peer,{action,body:'Hello'},expected)
  await act(b,aid,'message',403)
  await act(b,aid,'join')
  assert.deepEqual(await call(a,'/summary',undefined,200),{city:'Manali',incoming:1,connected:0,suggestions:2})
  await act(b,aid,'accept',403)
  await act(c,aid,'join')
  await Promise.all([bid,cid].map(async id=>{
    const r=await fetch('http://127.0.0.1:'+server.address().port+'/companions/'+id,
      {method:'POST',headers:{actor:a,'Content-Type':'application/json'},body:'{"action":"accept"}'})
    assert.ok([204,409].includes(r.status))
  }))
  const accepted=(await feed(a)).matches.filter(m=>m.state==='accepted')
  assert.equal(accepted.length,1)
  const peer=accepted[0].id,guest=peer===bid?b:c
  await act(guest,aid,'message')
  assert.equal((await call(a,'/'+peer+'/chat',undefined,200))[0].body,'Hello')
  assert.deepEqual(await call(d,'/'+peer+'/chat',undefined,200),[])
  await act(a,peer,'report')
  await act(a,peer,'block')
  await act(guest,aid,'message',404)
  assert.ok(!(await feed(guest)).matches.some(m=>m.id===aid))
  await blockTraveller(a,guest,false)
  await act(guest,aid,'message',403)
  await call(b,'/'+aid,undefined,404,'DELETE')
  await db.query("UPDATE trips SET destination='Goa' WHERE owner=$1",[a])
  assert.equal((await feed(a)).me.id,null)
  await call(b,'/'+bid,undefined,204,'DELETE')
  assert.equal((await feed(b)).me.id,null)
  await db.query("UPDATE companion_cards SET first_day=current_date-4,last_day=current_date-2 WHERE owner=$1",[c])
  assert.equal((await feed(c)).me.id,null)
  assert.equal((await db.query('SELECT id FROM companion_cards WHERE owner=$1',[c])).rowCount,0)
})
