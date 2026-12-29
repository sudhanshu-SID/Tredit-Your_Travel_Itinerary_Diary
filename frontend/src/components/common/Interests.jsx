import { useState } from 'react'
import { useStore } from '../../store/useStore'

const choices=['Trekking','Photography','Local food','Cafés','Culture','Nature','Shared rides','Slow travel','Volunteering','Backpacking']

export default function Interests({value,onChange,options=choices,max=12}) {
  return <div className="flex flex-wrap gap-2" role="group" aria-label="Choose interests">
    {options.map(tag=>{
      const selected=value.some(item=>item.toLowerCase()===tag.toLowerCase())
      return <button key={tag} type="button" className="action !rounded-full" aria-pressed={selected}
        disabled={!selected&&value.length>=max}
        onClick={()=>onChange(selected?value.filter(item=>item.toLowerCase()!==tag.toLowerCase()):[...value,tag])}>{tag}</button>
    })}
  </div>
}

export function WelcomeInterests(){
  const [tags,setTags]=useState([])
  const [status,setStatus]=useState('')
  const mutate=useStore(s=>s.mutateDiscovery)
  async function save(){
    setStatus('Saving…')
    try {
      await mutate('/companions/interests','PUT',{interests:tags})
      setStatus('Saved')
    } catch(error){setStatus(error.message)}
  }
  return <details className="py-3">
    <summary className="font-bold cursor-pointer">What do you love about travel? (optional)</summary>
    <p className="text-sm my-3">Your interests stay private until you share them. Change them in Profile → About anytime.</p>
    {status==='Saved'?<p role="status">Interests saved.</p>:<>
      <Interests value={tags} onChange={setTags}/>
      <button className="action action-primary mt-3" disabled={!tags.length||status==='Saving…'} onClick={save}>Save interests</button>
      <p role="status">{status}</p>
    </>}
  </details>
}
