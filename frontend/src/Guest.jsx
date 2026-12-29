import { useEffect, useState } from 'react'
import { BrowserRouter, Link, Route, Routes, useLocation, useParams, useSearchParams } from 'react-router-dom'
import HomePage from './pages/Home/HomePage'
import SiteHeader from './components/layout/SiteHeader'
import BottomNav from './components/layout/BottomNav'
import TripCard from './components/common/TripCard'
import JournalEntry, {JournalDay} from './components/trip/JournalEntry'
import DestinationResults from './pages/Explore/DestinationResults'
import Destination from './pages/Destination/Destination'
import { publicRead } from './utils/publicRead'

function usePublic(path){
  const [state,setState]=useState(null)
  useEffect(()=>{
    const controller=new AbortController()
    const timer=setTimeout(()=>publicRead(path,controller.signal)
      .then(data=>{if(!controller.signal.aborted)setState({path,data})})
      .catch(error=>{if(!controller.signal.aborted)setState({path,error:error.message})}),120)
    return ()=>{clearTimeout(timer);controller.abort()}
  },[path])
  return state?.path===path?state:{}
}

function Diaries({query='',featured=false}){
  const [offset,setOffset]=useState(0)
  const {data,error}=usePublic('/public/diaries?'+new URLSearchParams({q:query,offset}))
  if(!data)return <p role="status">{error||'Opening diaries…'}</p>
  return <>
    <div className={featured?'diary-grid':'grid gap-5 sm:grid-cols-2 lg:grid-cols-3'}>
      {data.items.slice(0,featured?3:12).map(trip=><TripCard key={trip.id} featured={featured} trip={{...trip,visibility:'published'}}/>)}
    </div>
    {!data.items.length&&<p>No published diaries here yet. <Link className="underline" to="/explore?view=destinations">Browse destinations</Link></p>}
    {!featured&&<div className="flex gap-3">
      {offset>0&&<button className="action" onClick={()=>setOffset(offset-12)}>Previous</button>}
      {data.more&&<button className="action" onClick={()=>setOffset(offset+12)}>Next diaries</button>}
    </div>}
  </>
}

function Explore({login}){
  const [params,setParams]=useSearchParams()
  const view=params.get('view')||'diaries'
  const q=params.get('q')||''
  if(!['diaries','destinations'].includes(view))return login
  return <main className="explore-page max-w-7xl mx-auto px-4 sm:px-8 pb-32 space-y-6">
    <header className="travel-heading"><h1>Explore</h1></header>
    <div className="flex flex-wrap gap-2">
      {['diaries','destinations'].map(name=><button className="action !rounded-full" key={name} aria-pressed={view===name} onClick={()=>setParams({view:name,q})}>{name==='diaries'?'Travel diaries':'Destinations'}</button>)}
      <Link className="action !rounded-full" to="/explore?view=companions">Companions</Link>
    </div>
    <input className="w-full rounded-full px-5 py-3" type="search" aria-label="Search" placeholder={view==='diaries'?'Search diaries or destinations':'Search destinations'} value={q} onChange={e=>setParams({view,q:e.target.value},{replace:true})}/>
    {view==='diaries'?<Diaries key={q} query={q}/>:<DestinationResults query={q} guest/>}
  </main>
}

function Reader({login}){
  const {id}=useParams()
  const {data,error}=usePublic('/public/diaries/'+encodeURIComponent(id))
  if(error)return <><p className="text-center p-4" role="status">{error} Sign in to access your own trips.</p>{login}</>
  if(!data)return <main className="page-shell" role="status">Opening diary…</main>
  const groups=new Map()
  for(const [index,pin] of data.pins.entries()){
    if(!groups.has(pin.day))groups.set(pin.day,[])
    groups.get(pin.day).push({...pin,id:index})
  }
  return <main className="journal-page journal-book journal-detail px-5 py-10 pb-32">
    <Link className="underline" to="/explore">All travel diaries</Link>
    <header className="my-8"><p>{data.destination} · Published diary</p>
      <h1 className="text-4xl my-4">{data.title}</h1>
      <Link className="action action-primary" to={'/trip/'+id+'?signin=1'}>Sign in to save this diary</Link>
    </header>
    <div className="journal-stream">{Array.from(groups,([day,pins])=><section key={day}>
      <JournalDay day={day} pins={pins}/>
      {pins.map(pin=><JournalEntry key={pin.id} pin={pin} destination={data.destination}/>)}
    </section>)}</div>
    <a className="underline" href="/safety.html">Report a concern</a>
  </main>
}

function Pages({login}){
  const {pathname,search}=useLocation()
  useEffect(()=>{
    window.scrollTo({top:0,behavior:'instant'})
    document.title='Tredit · Travel diaries and destinations'
  },[pathname])
  return <>
    <SiteHeader guest/>
    <div className="app-content">
      <Routes>
        <Route path="/" element={<HomePage guestDiaries={<Diaries featured/>}/>}/>
        <Route path="/explore" element={<Explore login={login}/>}/>
        <Route path="/destination/:slug" element={<Destination guestDiaries={name=><Diaries key={name} query={name}/>}/>}/>
        <Route path="/trip/:id" element={new URLSearchParams(search).has('signin')?login:<Reader login={login}/>}/>
        <Route path="*" element={login}/>
      </Routes>
    </div>
    <BottomNav/>
  </>
}

export default function Guest({login}){
  return <BrowserRouter><Pages login={login}/></BrowserRouter>
}
