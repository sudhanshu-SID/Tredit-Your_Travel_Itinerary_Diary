import DiscoverySort from '../../components/common/DiscoverySort'
import { useState,useEffect } from 'react'
import { useStore } from '../../store/useStore'
import DiscoveryEntry from '../../components/common/DiscoveryEntry'

export default function EntryResults({ query, contributor='', collection='' }) {
  const { loadDiscoveryData, accountVerified }=useStore()
  const online=accountVerified && navigator.onLine
  const [sort,setSort]=useState('helpful')
  const [type,setType]=useState('')
  const [offset,setOffset]=useState(0)
  const [result,setResult]=useState(null)
  const key=new URLSearchParams({q:query,type,sort,contributor,collection,offset:String(offset)}).toString()
  useEffect(()=>{
    if(!online)return
    const controller=new AbortController()
    const timer=setTimeout(()=>loadDiscoveryData('/discovery/entries?'+key,controller.signal).then(data=>{if(!controller.signal.aborted && data)setResult({key,...data})}).catch(error=>{if(!controller.signal.aborted)setResult({key,error:error.message})}),200)
    return ()=>{clearTimeout(timer);controller.abort()}
  },[online,key,loadDiscoveryData])
  return <section className="space-y-3" aria-label="Individual entries">
    {!collection && <>
    <h2 className="text-2xl font-extrabold">Places and diary entries</h2>
    <p className="text-sm text-on-surface-variant">Browse individual stops and notes from public diaries and the community map, sorted by destination A to Z. Save a place or add it to your plan without copying a whole trip.</p>
    </>}
    <div className="flex flex-wrap gap-4">
    {!collection && <label className="block text-sm font-semibold">Entry type<select className="mt-1 block w-full max-w-xs rounded-md" value={type} onChange={event=>{setType(event.target.value);setOffset(0)}}><option value="">All entry types</option>{['note','food','spot','stay','transport'].map(value=><option key={value} value={value} className="capitalize">{value}</option>)}</select></label>}
    <DiscoverySort value={sort} onChange={value=>{setSort(value);setOffset(0)}}/>
    </div>
    {!online ? <p>Connect to search individual public entries.</p> : result?.key!==key ? <p role="status">Searching entries…</p> : result.error ? <p role="alert">{result.error}</p> : <>
      <div className="divide-y divide-outline-variant/40">{result.entries.map((entry,index)=><div key={entry.id}>
        {entry.destination !== result.entries[index-1]?.destination && <h3 className="pt-4 text-xl font-bold text-primary">{entry.destination}</h3>}
        <DiscoveryEntry entry={entry}/>
      </div>)}</div>
      {!result.entries.length && <p>No public entries found.</p>}
      <div className="flex gap-2">{offset>0 && <button className="action" onClick={()=>setOffset(value=>Math.max(0,value-30))}>Previous</button>}{result.more && <button className="action" onClick={()=>setOffset(value=>value+30)}>Next page</button>}</div>
    </>}
  </section>
}
