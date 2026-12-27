import DiscoverySort from './DiscoverySort'
import { useEffect,useState } from 'react'
import { Search, MapPin, ArrowRight } from 'lucide-react'
import { Link, useSearchParams } from 'react-router-dom'
import { findTravelTips, tipCategories, tipCategoryLabel } from '../../utils/tipCategories'
import DirectionsLink from './DirectionsLink'
import TipFeedback from './TipFeedback'
import TipTrust from './TipTrust'
import TipReport from './TipReport'
import SavedEntryActions from './SavedEntryActions'
import { useStore } from '../../store/useStore'

export default function TipSearch({ trips, destination }) {
  const [params, setParams] = useSearchParams()
  const {user,accountVerified,paging,loadDiscoveryData,diaryDataVersion}=useStore()
  const userId=user.id
  const query = params.get('q') || ''
  const selected = params.get('category') || ''
  const category = selected === 'general' || tipCategories.some(item => item.id === selected) ? selected : ''
  const online=paging&&accountVerified&&navigator.onLine
  const sort=params.get('sort')==='newest'?'newest':'helpful'
  const key=new URLSearchParams({q:query,category,sort,destination:destination||''}).toString()
  const [page,setPage]=useState({key:'',offset:0})
  const [result,setResult]=useState(null)
  const offset=page.key===key?page.offset:0
  const requestKey=key+'&offset='+offset
  useEffect(()=>{
    if(!online)return
    const signal=new AbortController()
    const timer=setTimeout(()=>loadDiscoveryData('/diaries/tips?'+requestKey,signal.signal).then(data=>{
      if(!signal.signal.aborted&&data)setResult({...data,key:requestKey,version:diaryDataVersion})
    }).catch(error=>{if(!signal.signal.aborted)setResult({error:error.message,tips:[],key:requestKey,version:diaryDataVersion})}),200)
    return ()=>{clearTimeout(timer);signal.abort()}
  },[online,requestKey,loadDiscoveryData,diaryDataVersion])
  const current=result?.key===requestKey&&result.version===diaryDataVersion?result:null
  const tips=online?current?.tips||[]:findTravelTips(trips,{query,category}).sort((a,b)=>
    a.trip.destination.trim().localeCompare(b.trip.destination.trim(),'en',{sensitivity:'base'}) ||
    (sort==='helpful' && (b.pin.votes || 0)-(a.pin.votes || 0)) ||
    new Date(b.pin.timestamp || 0)-new Date(a.pin.timestamp || 0))

  function updateFilters(changes) {
    setParams(current => {
      const next = new URLSearchParams(current)
      for (const [key, value] of Object.entries(changes)) {
        if (value) next.set(key, value)
        else next.delete(key)
      }
      return next
    }, { replace: true })
  }

  return (
    <section aria-labelledby="travel-tips-heading" className="space-y-5">
      <aside className="travel-tip">
        <h3 className="mb-2 text-sm font-semibold text-primary">Wherever you travel</h3>
        <p className="font-bold leading-relaxed">Carry out your litter. Respect local customs and quiet spaces. Ask before photographing people. Leave wildlife undisturbed.</p>
      </aside>
      <div>
        <h2 id="travel-tips-heading" className="text-2xl font-extrabold tracking-tight sm:text-3xl">{destination ? `Practical tips for ${destination}` : 'Find practical travel tips'}</h2>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-on-surface-variant">Find refill points, local food, transport and other useful advice from published diaries, sorted by destination A to Z.</p>
      </div>
      <div className="grid items-end gap-3 lg:grid-cols-[1fr_15rem_15rem]">
        <label className="block min-w-0 text-sm font-semibold">
          Search tips
          <span className="mt-1 flex items-center gap-3 rounded-md border border-outline-variant/70 bg-surface-container-lowest px-3 focus-within:ring-2 focus-within:ring-primary">
            <Search size={20} className="shrink-0 text-primary" aria-hidden="true" />
            <input
              type="search"
              className="min-w-0 flex-1 border-0 bg-transparent py-3 text-sm text-on-surface placeholder:text-on-surface-variant dark:placeholder:text-slate-300 focus:ring-0"
              placeholder={destination ? 'Refill, bus, local food…' : 'Refill, Goa, bus, local food…'}
              value={query}
              onChange={event => updateFilters({ q: event.target.value })}
            />
          </span>
        </label>
        <label className="block min-w-0 text-sm font-semibold">
          Tip category
          <select className="mt-1 block min-h-[46px] w-full rounded-md border-outline-variant/70 bg-surface-container-lowest text-sm text-on-surface" value={category} onChange={event => updateFilters({ category: event.target.value })}>
            <option value="">All categories</option>
            {tipCategories.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
            <option value="general">General advice</option>
          </select>
        </label>
        <DiscoverySort value={sort} onChange={sort=>updateFilters({sort})}/>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-outline-variant/40 pb-3">
        <p role="status" className="text-sm font-medium text-on-surface-variant">{online&&!current?'Searching tips...':current?.error||tips.length+' '+(tips.length===1?'tip':'tips')+' found'}</p>
        {(query || category) && <button type="button" className="rounded-sm text-sm font-semibold text-primary underline underline-offset-4" onClick={() => updateFilters({ q: '', category: '' })}>Clear filters</button>}
      </div>
      {tips.length ? (
        <ul className="divide-y divide-outline-variant/40">
          {tips.map(({ trip, pin },index) => (
            <li key={pin.id} className="grid gap-3 py-5 first:pt-0 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-start sm:gap-x-8">
              {trip.destination !== tips[index-1]?.trip.destination && <h3 className="col-span-full flex items-center gap-2 border-b border-outline-variant/50 pb-2 text-xl font-bold text-primary"><MapPin size={18}/>{trip.destination}</h3>}
              <div className="min-w-0 space-y-2">
                <p className="text-xs font-semibold text-primary">{tipCategoryLabel(pin.tipCategory)}</p>
                <h3 className="break-words text-lg font-extrabold leading-snug">{pin.title}</h3>
                <p className="travel-tip max-w-3xl whitespace-pre-wrap break-words text-base leading-relaxed text-on-surface">{pin.ethicalNote}</p>
                <p className="flex items-start gap-1.5 text-sm text-on-surface-variant"><MapPin size={15} className="mt-0.5 shrink-0" aria-hidden="true" /><span className="break-words">{[pin.locationName, trip.destination].filter(Boolean).join(' · ')}</span></p>
                <p className="break-words text-xs text-on-surface-variant">By {pin.sourceAuthor || trip.author}{pin.sourceAuthor && ` · Shared in ${trip.author}'s diary`}</p>
                <TipTrust pin={pin} />
                <TipFeedback pin={pin} own={trip.createdByUserId === userId} />
                {trip.createdByUserId !== userId && <TipReport pin={pin} />}
              </div>
              <div className="flex flex-wrap gap-x-4 sm:flex-col sm:items-end sm:gap-2">
                <Link to={`/trip/${trip.id}#pin-${pin.id}`} aria-label={`Read tip in diary: ${pin.title}`} className="inline-flex w-fit items-center gap-2 rounded-sm py-2 text-sm font-semibold text-primary underline-offset-4 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary">
                  Read tip in diary <ArrowRight size={16} aria-hidden="true" />
                </Link>
                <DirectionsLink pin={pin} destination={trip.destination} />
                <SavedEntryActions id={pin.id} />
              </div>
            </li>
          ))}
        </ul>
      ) : online&&(!current||current.error) ? null : (
        <div className="rounded-md bg-surface-container-low p-6">
          <h3 className="text-lg font-bold">{query || category ? 'No matching tips' : 'No travel tips published yet'}</h3>
          <p className="mt-2 text-sm text-on-surface-variant">{query || category ? 'Try a different search or choose another category.' : 'Useful advice will appear here when travellers publish their diaries.'}</p>
          {!(query || category) && <Link to="/explore" className="mt-3 inline-flex text-sm font-semibold text-primary underline underline-offset-4">Browse community diaries</Link>}
        </div>
      )}
      {online&&<div className="flex gap-2">{offset>0&&<button className="action" onClick={()=>setPage({key,offset:Math.max(0,offset-24)})}>Previous page</button>}{current?.more&&<button className="action" onClick={()=>setPage({key,offset:current.nextOffset})}>Next page</button>}</div>}
    </section>
  )
}
