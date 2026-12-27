import { useEffect,useState } from 'react'
import { useStore } from '../../store/useStore'

export default function DiaryLinks({trip}) {
  const {accountVerified,loadDiscoveryData,mutateDiscovery}=useStore()
  const [recipient,setRecipient]=useState('')
  const [links,setLinks]=useState([])
  const [generated,setGenerated]=useState('')
  const [error,setError]=useState('')
  const [busy,setBusy]=useState(false)
  const [version,setVersion]=useState(0)
  const online=accountVerified&&navigator.onLine
  const refresh=()=>setVersion(value=>value+1)
  const base='/trips/'+trip.id+'/links'
  useEffect(()=>{
    if(!online||trip.visibility==='published')return
    const controller=new AbortController()
    loadDiscoveryData(base,controller.signal).then(data=>{if(!controller.signal.aborted&&Array.isArray(data))setLinks(data)}).catch(error=>{if(!controller.signal.aborted)setError(error.message)})
    return ()=>controller.abort()
  },[online,base,trip.visibility,loadDiscoveryData,version])
  async function copy(url) {
    setGenerated(url)
    try{await navigator.clipboard.writeText(url);useStore.setState({notice:'Diary link copied.'})}catch{useStore.setState({notice:'Select and copy the link below.'})}
  }
  async function create(event){
    event.preventDefault();setBusy(true);setError('')
    try{
      const result=await mutateDiscovery(base,'POST',{recipient:recipient.trim()})
      await copy(location.origin+'/share/'+result.token)
      refresh()
    }catch(error){setError(error.message)}finally{setBusy(false)}
  }
  if(trip.status!=='archived')return null
  return <section className="space-y-3">
    <h3 className="font-bold">Shareable diary link</h3>
    {trip.visibility==='published'?<><button className="action" onClick={()=>copy(location.origin+'/trip/'+trip.id)}>Copy public diary link</button><p className="text-xs text-on-surface-variant">Making the diary private removes public access.</p></>:<>
      <details><summary className="cursor-pointer font-semibold text-sm text-primary">Create or manage private links</summary><p className="mt-2 text-sm text-on-surface-variant">Create a private link for a specific @username. It expires after seven days. Creating a new link replaces that traveller's previous link.</p>
      <form onSubmit={create} className="flex flex-wrap items-end gap-2"><label className="min-w-0 flex-1 text-sm font-semibold">Recipient @username<input required maxLength={128} className="mt-1 block w-full rounded-md" value={recipient} onChange={event=>setRecipient(event.target.value)}/></label><button className="action" disabled={!online||busy||!recipient.trim()}>Create private link</button></form>
      {links.map(link=><div key={link.id} className="flex flex-wrap justify-between items-center gap-2 border-b border-outline-variant/40 py-2"><p className="text-sm"><strong>{link.name}</strong> · {link.redeemedAt?'Opened':'Waiting to open'} · Expires {new Date(link.expiresAt).toLocaleDateString()}</p><button className="action" disabled={!online||busy} onClick={async()=>{try{await mutateDiscovery(base+'/'+link.id,'DELETE',{});setGenerated('');refresh()}catch(error){setError(error.message)}}}>Revoke link</button></div>)}
    </details></>}
    {generated&&<input readOnly aria-label="Diary share URL" className="block w-full rounded-md text-sm" value={generated} onFocus={event=>event.target.select()}/>}
    {error&&<p role="alert" className="text-sm text-secondary">{error}</p>}
  </section>
}
