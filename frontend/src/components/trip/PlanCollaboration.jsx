import { useConfirm } from '../common/confirmContext'
import { useEffect,useState } from 'react'
import { Link } from 'react-router-dom'
import { useStore } from '../../store/useStore'

export function PlanCollaborators({trip}){
  const {accountVerified,loadDiscoveryData,mutateDiscovery}=useStore()
  const online=accountVerified&&navigator.onLine
  const [recipient,setRecipient]=useState('')
  const [role,setRole]=useState('viewer')
  const [rows,setRows]=useState([])
  const [error,setError]=useState('')
  const [version,setVersion]=useState(0)
  const base='/trips/'+trip.id+'/collaborators'
  useEffect(()=>{
    if(!online)return
    const controller=new AbortController()
    loadDiscoveryData(base,controller.signal).then(data=>{if(!controller.signal.aborted&&Array.isArray(data))setRows(data)}).catch(error=>{if(!controller.signal.aborted)setError(error.message)})
    return ()=>controller.abort()
  },[online,base,version,loadDiscoveryData])
  async function update(id,role){
    try{await mutateDiscovery(base,'PUT',{recipient:id,role});setVersion(value=>value+1);setError('')}catch(error){setError(error.message)}
  }
  return <section className="space-y-3 border-t border-outline-variant/40 pt-4">
    <h2 className="text-xl font-bold">Plan together</h2>
    <p className="text-sm text-on-surface-variant">Invite a traveller to view your upcoming itinerary or edit its stops. Access ends when the trip starts.</p>
    <form className="grid gap-2 sm:grid-cols-[1fr_auto_auto] items-end" onSubmit={event=>{event.preventDefault();void update(recipient.trim(),role)}}>
      <label className="text-sm font-semibold">@username<input required maxLength={128} value={recipient} onChange={event=>setRecipient(event.target.value)} className="mt-1 block w-full rounded-md"/></label>
      <label className="text-sm font-semibold">Permission<select value={role} onChange={event=>setRole(event.target.value)} className="mt-1 block w-full rounded-md"><option value="viewer">Viewer</option><option value="editor">Editor</option></select></label>
      <button className="action" disabled={!online||!recipient.trim()}>Grant access</button>
    </form>
    {rows.map(row=><div key={row.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-outline-variant/40 py-2"><p className="text-sm font-semibold">{row.name} · {row.role}</p><div className="flex gap-2"><button className="action" disabled={!online} onClick={()=>update(row.id,row.role==='viewer'?'editor':'viewer')}>Make {row.role==='viewer'?'editor':'viewer'}</button><button className="action" disabled={!online} onClick={()=>update(row.id,null)}>Revoke</button></div></div>)}
    {error&&<p role="alert" className="text-sm text-secondary">{error}</p>}
  </section>
}

const newStop=()=>({id:crypto.randomUUID(),title:'',locationName:'',note:'',ethicalNote:'',type:'spot',tipCategory:'',day:1})
export function SharedPlan({trip}){
  const confirm = useConfirm()
  const {accountVerified,mutateDiscovery}=useStore()
  const online=accountVerified&&navigator.onLine
  const editable=trip.collaborationRole==='editor'
  const [draft,setDraft]=useState(null)
  const [operationId,setOperationId]=useState(()=>crypto.randomUUID())
  const [revision,setRevision]=useState(trip.revision)
  const [error,setError]=useState('')
  const [busy,setBusy]=useState(false)
  function edit(stop){
    setRevision(trip.revision);setOperationId(crypto.randomUUID());setDraft(stop?{...stop,existing:true}:newStop());setError('')
  }
  async function submit(kind,stop,fields){
    setBusy(true);setError('')
    try{
      await mutateDiscovery('/trips/'+trip.id+'/collaborative-edit','POST',{kind,stopId:stop.id,operationId:kind==='stop-delete'?crypto.randomUUID():operationId,expectedRevision:kind==='stop-delete'?trip.revision:revision,fields},true)
      setDraft(null)
    }catch(error){setError(error.message)}finally{setBusy(false)}
  }
  function patch(key,value){setDraft(current=>({...current,[key]:value}))}
  return <main className="page-shell space-y-4">
    <Link to="/profile?tab=shared-with-me" className="text-sm font-semibold text-primary underline">Shared with me</Link>
    <header><h1>{trip.title}</h1><p className="text-sm text-on-surface-variant mt-2">{trip.destination} · {trip.planDays} planned days · Shared by {trip.author}</p><p className="mt-2 font-semibold text-primary capitalize">{trip.collaborationRole} access</p></header>
    {editable&&<button className="action" disabled={!online||busy} onClick={()=>edit()}>Add planned stop</button>}
    {error&&<p className="text-sm text-secondary" role="alert">{error} <button className="action" onClick={()=>window.location.reload()}>Reload plan</button></p>}
    {draft&&<form aria-label="Shared plan stop" className="space-y-3 border border-outline-variant/40 rounded-md p-4" onSubmit={event=>{event.preventDefault();void submit(draft.existing?'stop-edit':'stop-add',draft,{...draft,day:Number(draft.day)})}}>
      <label className="block text-sm font-semibold">Stop name<input required maxLength={160} value={draft.title} onChange={event=>patch('title',event.target.value)} className="mt-1 block w-full rounded-md"/></label>
      <label className="block text-sm font-semibold">Place name<input maxLength={160} value={draft.locationName||''} onChange={event=>patch('locationName',event.target.value)} className="mt-1 block w-full rounded-md"/></label>
      <div className="grid grid-cols-2 gap-2"><label className="text-sm font-semibold">Day<input required type="number" min={1} max={trip.planDays} value={draft.day} onChange={event=>patch('day',event.target.value)} className="mt-1 block w-full rounded-md"/></label><label className="text-sm font-semibold">Category<select value={draft.type} onChange={event=>patch('type',event.target.value)} className="mt-1 block w-full rounded-md">{['note','food','spot','stay','transport'].map(type=><option key={type}>{type}</option>)}</select></label></div>
      <label className="block text-sm font-semibold">Notes<textarea value={draft.note||''} maxLength={4000} rows={3} onChange={event=>patch('note',event.target.value)} className="mt-1 block w-full rounded-md"/></label>
      <label className="block text-sm font-semibold">Practical advice<textarea value={draft.ethicalNote||''} maxLength={2000} rows={2} onChange={event=>patch('ethicalNote',event.target.value)} className="mt-1 block w-full rounded-md"/></label>
      <div className="flex gap-2"><button className="action" disabled={!online||busy}>Save stop</button><button type="button" className="action" onClick={()=>setDraft(null)}>Cancel</button></div>
    </form>}
    {trip.plannedStops.length?<ul className="divide-y divide-outline-variant/40">{trip.plannedStops.map(stop=><li key={stop.id} className="space-y-2 py-4"><p className="text-xs font-semibold text-primary">Day {stop.day} · {stop.type}</p><h3 className="font-bold">{stop.title}</h3>{stop.locationName&&<p className="text-sm">{stop.locationName}</p>}{stop.note&&<p className="text-sm whitespace-pre-wrap break-words">{stop.note}</p>}{stop.ethicalNote&&<p className="travel-tip text-sm">{stop.ethicalNote}</p>}{stop.sourceAuthor&&<p className="text-xs">From {stop.sourceAuthor}</p>}{stop.hasPhoto&&<img className="max-h-40 rounded-md" src={'/api/planned-stops/'+stop.id+'/photo'} alt={stop.title}/>}
      {editable&&<div className="flex gap-2"><button className="action" disabled={!online||busy} onClick={()=>edit(stop)}>Edit stop</button><button className="action" disabled={!online||busy} onClick={async()=>{if(await confirm({title:'Remove this planned stop?',description:'All collaborators will see this change.',confirmLabel:'Remove stop',danger:true}))void submit('stop-delete',stop,{})}}>Remove stop</button></div>}</li>)}</ul>:<p>No planned stops yet.</p>}
  </main>
}
