import { useState, useEffect } from 'react'
import { useStore } from '../../store/useStore'
import DiscoveryEntry from '../../components/common/DiscoveryEntry'

export default function SavedPlaces() {
  const { loadDiscoveryData, accountVerified, toggleSavedEntry, refreshSavedEntries } = useStore()
  const [result,setResult] = useState(null)
  const [version,setVersion] = useState(0)
  const [offset,setOffset] = useState(0)
  const online=accountVerified && navigator.onLine
  const refresh=()=>setVersion(value=>value+1)
  useEffect(()=>{
    if (!online) return
    const controller = new AbortController()
    loadDiscoveryData('/discovery/saved?offset='+offset,controller.signal).then(data=>{if(!controller.signal.aborted && data)setResult(data)}).catch(error=>{if(!controller.signal.aborted)setResult({error:error.message})})
    return ()=>controller.abort()
  },[online,loadDiscoveryData,version,offset])
  useEffect(()=>{if(online)void refreshSavedEntries().catch(()=>{})},[online,refreshSavedEntries])
  return <section className="space-y-3">
    <h2>Saved places and tips</h2>
    <p className="text-sm text-on-surface-variant">Keep useful individual entries and add them to an upcoming plan.</p>
    {!online ? <p>Connect to open your saved places.</p> : !result ? <p role="status">Loading saved entries…</p> : result.error ? <p role="alert">{result.error} <button className="action" onClick={refresh}>Retry</button></p> : <>
      <div className="divide-y divide-outline-variant/40">{result.entries.map(entry=><DiscoveryEntry key={entry.id} entry={entry} onChange={refresh} />)}</div>
      {result.unavailable.map(entry=><div key={entry.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-outline-variant/40 py-3"><p className="text-sm">This saved entry is no longer public.</p><button className="action" onClick={async()=>{if(await toggleSavedEntry(entry.id,false))refresh()}}>Remove</button></div>)}
      <div className="flex gap-2">{offset>0 && <button className="action" onClick={()=>setOffset(value=>Math.max(0,value-30))}>Previous</button>}{result.more && <button className="action" onClick={()=>setOffset(value=>value+30)}>Next page</button>}</div>
      {!result.entries.length && !result.unavailable.length && <p>No saved entries yet. Save a place or tip in Explore or the Community map.</p>}
    </>}
  </section>
}
