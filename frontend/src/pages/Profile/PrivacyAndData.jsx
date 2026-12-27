import { useConfirm } from '../../components/common/confirmContext'
import { useEffect,useState } from 'react'
import { useStore } from '../../store/useStore'
import { useAuthActions } from '../../components/layout/authActions'

function Feedback() {
  const {loadDiscoveryData,reviewAction}=useStore()
  const [draft,setDraft]=useState({comments:false,questions:false,replies:false,notifications:'digest',feedback:''})
  const [busy,setBusy]=useState(false)
  useEffect(()=>{
    const controller=new AbortController()
    loadDiscoveryData('/me/interaction-feedback',controller.signal).then(data=>{if(!controller.signal.aborted&&data)setDraft(data)}).catch(()=>{})
    return ()=>controller.abort()
  },[loadDiscoveryData])
  const edit=(key,value)=>setDraft(current=>({...current,[key]:value}))
  return <form className="space-y-3" onSubmit={async event=>{event.preventDefault();setBusy(true);try{await reviewAction('/me/interaction-feedback','PUT',draft,'Thank you for your feedback.')}finally{setBusy(false)}}}>
    <h3 className="font-bold">Help shape community interactions</h3><p className="text-sm text-on-surface-variant">Tell us what you would use in the beta. Moderators review these answers to decide which interaction features to introduce.</p>
    {[['comments','Comments on published diaries'],['questions','Questions for contributors'],['replies','Replies to questions or comments']].map(([key,label])=><label key={key} className="flex gap-2 items-center text-sm"><input type="checkbox" checked={draft[key]} onChange={event=>edit(key,event.target.checked)}/>{label}</label>)}
    <label className="block text-sm font-semibold">Preferred notification frequency<select value={draft.notifications} onChange={event=>edit('notifications',event.target.value)} className="mt-1 block w-full rounded-md"><option value="immediate">As activity happens</option><option value="digest">A short digest</option><option value="none">No notifications</option></select></label>
    <label className="block text-sm font-semibold">Other feedback (optional)<textarea rows={3} maxLength={1000} value={draft.feedback} onChange={event=>edit('feedback',event.target.value)} className="mt-1 block w-full rounded-md"/></label>
    <button className="action" disabled={busy}>Send feedback</button>
  </form>
}

export default function PrivacyAndData() {
  const confirm = useConfirm()
  const {accountVerified,loadDiscoveryData,reviewAction,exportDraft}=useStore()
  const {deleteAccount}=useAuthActions()
  const online=accountVerified&&navigator.onLine
  const [blocked,setBlocked]=useState([])
  const [reports,setReports]=useState([])
  const [blockId,setBlockId]=useState('')
  const [version,setVersion]=useState(0)
  const [confirmation,setConfirmation]=useState('')
  const [error,setError]=useState('')
  const [busy,setBusy]=useState(false)
  const [exported,setExported]=useState(null)
  const refresh=()=>setVersion(value=>value+1)
  useEffect(()=>{
    if(!online)return
    const controller=new AbortController()
    loadDiscoveryData('/me/traveller-reports',controller.signal).then(data=>{if(!controller.signal.aborted&&Array.isArray(data))setReports(data)}).catch(()=>{})
    loadDiscoveryData('/me/blocks',controller.signal).then(data=>{if(!controller.signal.aborted&&data)setBlocked(data)}).catch(error=>{if(!controller.signal.aborted)setError(error.message)})
    return ()=>controller.abort()
  },[online,loadDiscoveryData,version])
  async function exportRecords() {
    setBusy(true)
    try {
      const data=await loadDiscoveryData('/me/export')
      if(!data)throw new Error('Connect to export records.')
      const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}))
      const link=document.createElement('a');link.href=url;link.download='tredit-records.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000)
      setExported(data)
    }catch(error){setError(error.message)}finally{setBusy(false)}
  }
  return <section className="space-y-6">
    <h2>Privacy and data</h2>
    {error&&<p role="alert" className="text-sm text-secondary">{error}</p>}
    <section className="space-y-3 border-b border-outline-variant/40 pb-5">
      <h3 className="font-bold">Blocked travellers</h3>
      <p className="text-sm text-on-surface-variant">Blocking removes shared access and follows in both directions. Unblocking allows new interactions.</p>
      <form className="flex items-end gap-2" onSubmit={async event=>{event.preventDefault();if(await confirm({title:'Block this traveller?',description:'Shared access and interactions will be revoked.',confirmLabel:'Block traveller',danger:true})&&await reviewAction('/travellers/'+encodeURIComponent(blockId.trim())+'/block','PUT',{enabled:true},'Traveller blocked.',true)){setBlockId('');refresh()}}}>
        <label className="text-sm font-semibold flex-1 min-w-0">@username<input required maxLength={128} className="mt-1 block w-full rounded-md" value={blockId} onChange={event=>setBlockId(event.target.value)}/></label><button className="action" disabled={!online||!blockId.trim()}>Block</button>
      </form>
      {online&&blocked.map(item=><div key={item.id} className="flex items-center justify-between gap-2"><span>{item.name}</span><button className="action" onClick={async()=>{if(await reviewAction('/travellers/'+encodeURIComponent(item.id)+'/block','PUT',{enabled:false},'Traveller unblocked.',true))refresh()}}>Unblock</button></div>)}
      {reports.length>0&&<div className="space-y-2 mt-4"><h3 className="font-bold">Your traveller reports</h3>{reports.map(report=><p key={report.id} className="text-sm">{report.subject} - {report.reason} - {report.status}</p>)}</div>}
    </section>
    <section className="space-y-3 border-b border-outline-variant/40 pb-5">
      <h3 className="font-bold">Download your records</h3><p className="text-sm text-on-surface-variant">Export your saved server records as JSON and download your local drafts separately. Download your attached photos before deleting your account.</p>
      <div className="flex flex-wrap gap-2"><button className="action" disabled={!online||busy} onClick={exportRecords}>Export records</button><button className="action" onClick={()=>void exportDraft()}>Download local drafts</button></div>
      {exported&&<details><summary className="cursor-pointer font-semibold text-sm text-primary">Download attached photos</summary><ul className="mt-2 space-y-2">{[...exported.pins,...exported.plannedStops].filter(item=>item.photoDownload).map(item=><li key={item.id}><a className="text-sm text-primary underline" href={item.photoDownload} download={item.id+'.jpg'}>{item.entry.title||'Photo'}</a></li>)}</ul></details>}
    </section>
    {online&&<section className="border-b border-outline-variant/40 pb-5"><Feedback/></section>}
    <section className="space-y-3"><h3 className="font-bold">Delete account</h3><p className="text-sm text-on-surface-variant">This permanently removes your Tredit account, diaries, map visits, saved entries and associated records. Your current device's drafts are erased. Identity and stored-photo cleanup finish in the background.</p>
      {deleteAccount?<form className="space-y-3" onSubmit={async event=>{event.preventDefault();setBusy(true);try{await deleteAccount(confirmation)}catch(error){setError(error.message)}finally{setBusy(false)}}}><label className="block text-sm font-semibold">Type DELETE MY ACCOUNT<input className="mt-1 block w-full rounded-md" value={confirmation} onChange={event=>setConfirmation(event.target.value)}/></label><button className="action text-secondary" disabled={!online||busy||confirmation!=='DELETE MY ACCOUNT'}>Permanently delete account</button></form>:<p className="text-sm">Sign in online to request account deletion.</p>}
    </section>
  </section>
}
