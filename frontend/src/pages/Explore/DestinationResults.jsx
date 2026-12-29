import { publicRead } from '../../utils/publicRead'
import { cataloguePhoto } from '../../utils/destinationPhoto'
import MediaImage from '../../components/common/MediaImage'
import { useState,useEffect } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { MapPin, ArrowRight } from 'lucide-react'
import { useStore } from '../../store/useStore'

export default function DestinationResults({ query = '', guest=false }) {
  const { destinations,loadDiscoveryData:authenticatedRead,accountVerified }=useStore()
  const loadDiscoveryData=guest?publicRead:authenticatedRead
  const [result,setResult]=useState(null)
  const navigate=useNavigate()
  const [country,setCountry]=useState('')
  const [region,setRegion]=useState('')
  const [expanded,setExpanded]=useState(false)
  const online=(guest||accountVerified) && navigator.onLine
  useEffect(()=>{
    if (!online) return
    const controller=new AbortController()
    const timer=setTimeout(()=>loadDiscoveryData('/catalog?'+new URLSearchParams({q:query}),controller.signal).then(data=>{
      if(!controller.signal.aborted && Array.isArray(data))setResult({query,data})
    }).catch(error=>{if(!controller.signal.aborted)setResult({query,error:error.message})}),200)
    return ()=>{clearTimeout(timer);controller.abort()}
  },[online,query,loadDiscoveryData])
  const fallback=destinations.filter(item=>[item.name,item.region,item.country].filter(Boolean).join(' ').toLowerCase().includes(query.toLowerCase()))
  const matches=online && result?.query===query && result.data ? result.data : fallback
  const stateOf=place=>place.region?.split(', ').at(-1) || place.name
  const countries=[...new Set(matches.map(place=>place.country || 'India'))].sort()
  const chosen=countries.includes(country)?country:!query && countries.includes('India')?'India':''
  const local=matches.filter(place=>!chosen || (place.country || 'India')===chosen)
  const regions=[...new Set(local.map(stateOf))].sort()
  const state=regions.includes(region)?region:''
  const ordered=local.filter(place=>!state || stateOf(place)===state)
    .sort((a,b)=>(a.country||'India').localeCompare(b.country||'India')||stateOf(a).localeCompare(stateOf(b))||a.name.localeCompare(b.name))
  const rows=(expanded?ordered:ordered.slice(0,9)).map(place=>({...place,image:cataloguePhoto(place)}))
  return <section aria-label="Destinations" className="space-y-4">
    <div className="flex flex-wrap items-end justify-between gap-2"><div><h2 className="text-2xl font-extrabold">Destinations</h2><p className="mt-1 text-sm text-on-surface-variant">Find places, local guides and nearby practical spots.</p></div></div>
    <div className="grid gap-3 rounded-xl bg-surface-container-low p-4 sm:grid-cols-3">
      <label className="min-w-0 text-sm font-semibold">Country<select className="mt-1 block w-full rounded-lg" value={chosen} onChange={e=>{setCountry(e.target.value);setRegion('');setExpanded(false)}}>
        {query && <option value="">All countries</option>}
        {countries.map(name=><option key={name}>{name}</option>)}
      </select></label>
      <label className="min-w-0 text-sm font-semibold">State or region<select className="mt-1 block w-full rounded-lg" value={state} onChange={e=>{setRegion(e.target.value);setExpanded(false)}}>
        <option value="">All regions</option>{regions.map(name=><option key={name}>{name}</option>)}
      </select></label>
      <label className="min-w-0 text-sm font-semibold">City, town or place<select className="mt-1 block w-full rounded-lg" value="" onChange={e=>{if(e.target.value)navigate('/destination/'+e.target.value)}}>
        <option value="">Choose a place ({ordered.length})</option>{ordered.map(place=><option key={place.slug} value={place.slug}>{place.name}</option>)}
      </select></label>
    </div>
    {!online && <p className="text-sm text-on-surface-variant">Showing saved destination suggestions. Connect for the full catalog.</p>}
    {result?.query===query && result.error && online && <p className="text-sm" role="status">{result.error}</p>}
    {rows.length ? <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {rows.map(place=><li key={place.slug} className="rounded-lg border border-outline-variant/40 bg-surface-container-lowest overflow-hidden">
        <Link to={'/destination/'+place.slug} className="flex min-w-0 items-center gap-3 p-3 hover:bg-surface-container-low transition-colors">
          {place.image ? <MediaImage className="h-20 w-20 shrink-0 rounded-md object-cover" src={place.image} alt="" sizes="80px" /> : <span className="flex h-20 w-20 shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary"><MapPin size={25}/></span>}
          <span className="min-w-0 flex-1"><strong className="block break-words leading-tight">{place.name}</strong><span className="block text-xs text-on-surface-variant">{[place.region,place.country].filter(Boolean).join(', ')}</span>{place.kind && <span className="block text-xs capitalize text-primary mt-1">{place.kind}</span>}</span><ArrowRight size={17} className="shrink-0 text-primary" />
        </Link>
      </li>)}
    </ul> : <p className="text-sm text-on-surface-variant">{online && result?.query!==query ? 'Searching destinations…' : 'No matching destinations in the catalog.'}</p>}
    {ordered.length>9&&<button className="action" onClick={()=>setExpanded(!expanded)}>{expanded?'Show fewer places':'Show all '+ordered.length+' places'}</button>}
  </section>
}
