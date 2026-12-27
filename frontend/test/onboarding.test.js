import 'fake-indexeddb/auto'
import test from 'node:test'
import assert from 'node:assert/strict'
import {useStore} from '../src/store/useStore.js'
import {eraseLocalAccount,rememberedAccount} from '../src/store/offlineStorage.js'

test('onboarding follows the account, retries an offline choice, and migrates older browser completion',async t=>{
  const alice={id:'onboard-alice',name:'Alice'}
  const bob={id:'onboard-bob',name:'Bob'}
  const legacy={id:'onboard-legacy',name:'Legacy'}
  const local=new Map()
  const originalNavigator=Object.getOwnPropertyDescriptor(globalThis,'navigator')
  Object.defineProperty(globalThis,'navigator',{configurable:true,value:{onLine:true}})
  globalThis.localStorage={getItem:key=>local.get(key)??null,setItem:(key,value)=>local.set(key,value),removeItem:key=>local.delete(key)}
  t.after(()=>{useStore.getState().reset();delete globalThis.localStorage;Object.defineProperty(globalThis,'navigator',originalNavigator)})
  const completed=new Set()
  const attempts=[]
  let failNext=false
  t.mock.method(globalThis,'fetch',async(path,options)=>{
    if(!navigator.onLine)throw new TypeError('Offline')
    const id=options.headers['X-Tredit-Account']
    if(path==='/api/profile')return new Response(null,{status:204})
    if(path==='/api/session')return Response.json({viewerId:id,paging:true,trips:[],onboardingComplete:completed.has(id)})
    if(path==='/api/catalog?featured=1'||path==='/api/discovery/saved/ids')return Response.json([])
    assert.equal(path,'/api/me/onboarding')
    attempts.push(id)
    if(failNext){failNext=false;return Response.json({error:'Temporarily unavailable'},{status:503})}
    completed.add(id)
    return Response.json({viewerId:id,onboardingComplete:true})
  })
  const store=()=>useStore.getState()
  const waitFor=async predicate=>{for(let i=0;i<100&&!predicate();i++)await new Promise(resolve=>setTimeout(resolve,10));assert(predicate())}
  await store().open(alice)
  assert.equal(store().onboardingComplete,false)
  navigator.onLine=false
  await store().completeOnboarding()
  assert.equal(store().onboardingComplete,true)
  assert.equal(completed.has(alice.id),false)
  assert.equal(rememberedAccount(),alice.id)
  await store().openOffline(alice.id)
  assert.equal(store().onboardingComplete,true)
  navigator.onLine=true
  failNext=true
  await store().open(alice)
  await waitFor(()=>attempts.includes(alice.id))
  assert.equal(store().onboardingComplete,true)
  // A reconnect while the failed attempt is still in flight shares that attempt.
  await store().reconnect()
  await store().reconnect()
  await waitFor(()=>completed.has(alice.id)&&!store().onboardingPending)
  await eraseLocalAccount(alice.id)
  await store().open(alice)
  assert.equal(store().onboardingComplete,true)
  await store().open(bob)
  assert.equal(store().onboardingComplete,false)
  assert.equal(completed.has(bob.id),false)
  localStorage.setItem('tredit-welcome-'+legacy.id,'1')
  await store().open(legacy)
  assert.equal(store().onboardingComplete,true)
  await waitFor(()=>completed.has(legacy.id))
})

test('a delayed completion response cannot mark another active account complete',async t=>{
  const alice={id:'onboard-race-alice',name:'Alice'}
  const bob={id:'onboard-race-bob',name:'Bob'}
  const local=new Map()
  const originalNavigator=Object.getOwnPropertyDescriptor(globalThis,'navigator')
  Object.defineProperty(globalThis,'navigator',{configurable:true,value:{onLine:true}})
  globalThis.localStorage={getItem:key=>local.get(key)??null,setItem:(key,value)=>local.set(key,value),removeItem:key=>local.delete(key)}
  t.after(()=>{useStore.getState().reset();delete globalThis.localStorage;Object.defineProperty(globalThis,'navigator',originalNavigator)})
  let release
  let requested
  const started=new Promise(resolve=>{requested=resolve})
  const delayed=new Promise(resolve=>{release=resolve})
  t.mock.method(globalThis,'fetch',async(path,options)=>{
    const id=options.headers['X-Tredit-Account']
    if(path==='/api/profile')return new Response(null,{status:204})
    if(path==='/api/session')return Response.json({viewerId:id,paging:true,trips:[],onboardingComplete:false})
    if(path==='/api/catalog?featured=1'||path==='/api/discovery/saved/ids')return Response.json([])
    assert.equal(path,'/api/me/onboarding')
    assert.equal(id,alice.id)
    requested()
    await delayed
    return Response.json({viewerId:alice.id,onboardingComplete:true})
  })
  await useStore.getState().open(alice)
  const saving=useStore.getState().completeOnboarding()
  await started
  await useStore.getState().open(bob)
  release()
  await saving
  assert.equal(useStore.getState().user.id,bob.id)
  assert.equal(useStore.getState().onboardingComplete,false)
  assert.equal(localStorage.getItem('tredit-welcome-'+bob.id),null)
})
