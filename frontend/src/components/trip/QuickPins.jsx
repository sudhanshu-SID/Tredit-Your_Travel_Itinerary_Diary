import { useEffect, useState, lazy, Suspense } from 'react'
import { LocateFixed, MapPin } from 'lucide-react'
import { useStore } from '../../store/useStore'
import { listEditors, writeEditor } from '../../store/offlineStorage'
import { locationErrorMessage } from '../../utils/routeTracking'
import AddPinSheet from './AddPinSheet'

const LocationPicker=lazy(()=>import('../map/LocationPicker'))

export default function QuickPins({trip}) {
  const owner=useStore(s=>s.user.id)
  const prefix=trip.id+':quick:'
  const [rows,setRows]=useState([])
  const [active,setActive]=useState(null)
  const [note,setNote]=useState('')
  const [busy,setBusy]=useState(false)
  const [picking,setPicking]=useState(false)
  const [message,setMessage]=useState('')
  const [version,setVersion]=useState(0)
  useEffect(()=>{
    let live=true
    listEditors(owner,prefix).then(items=>{
      if(live)setRows(items.sort((a,b)=>b.draft.createdAt-a.draft.createdAt))
    }).catch(()=>{if(live)setMessage('Could not open drafts on this device.')})
    return ()=>{live=false}
  },[owner,prefix,version])

  async function save(location) {
    setBusy(true)
    const clientId=crypto.randomUUID()
    const draft={clientId,createdAt:Date.now(),day:trip.currentDay,type:'spot',location,
      title:'',note:note.trim(),locationName:'',photo:null,removeExisting:false,shareDirections:false}
    try {
      await writeEditor(owner,prefix+clientId,draft)
      setVersion(v=>v+1)
      setNote('')
      setPicking(false)
      setMessage('Pin saved privately on this device.')
    } catch {setMessage('Could not save this pin. Check available storage.')}
    finally {setBusy(false)}
  }
  function locate(){
    setBusy(true)
    setMessage('')
    const fail=error=>{setBusy(false);setMessage(locationErrorMessage(error)+' Choose a point on the map instead.')}
    if(!navigator.geolocation)return fail()
    navigator.geolocation.getCurrentPosition(({coords})=>save({
      lat:coords.latitude,lng:coords.longitude,accuracy:coords.accuracy,source:'gps'
    }),fail,{enableHighAccuracy:true,timeout:12000,maximumAge:5000})
  }
  if(trip.status!=='active'&&!rows.length&&!message)return null
  return <section aria-label="Diary pin drafts" className="journal-panel mx-4 my-3 p-4 md:mx-6">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div><h2 className="text-lg font-bold">Pin drafts ({rows.length})</h2>
      <p className="text-sm text-on-surface-variant">Private on this device. Add details later, even after the trip.</p></div>
      {trip.status==='active' && <div className="flex w-full flex-wrap items-end gap-2">
        <label className="min-w-0 grow basis-full text-sm font-semibold sm:basis-56">
          Quick note (optional)
          <input value={note} disabled={busy} maxLength={4000} onChange={event=>setNote(event.target.value)}
            placeholder="Why save this spot?" className="mt-1 block min-h-11 w-full rounded-lg font-normal"/>
        </label>
        <button className="action action-primary gap-2" disabled={busy} onClick={locate}><LocateFixed size={17}/>{busy?'Saving location...':'Pin my location'}</button>
        <button className="action gap-2" disabled={busy} onClick={()=>setPicking(!picking)}><MapPin size={17}/>Pin on map</button>
      </div>}
    </div>
    {message&&<p className="mt-2 text-sm" role="status">{message}</p>}
    {picking&&!busy&&<Suspense fallback={<p>Opening map...</p>}><LocationPicker samples={trip.routeSamples || []} onConfirm={save} onCancel={()=>setPicking(false)}/></Suspense>}
    <ol className="max-h-52 divide-y divide-outline-variant/40 overflow-y-auto">
      {rows.map(({key,draft})=><li key={key} className="flex flex-wrap items-center justify-between gap-2 py-2">
        <div className="min-w-0 text-sm"><strong className="block break-words">Day {Math.min(draft.day,trip.currentDay)} / {draft.title || draft.locationName || 'Quick pin'}</strong>
          {draft.note && <p className="my-1 line-clamp-2 whitespace-pre-wrap break-words">{draft.note}</p>}
          {new Date(draft.createdAt).toLocaleString('en-IN',{dateStyle:'medium',timeStyle:'short'})}
          {draft.location && <span className="block text-xs">{draft.location.lat.toFixed(5)}, {draft.location.lng.toFixed(5)} {draft.location.accuracy ? ' (within '+Math.round(draft.location.accuracy)+' m)' : ''}</span>}
        </div>
        <button className="action" onClick={()=>setActive(draft)}>Finish pin</button>
      </li>)}
    </ol>
    {active&&<AddPinSheet isOpen tripId={trip.id} quick={active} currentDay={Math.min(active.day,trip.currentDay)} onClose={()=>{setActive(null);setVersion(v=>v+1)}}/>}
  </section>
}
