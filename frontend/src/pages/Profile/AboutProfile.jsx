import Interests from '../../components/common/Interests'
import { useState,useEffect } from 'react'
import { Link } from 'react-router-dom'
import { useStore } from '../../store/useStore'

const options=[
  ['isPublic','Allow signed-in travellers to open my profile'],
  ['showStats','Share my contribution statistics'],
  ['showFollowers','Share my follower list'],
  ['showFollowing','Share who I follow'],
  ['showPreferences','Share my travel preferences'],
]

export function Connections({ profile }) {
  return <div className="grid gap-4 sm:grid-cols-2">
    {[['Followers',profile.followers],['Following',profile.following]].filter(([,rows])=>Array.isArray(rows)).map(([title,rows])=><section key={title} className="space-y-2">
      <h3 className="font-bold">{title} ({rows.length}{rows.length===100?'+':''})</h3>
      {rows.length?<ul className="divide-y divide-outline-variant/40">{rows.map(person=><li key={person.id} className="py-2 text-sm">{person.public?<Link className="font-semibold text-primary underline" to={'/traveller/'+encodeURIComponent(person.handle?'@'+person.handle:person.id)}>{person.name} {person.handle && '@'+person.handle}</Link>:person.name}</li>)}</ul>:<p className="text-sm text-on-surface-variant">No travellers here yet.</p>}
    </section>)}
  </div>
}

export default function AboutProfile({onSaved}) {
  const { loadDiscoveryData,reviewAction,accountVerified,user }=useStore()
  const online=accountVerified&&navigator.onLine
  const [data,setData]=useState(null)
  const [draft,setDraft]=useState(null)
  const [error,setError]=useState('')
  const [busy,setBusy]=useState(false)
  useEffect(()=>{
    if(!online)return
    const controller=new AbortController()
    loadDiscoveryData('/me/profile',controller.signal).then(profile=>{if(!controller.signal.aborted&&profile){setData(profile);setDraft({...profile,interests:profile.interests.join(', ')})}}).catch(error=>{if(!controller.signal.aborted)setError(error.message)})
    return ()=>controller.abort()
  },[online,loadDiscoveryData])
  async function save(event) {
    event.preventDefault()
    setBusy(true)
    const interests=draft.interests.split(',').map(value=>value.trim()).filter(Boolean)
    try {
      const next={...draft,interests,id:user.id}
      if(next.handle)next.handle=next.handle.trim().replace(/^@/,'').toLowerCase()
      if(await reviewAction('/me/profile','PUT',next,'Profile updated.')){
        setData(next)
        onSaved(next)
      }
    } finally {setBusy(false)}
  }
  const patch=(key,value)=>setDraft(current=>({...current,[key]:value}))
  if(!online)return <p>Connect to edit your profile and see your connections.</p>
  if(error)return <p role="alert">{error}</p>
  if(!draft)return <p role="status">Opening profile...</p>
  return <section className="space-y-6">
    <div><h2>About you</h2><p className="mt-1 text-sm text-on-surface-variant">Personalize your travel profile and choose what other travellers can see.</p></div>
    <form onSubmit={save} className="space-y-4">
      <label className="block text-sm font-semibold">Username
        <input autoCapitalize="none" autoComplete="off" maxLength={31} pattern="@?[a-zA-Z][a-zA-Z0-9_]{2,29}" required={Boolean(data?.handle)} value={draft.handle || ''} onChange={e=>patch('handle',e.target.value)} className="mt-1 block w-full rounded-md" />
        <span className="mt-1 block text-xs font-normal text-on-surface-variant">Share your @username for private invitations. Use 3 to 30 letters, digits or underscores, starting with a letter.</span>
      </label>
      <label className="block text-sm font-semibold">Biography<textarea maxLength={600} rows={4} value={draft.bio} onChange={event=>patch('bio',event.target.value)} placeholder="A little about your travels" className="mt-1 block w-full rounded-md" /></label>
      <label className="block text-sm font-semibold">Travel interests<input maxLength={600} value={draft.interests} onChange={event=>patch('interests',event.target.value)} placeholder="Nature, local food, photography" className="mt-1 block w-full rounded-md"/><span className="block text-xs text-on-surface-variant mt-1">Separate up to 12 interests with commas or tap below.</span></label>
      <Interests value={draft.interests.split(',').map(item=>item.trim()).filter(Boolean)} onChange={tags=>patch('interests',tags.join(', '))}/>
      <label className="block text-sm font-semibold">Travel preferences<textarea maxLength={600} rows={3} value={draft.preferences} onChange={event=>patch('preferences',event.target.value)} placeholder="Slow travel, trains, flexible plans" className="mt-1 block w-full rounded-md"/></label>
      <fieldset className="space-y-3 border-t border-outline-variant/40 pt-4"><legend className="text-lg font-bold">Profile privacy</legend><p className="text-sm text-on-surface-variant">A public profile includes your name, biography and travel interests. Your travel map and recorded routes are private. Diaries and upcoming plans have separate sharing controls.</p>
        {options.map(([key,label])=><label key={key} className="flex items-start gap-3 text-sm"><input className="mt-1" type="checkbox" checked={draft[key]} onChange={event=>patch(key,event.target.checked)}/><span>{label}</span></label>)}
      </fieldset>
      <button className="action bg-primary text-white" disabled={busy}>Save profile</button>
      {data?.isPublic&&<Link className="ml-3 text-sm font-semibold text-primary underline" to={'/traveller/'+encodeURIComponent(data.handle?'@'+data.handle:user.id)}>Open public profile</Link>}
    </form>
    {data?.stats&&<section className="border-t border-outline-variant/40 pt-4"><h3 className="font-bold mb-3">Contributions</h3><div className="grid grid-cols-3 gap-3">{[['Published tips',data.stats.contributions],['Helpful votes',data.stats.score],['Confirmations',data.stats.confirmations]].map(([label,value])=><div key={label}><p className="text-2xl font-extrabold text-primary">{value}</p><p className="text-xs text-on-surface-variant">{label}</p></div>)}</div></section>}
    {data&&<Connections profile={data}/>}
  </section>
}
