import { visitSeason } from '../../utils/visitSeason'
import './atlas.css'
import { publicRead } from '../../utils/publicRead'
import { cataloguePhoto } from '../../utils/destinationPhoto'
import MediaImage from '../../components/common/MediaImage'
import { useState,useEffect,useRef } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ArrowLeft, ArrowUpRight, CalendarDays } from 'lucide-react'
import { useStore } from '../../store/useStore'

export default function DestinationResults({ query = '', guest=false }) {
  const { destinations,loadDiscoveryData:authenticatedRead,accountVerified }=useStore()
  const loadDiscoveryData=guest?publicRead:authenticatedRead
  const [result,setResult]=useState(null)
  const [params,setParams]=useSearchParams()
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
  const stateOf=place=>place.region==='India'?place.name:place.region?.split(', ').at(-1) || place.name
  const countries=[...new Set(matches.map(place=>place.country || 'India'))].sort()
  const chosen=query?'':params.get('country') || (countries.includes('India')?'India':countries[0])
  const local=matches.filter(place=>!chosen || (place.country || 'India')===chosen)
  const groups=new Map()
  for(const place of local){
    const name=stateOf(place)
    if(!groups.has(name))groups.set(name,[])
    groups.get(name).push(place)
  }
  const region=query?'':params.get('region')
  const places=query?local:groups.get(region)
  const india=chosen==='India'
  const browseLabel=india?'States & union territories':'Regions'
  const title=query?'Destinations':region || browseLabel
  const backLabel=india?'All states & territories':'All regions'
  const pathFor=(country,state)=>{
    const next=new URLSearchParams(params)
    next.set('country',country)
    if(state)next.set('region',state)
    else next.delete('region')
    return '?'+next
  }
  const heading=useRef(null)
  const previous=useRef(region)
  useEffect(()=>{
    if(region!==previous.current && !query){
      heading.current?.focus({preventScroll:true})
      heading.current?.scrollIntoView({block:'start',behavior:'instant'})
    }
    previous.current=region
  },[region,query])
  const cards=places
    ? places.map(place=>({name:place.name,place,months:visitSeason(place)?.months}))
    : region?[]:[...groups].sort(([a],[b])=>a.localeCompare(b)).map(([name,items])=>({
        name,place:items.find(item=>cataloguePhoto(item)) || items[0],count:items.length,
      }))
  const placeCount=region?cards.length:local.length
  const pending=online && result?.query!==query
  return <section aria-label="Destinations" className="space-y-4">
    <div ref={heading} tabIndex={-1} className="atlas-heading flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        {region && <Link to={pathFor(chosen)} className="inline-flex items-center gap-2 min-h-11 font-semibold text-sm"><ArrowLeft size={16}/>{backLabel}</Link>}
        <h2 className="text-2xl font-extrabold">{title}</h2>
        {!query && !pending && <p className="mt-1 text-sm text-on-surface-variant">{placeCount} {placeCount===1?'place':'places'}{!region && ' to explore'}</p>}
      </div>
      {!query && countries.length>0 && <label className="text-sm font-semibold">Country
        <select className="ml-2 rounded-full" value={chosen} onChange={e=>setParams(pathFor(e.target.value))}>
          {countries.map(name=><option key={name}>{name}</option>)}
        </select>
      </label>}
    </div>
    {!online && <p className="text-sm text-on-surface-variant">Showing saved destination suggestions. Connect for the full catalog.</p>}
    {result?.query===query && result.error && online && <p className="text-sm" role="status">{result.error}</p>}
    {cards.length ? <ul className="atlas-grid">
      {cards.map(({name,place,count,months})=>{
        const image=cataloguePhoto(place)
        return <li key={count?name:place.slug}>
          <Link className="atlas-card" to={count?pathFor(chosen,name):'/destination/'+place.slug}
            state={count?undefined:{browse:params.toString()}}>
            {image && <MediaImage fallbackClassName="bg-transparent" className="atlas-image" src={image} alt="" sizes="(max-width: 640px) 50vw, (max-width: 960px) 33vw, 300px"/>}
            <span className="atlas-caption">
              <strong>{name}</strong>
              {count ? <span>{count} {count===1?'place':'places'} <ArrowUpRight size={16}/></span> : <>
                <span className="capitalize">{[place.kind,query && place.region,query && place.country].filter(Boolean).join(' · ')}</span>
                {months && <span><CalendarDays size={14}/><span className="sr-only">Best time to visit</span>{months}</span>}
              </>}
            </span>
          </Link>
        </li>
      })}
    </ul> : <p role="status">{pending?'Searching destinations…':'No matching destinations in the catalog.'}</p>}
  </section>
}
