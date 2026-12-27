import { useConfirm } from './confirmContext'
import { useState } from 'react'
import { useStore } from '../../store/useStore'

export default function TravellerSafetyActions({ id, name, onBlocked }) {
  const confirm=useConfirm()
  const {user,accountVerified,reviewAction}=useStore()
  const [report,setReport]=useState(false)
  const [reason,setReason]=useState('harassment')
  const [details,setDetails]=useState('')
  const [busy,setBusy]=useState(false)
  if(id===user.id)return null
  const online=accountVerified&&navigator.onLine
  async function submit(event) {
    event.preventDefault();setBusy(true)
    try{if(await reviewAction('/travellers/'+encodeURIComponent(id)+'/report','POST',{reason,details},'Traveller report submitted for review.'))setReport(false)}finally{setBusy(false)}
  }
  return <div className="space-y-3">
    <details open={report||undefined}><summary className="cursor-pointer text-sm font-semibold text-primary">Traveller safety</summary><div className="mt-3 flex flex-wrap gap-2">
      <button className="action" disabled={!online||busy} onClick={()=>setReport(value=>!value)}>Report traveller</button>
      <button className="action text-secondary" disabled={!online||busy} onClick={async()=>{
        if(!await confirm({title:'Block '+name+'?',description:'Shared access and interactions will be revoked.',confirmLabel:'Block traveller',danger:true}))return
        setBusy(true)
        try{if(await reviewAction('/travellers/'+encodeURIComponent(id)+'/block','PUT',{enabled:true},'Traveller blocked.',true))onBlocked?.()}finally{setBusy(false)}
      }}>Block traveller</button>
    </div>
    {report&&<form onSubmit={submit} className="mt-3 space-y-3" aria-label="Report traveller">
      <label className="block text-sm font-semibold">Reason<select className="mt-1 block w-full rounded-md" value={reason} onChange={event=>setReason(event.target.value)}>{['harassment','spam','impersonation','safety','other'].map(item=><option key={item} value={item}>{item}</option>)}</select></label>
      <label className="block text-sm font-semibold">What happened?<textarea required maxLength={1500} rows={3} value={details} onChange={event=>setDetails(event.target.value)} className="mt-1 block w-full rounded-md"/></label>
      <button className="action" disabled={busy||!details.trim()}>Submit traveller report</button>
    </form>}</details>
  </div>
}
