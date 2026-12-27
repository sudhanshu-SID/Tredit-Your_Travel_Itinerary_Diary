import { useConfirm } from '../../components/common/confirmContext'
import { useState,useEffect,useCallback,useRef } from 'react'
import { MapPin } from 'lucide-react'
import { useStore } from '../../store/useStore'
import CommunityMapCanvas from '../../components/map/CommunityMapCanvas'
import { validCoordinate } from '../../utils/routeGeometry'

const blank=()=>({id:crypto.randomUUID(),city:'',region:'',country:'',lat:null,lng:null,visitedOn:''})
export default function PersonalTravelMap() {
  const confirm = useConfirm()
  const {loadDiscoveryData,reviewAction,accountVerified}=useStore()
  const online=accountVerified&&navigator.onLine
  const [result,setResult]=useState(null)
  const [error,setError]=useState('')
  const [version,setVersion]=useState(0)
  const [draft,setDraft]=useState(null)
  const [center,setCenter]=useState(null)
  const [picked,setPicked]=useState(false)
  const [search,setSearch]=useState('')
  const [places,setPlaces]=useState([])
  const [busy,setBusy]=useState(false)
  const [selected,setSelected]=useState(null)
  const mapRef=useRef(null)
  const ignoreViewport=useCallback(()=>{},[])
  const refresh=()=>setVersion(value=>value+1)
  useEffect(()=>{
    if(!online)return
    const controller=new AbortController()
    loadDiscoveryData('/me/visits',controller.signal).then(data=>{if(!controller.signal.aborted&&data)setResult(data)}).catch(error=>{if(!controller.signal.aborted)setError(error.message)})
    return ()=>controller.abort()
  },[online,loadDiscoveryData,version])
  const records=result?[...result.recorded.map(item=>({...item,source:'Diary'})),...result.manual.map(item=>({...item,source:'Added visit'}))]:[]
  const clusters=records.filter(item=>validCoordinate(item.lat,item.lng)).map(item=>({...item,spotId:item.id,count:1,title:item.city||item.name||item.region||item.country}))
  const count=key=>new Set(records.map(item=>item[key]?.trim().toLowerCase()).filter(Boolean)).size
  function selectPoint(id) {const item=records.find(item=>item.id===id);if(item){setSelected(item);if(validCoordinate(item.lat,item.lng))setCenter({lat:item.lat,lng:item.lng,zoom:12})}}
  async function find() {
    try{setPlaces(await loadDiscoveryData('/catalog?'+new URLSearchParams({q:search.trim()}))||[])}catch(error){setError(error.message)}
  }
  function choose(place) {
    setDraft(current=>({...current,city:['city','town','village'].includes(place.kind)?place.name:'',region:place.region,country:place.country,lat:place.lat,lng:place.lng}))
    setCenter({lat:place.lat,lng:place.lng,zoom:place.zoom})
    setPlaces([])
  }
  function patch(key,value){setDraft(current=>({...current,[key]:value}))}
  async function save(event) {
    event.preventDefault();setBusy(true)
    try{if(await reviewAction('/me/visits/'+draft.id,'PUT',draft,'Private visit saved.')){setDraft(null);setPicked(false);setSelected(null);refresh()}}finally{setBusy(false)}
  }
  if(!online)return <p>Connect to open your private travel map. Your diary itself is still available offline.</p>
  return <section className="space-y-4">
    <div className="flex flex-wrap justify-between gap-3"><div><h2>Your personal travel map</h2><p className="text-sm text-on-surface-variant mt-1">A private record of places from your diaries and visits you add.</p></div><button className="action" onClick={()=>setDraft(blank())}>Add a visit</button></div>
    {error&&<p role="alert" className="text-sm text-secondary">{error} <button className="action" onClick={()=>{setError('');refresh()}}>Retry</button></p>}
    <div className="grid grid-cols-3 gap-3 border-y border-outline-variant/40 py-4">{[['Cities & towns','city'],['States & regions','region'],['Countries','country']].map(([label,key])=><div key={key}><p className="text-2xl font-extrabold text-primary">{count(key)}</p><p className="text-xs">{label}</p></div>)}</div>
    {draft&&<form onSubmit={save} className="space-y-3 rounded-md border border-outline-variant/40 p-4" aria-label="Private visit">
      <h3 className="font-bold">Record a visited place</h3>
      <div className="flex items-end gap-2"><label className="min-w-0 flex-1 text-sm font-semibold">Find in catalog<input value={search} onChange={event=>setSearch(event.target.value)} className="mt-1 block w-full rounded-md" placeholder="Jaipur"/></label><button type="button" className="action" onClick={find}>Find</button></div>
      {places.map(place=><button type="button" key={place.slug} className="action mr-2" onClick={()=>choose(place)}>{place.name}, {place.country}</button>)}
      <div className="grid gap-3 sm:grid-cols-3">{[['city','City or town'],['region','State or region'],['country','Country']].map(([key,label])=><label key={key} className="text-sm font-semibold">{label}<input required={key==='country'} maxLength={120} value={draft[key]} onChange={event=>patch(key,event.target.value)} className="mt-1 block w-full rounded-md"/></label>)}</div>
      <label className="block text-sm font-semibold">Date visited (optional)<input type="date" value={draft.visitedOn||''} onChange={event=>patch('visitedOn',event.target.value)} className="mt-1 block w-full rounded-md"/></label>
      <div className="flex flex-wrap gap-2 items-center"><button type="button" className="action" onClick={()=>{setPicked(true);mapRef.current?.scrollIntoView({block:'nearest'})}}>Choose on map</button>{validCoordinate(draft.lat,draft.lng)&&<span className="text-xs">{draft.lat.toFixed(4)}, {draft.lng.toFixed(4)}</span>}</div>
      <div className="grid grid-cols-2 gap-2">{[['lat','Latitude',90],['lng','Longitude',180]].map(([key,label,max])=><label key={key} className="text-xs font-semibold">{label}<input type="number" min={-max} max={max} step="any" value={draft[key]??''} onChange={event=>patch(key,event.target.value===''?null:Number(event.target.value))} className="mt-1 block w-full rounded-md"/></label>)}</div>
      <div className="flex gap-2"><button className="action" disabled={busy||!draft.country.trim()||(draft.lat!==null||draft.lng!==null)&&!validCoordinate(draft.lat,draft.lng)}>Save visit</button><button type="button" className="action" onClick={()=>{setDraft(null);setPicked(false)}}>Cancel</button></div>
    </form>}
    <div ref={mapRef}>
    <CommunityMapCanvas privateMap clusters={clusters} center={center} picked={draft} selectedId={selected?.id} onViewport={ignoreViewport} onSelect={selectPoint} onCluster={()=>{}} picking={picked} onPick={point=>{setDraft(current=>({...current,lat:point.lat,lng:point.lng}));setPicked(false)}}/>
    </div>
    {selected&&<div className="rounded-md bg-primary/5 p-3"><p className="font-semibold">{[...new Set([selected.city||selected.name,selected.region,selected.country].filter(Boolean))].join(', ')}</p><p className="text-xs">{selected.source}</p></div>}
    <h3 className="font-bold">Visited places</h3>
    {!result?<p role="status">Loading visits...</p>:!records.length?<p className="text-sm">Your visits will appear here as you record journeys or add places yourself.</p>:<ul className="divide-y divide-outline-variant/40">{records.map(item=><li key={item.id} className="flex flex-wrap items-center justify-between gap-2 py-3"><button className="flex items-start gap-2 text-left text-sm font-semibold text-primary" onClick={()=>selectPoint(item.id)}><MapPin size={16}/>{[...new Set([item.city||item.name,item.region,item.country].filter(Boolean))].join(', ')}</button><span className="text-xs text-on-surface-variant">{item.source}</span>{item.source==='Added visit'&&<div className="flex gap-2"><button className="action" onClick={()=>setDraft(item)}>Edit</button><button className="action" onClick={async()=>{if(await confirm({title:'Remove this private visit?',description:'This manually added visit will be removed from your map.',confirmLabel:'Remove visit',danger:true})&&await reviewAction('/me/visits/'+item.id,'DELETE',{},'Visit removed.'))refresh()}}>Remove</button></div>}</li>)}</ul>}
    {result?.unmapped.length>0&&<p className="text-sm text-on-surface-variant">Locations awaiting a map entry: {result.unmapped.map(item=>item.destination).join(', ')}. Add a visit to record their country and region.</p>}
  </section>
}
