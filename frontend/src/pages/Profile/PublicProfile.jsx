import ProfileHeader from './ProfileHeader'
import DiaryCollection from '../../components/common/DiaryCollection'
import EntryResults from '../Explore/EntryResults'
import { useEffect,useState } from 'react'
import { Link,useParams,useNavigate } from 'react-router-dom'
import { useStore } from '../../store/useStore'
import { Connections } from './AboutProfile'
import TravellerSafetyActions from '../../components/common/TravellerSafetyActions'

export default function PublicProfile() {
  const {id}=useParams()
  const navigate=useNavigate()
  const [tab,setTab]=useState('Diaries')
  const [busy,setBusy]=useState(false)
  const [version,setVersion]=useState(0)
  const {loadDiscoveryData,accountVerified,user,getPublishedTrips,change}=useStore()
  const [result,setResult]=useState(null)
  useEffect(()=>{
    if(!accountVerified||!navigator.onLine)return
    const controller=new AbortController()
    loadDiscoveryData('/travellers/'+encodeURIComponent(id)+'/profile',controller.signal).then(data=>{if(!controller.signal.aborted&&data)setResult({id,data})}).catch(error=>{if(!controller.signal.aborted)setResult({id,error:error.message})})
    return ()=>controller.abort()
  },[id,accountVerified,loadDiscoveryData,version])
  const person=result?.id===id?result.data:null
  return <main className="page-shell space-y-6">
    <Link className="inline-flex min-h-6 items-center text-sm font-semibold text-primary underline" to="/explore">Back to Explore</Link>
    {person?<><ProfileHeader person={person}/>
      {person.id!==user.id && <button className="action action-primary" disabled={busy||!accountVerified} aria-pressed={Boolean(person.followedByMe)} onClick={async()=>{
        setBusy(true)
        const enabled=!person.followedByMe
        try {
          if(await change('/follows/'+encodeURIComponent(person.id),'PUT',{enabled},enabled?'Following '+person.name:'Unfollowed '+person.name)){
            setResult(current=>current?.id===id?{id,data:{...person,followedByMe:enabled}}:current)
            setVersion(v=>v+1)
          }
        } finally {setBusy(false)}
      }}>{person.followedByMe?'Unfollow':'Follow'}</button>}
      {person.interests?.length>0&&<section><h2>Travel interests</h2><ul className="mt-3 flex flex-wrap gap-2">{person.interests.map(item=><li className="rounded-full bg-primary/10 px-3 py-2 text-sm" key={item}>{item}</li>)}</ul></section>}
      {person.preferences&&<section><h2>Travel preferences</h2><p className="mt-2 whitespace-pre-wrap break-words">{person.preferences}</p></section>}
      <div className="flex flex-wrap gap-2">{['Diaries','Spots','Tips',...(person.followers||person.following?['Connections']:[])].map(label=><button key={label} className={'action '+(tab===label?'action-primary':'')} aria-pressed={tab===label} onClick={()=>setTab(label)}>{label}</button>)}</div>
      {tab==='Diaries'?<DiaryCollection filters={{scope:'published',contributor:person.id}} trips={getPublishedTrips().filter(trip=>trip.createdByUserId===person.id)} empty="No published diaries yet."/>:
        tab==='Connections'?<Connections profile={person}/>:<EntryResults key={tab+person.id} query="" contributor={person.id} collection={tab.toLowerCase()}/>}

      {person.id!==user.id&&<TravellerSafetyActions id={person.id} name={person.name} onBlocked={()=>navigate('/explore')}/>}
    </>:<p role="status">{!navigator.onLine?'Connect to open profiles.':result?.id===id?result.error:'Opening profile...'}</p>}
  </main>
}
