import { useEffect,useState } from 'react'
import { useStore } from '../../store/useStore'

function UserReport({row,onSaved}){
  const {reviewAction}=useStore()
  const [note,setNote]=useState('')
  const [busy,setBusy]=useState(false)
  return <article className="space-y-2 border-b border-outline-variant/40 py-4">
    <h4 className="font-bold">{row.subject} · {row.reason}</h4>
    <p className="text-sm whitespace-pre-wrap break-words">{row.details}</p>
    <form onSubmit={async event=>{event.preventDefault();setBusy(true);try{if(await reviewAction('/moderation/travellers/'+row.id,'PUT',{note},'Traveller report reviewed.'))onSaved()}finally{setBusy(false)}}}>
      <label className="block text-sm font-semibold">Review notes<textarea required maxLength={1000} rows={3} value={note} onChange={event=>setNote(event.target.value)} className="mt-1 block w-full rounded-md"/></label><button className="action mt-2" disabled={busy||!note.trim()}>Close traveller report</button>
    </form>
  </article>
}
export default function TravellerReview(){
  const {loadDiscoveryData}=useStore()
  const [opened,setOpened]=useState(false)
  const [rows,setRows]=useState(null)
  const [summary,setSummary]=useState(null)
  const [error,setError]=useState('')
  const [version,setVersion]=useState(0)
  useEffect(()=>{
    if(!opened)return
    const controller=new AbortController()
    Promise.all([loadDiscoveryData('/moderation/travellers',controller.signal),loadDiscoveryData('/moderation/interaction-feedback',controller.signal)]).then(([reports,feedback])=>{if(!controller.signal.aborted){setRows(reports);setSummary(feedback)}}).catch(error=>{if(!controller.signal.aborted)setError(error.message)})
    return ()=>controller.abort()
  },[opened,version,loadDiscoveryData])
  return <details className="border-t border-outline-variant/40 pt-4" onToggle={event=>setOpened(event.currentTarget.open)}>
    <summary className="cursor-pointer text-lg font-bold">Traveller reports and beta feedback</summary>
    {error&&<p role="alert">{error}</p>}
    {opened&&<div className="mt-3 space-y-4"><h3 className="font-bold">Traveller reports</h3>{rows?.length?rows.map(row=><UserReport key={row.id} row={row} onSaved={()=>setVersion(value=>value+1)}/>):<p className="text-sm text-on-surface-variant">{rows?'No pending traveller reports.':'Loading reports...'}</p>}
      {summary&&<section className="space-y-2"><h3 className="font-bold">Beta interaction preferences</h3><p className="text-sm">{summary.responses} responses</p><ul className="text-sm space-y-1"><li>Diary comments: {summary.comments}</li><li>Contributor questions: {summary.questions}</li><li>Replies: {summary.replies}</li><li>Immediate notifications: {summary.immediate}</li><li>Digest: {summary.digest}</li><li>No notifications: {summary.none}</li></ul>{summary.notes?.length>0&&<><h4 className="font-semibold text-sm">Recent feedback</h4><ul className="space-y-2 text-sm">{summary.notes.map((note,index)=><li key={index} className="whitespace-pre-wrap break-words">{note}</li>)}</ul></>}</section>}
    </div>}
  </details>
}
