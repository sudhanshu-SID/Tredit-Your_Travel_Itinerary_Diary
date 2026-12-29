import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { ArrowUpRight, UsersRound, ShieldCheck, Mountain, Send } from 'lucide-react'
import { useStore } from '../../store/useStore'
import Interests from '../../components/common/Interests'
import { useConfirm } from '../../components/common/confirmContext'
import './companions.css'

const date = day => new Date(day+'T12:00:00').toLocaleDateString('en-GB',{day:'numeric',month:'short'})
const path='/companions'

export function CompanionLink({onlyUpdates=false}){
  const load=useStore(s=>s.loadDiscoveryData)
  const [notice,setNotice]=useState('')
  useEffect(()=>{
    const abort=new AbortController()
    async function update(){
      try {
        const counts=await load(path+'/summary',abort.signal)
        if(abort.signal.aborted)return
        setNotice(counts?.city && (counts.incoming||counts.suggestions||counts.connected)
          ? counts.city+' · '+counts.incoming+' incoming · '+counts.connected+' connected · '+counts.suggestions+' suggestions':'')
      } catch {if(!abort.signal.aborted)setNotice('')}
    }
    update()
    window.addEventListener('focus',update)
    return ()=>{abort.abort();window.removeEventListener('focus',update)}
  },[load])
  if(onlyUpdates&&!notice)return null
  return <Link className={onlyUpdates?'companion-banner max-w-4xl mx-auto my-6':'companion-banner'} to="/explore?view=companions">
    <UsersRound aria-hidden="true"/><span><strong>Travel companions</strong>
    <small>{notice||'Find company for a trip or host a micro adventure.'}</small></span><ArrowUpRight aria-hidden="true"/>
  </Link>
}

function Listing({data,run,busy}){
  const {me,plans,tags,cities,activities}=data
  const requested=useLocation().state?.companionTrip
  const [trip,setTrip]=useState(plans.find(p=>p.id===requested)?.id||plans[0]?.id)
  const plan=plans.find(p=>p.id===trip)
  const [activity,setActivity]=useState('')
  const [adult,setAdult]=useState(false)
  const [interests,setInterests]=useState(()=>tags.filter(tag=>me.interests?.some(i=>i.toLowerCase()===tag.toLowerCase())).slice(0,6))
  function submit(e){
    e.preventDefault()
    const form=new FormData(e.currentTarget)
    run('',{trip,activity,interests,party:Number(form.get('party')),adult:form.has('adult'),
      flexible:form.has('flexible'),event:form.get('event'),seats:Number(form.get('seats'))})
  }
  return <div className="companion-grid">
    <aside>
      <p className="companion-label">Travel companions · Pilot</p>
      <h2>Who’s going <em>your way?</em></h2>
      <p>Meet someone for a morning walk or find company for a few days. Your itinerary stays yours.</p>
      <p className="font-bold">Now in {cities.join(', ')}.</p>
      <p>Choose a synced trip you own for up to 31 days, starting within the next 180 days. Use the city as the destination, for example “Manali, India”.</p>
      <Link className="action" to="/plan/new">Plan a trip <ArrowUpRight size={17}/></Link>
    </aside>
    {!plans.length?<section className="companion-paper">
      <ShieldCheck/><h3>Your trips are private</h3>
      <p>No eligible dated trips yet. Add dates to a plan in one of the pilot cities, then come back to choose whether to meet others.</p>
      <Link className="action action-primary" to="/ledger?tab=future">View upcoming trips</Link>
    </section>:<form onSubmit={submit} className="companion-paper">
      <label>Your trip<select value={trip} onChange={e=>{setTrip(e.target.value);setAdult(false)}}>
        {plans.map(p=><option key={p.id} value={p.id}>{p.title} · {date(p.start)} – {date(p.finish)}</option>)}
      </select></label>
      <label>Travelling<select name="party"><option value="1">Solo</option><option value="2">With one other adult</option></select></label>
      <label className="companion-check"><input name="flexible" type="checkbox"/>Include travellers up to three days apart if they’re flexible too.</label>
      <fieldset><legend>What would you like to share? Pick 1–6.</legend>
        <Interests value={interests} onChange={setInterests} options={tags} max={6}/>
      </fieldset>
      <label>Host a micro adventure (optional)<select value={activity} onChange={e=>setActivity(e.target.value)}>
        <option value="">Just meet travellers</option>{activities.map(a=><option key={a}>{a}</option>)}
      </select></label>
      {activity&&plan&&<>
        <label>Activity day<input type="date" name="event" min={plan.start} max={plan.finish} required/></label>
        <label>Open places<select name="seats">{[1,2,3,4,5].map(n=><option key={n}>{n}</option>)}</select></label>
        <p>Only people travelling that day can request to join. Accepted guests see the date and chat with you individually.</p>
      </>}
      <p className="companion-note">Matches see @{me.handle}, {plan?.city}, travel month, date compatibility, party size, selected interests and any outing. Date overlap can give clues about your schedule. Changing your dates or destination ends this listing and its chats.</p>
      <label className="companion-check"><input type="checkbox" name="adult" checked={adult} onChange={e=>setAdult(e.target.checked)} required/>I’m 18 or older and agree to share these details with matching travellers.</label>
      <button className="action action-primary" disabled={busy||!adult||!interests.length||!plan}>Join companion discovery</button>
    </form>}
  </div>
}

function Chat({match,run,busy}){
  const load=useStore(s=>s.loadDiscoveryData)
  const [body,setBody]=useState('')
  const [messages,setMessages]=useState([])
  const [error,setError]=useState('')
  const log=useRef(null)
  useEffect(()=>{
    const abort=new AbortController()
    let timer
    async function refresh(){
      if(abort.signal.aborted)return
      try{
        if(!document.hidden){
          const rows=await load(path+'/'+match.id+'/chat',abort.signal)
          if(!abort.signal.aborted){
            setMessages(rows||[])
            setError(rows?'':'Reconnect to chat.')
          }
        }
      } catch {
        if(!abort.signal.aborted){setMessages([]);setError('Could not refresh chat.')}
      }
      if(!abort.signal.aborted)timer=setTimeout(refresh,6000)
    }
    refresh()
    return ()=>{abort.abort();clearTimeout(timer)}
  },[load,match.id,match.latest])
  const last=messages.at(-1)?.id
  useEffect(()=>{if(log.current)log.current.scrollTop=log.current.scrollHeight},[last])
  return <form onSubmit={async e=>{
    e.preventDefault()
    if(await run('/'+match.id,{action:'message',body}))setBody('')
  }}>
    <div className="companion-log" role="log" aria-label="Recent messages" ref={log}>
      {messages.map(m=><p key={m.id} data-mine={m.mine}><strong>{m.mine?'You':'@'+match.handle}</strong> {m.body}</p>)}
    </div>
    <p role="status">{error}</p>
    <div className="flex gap-2"><input placeholder="Write a message" aria-label="Message" maxLength={800} value={body} onChange={e=>setBody(e.target.value)} disabled={busy}/>
    <button className="action action-primary" disabled={busy||!body.trim()} aria-label="Send message"><Send size={18}/></button></div>
  </form>
}

function Match({match:m,me,run,busy}){
  const [open,setOpen]=useState(false)
  const confirm=useConfirm()
  const send=(action,body)=>run('/'+m.id,{action,body})
  async function end(action,title){
    if(await confirm({title,description:'This ends contact and removes your chat history.',danger:true}))send(action)
  }
  const pending=m.state==='pending'
  const accepted=m.state==='accepted'
  const activity=m.adventure&&!m.outgoing?me.activity:m.activity
  return <article className="companion-paper">
    <div className="companion-label">{m.month} · {m.overlap?'Dates overlap':'Within 3 days'} · {m.party===1?'Solo':'Pair'}</div>
    <h3>@{m.handle}</h3>
    <p>{m.interests.join(' · ')}</p>
    {!!m.shared.length&&<p className="font-semibold">In common · {m.shared.join(', ')}</p>}
    {activity&&<div className="companion-note"><Mountain size={18}/> {activity}
      {m.meetup?' · '+date(m.meetup):m.adventure?' · Join request':' · '+m.remaining+(m.remaining===1?' place left':' places left')}</div>}
    <div className="flex flex-wrap gap-2">
      {!m.state&&<>
        {m.activity&&m.remaining>=me.party&&<button className="action action-primary" disabled={busy} onClick={()=>send('join')}>Request to join</button>}
        <button className="action" disabled={busy} onClick={()=>send('request')}>Connect</button>
      </>}
      {pending&&!m.outgoing&&<button className="action action-primary" disabled={busy} onClick={()=>send('accept')}>{m.adventure?'Accept '+m.party+' for outing':'Accept request'}</button>}
      {pending&&m.outgoing&&<span className="self-center">Request sent</span>}
      {pending&&<button className="action" disabled={busy} onClick={()=>send('close')}>{m.outgoing?'Cancel request':'Decline'}</button>}
      {accepted&&<button className="action action-primary" onClick={()=>setOpen(!open)} aria-expanded={open}>{open?'Hide chat':m.latest?'View messages':'Start chat'}</button>}
    </div>
    {accepted&&open&&<Chat match={m} run={run} busy={busy}/>}
    <details><summary>Safety & contact options</summary>
      <div className="flex flex-wrap gap-2 my-2">
        {accepted&&<button className="action" disabled={busy} onClick={()=>end('close','End connection?')}>Disconnect</button>}
        <button className="action action-danger" disabled={busy} onClick={()=>end('block','Block this traveller across Tredit?')}>Block</button>
      </div>
      <form onSubmit={async e=>{
        e.preventDefault()
        const form=e.currentTarget
        if(await send('report',new FormData(form).get('details')))form.reset()
      }}><label>Describe the concern for moderators<textarea name="details" required maxLength={1300}/></label>
      <button disabled={busy} className="action">Report traveller</button></form>
    </details>
  </article>
}

export default function Companions(){
  const load=useStore(s=>s.loadDiscoveryData)
  const mutate=useStore(s=>s.mutateDiscovery)
  const confirm=useConfirm()
  const [data,setData]=useState(null)
  const [notice,setNotice]=useState('')
  const [busy,setBusy]=useState(false)
  const sequence=useRef(0)
  const panel=useRef(null)
  const refresh=useCallback(async()=>{
    const key=++sequence.current
    try{
      const result=await load(path)
      if(key!==sequence.current)return
      setData(result)
      if(!result)setNotice('Connect and sign in to find companions.')
    }catch(error){
      if(key===sequence.current){setData(null);setNotice(error.message)}
    }
  },[load])
  useEffect(()=>{
    refresh()
    const timer=setInterval(()=>{if(!document.hidden)refresh()},30000)
    return ()=>clearInterval(timer)
  },[refresh])
  async function run(suffix,body){
    setBusy(true)
    try{
      await mutate(path+suffix,body?'POST':'DELETE',body)
      setNotice(body?.action==='report'?'Report sent to moderators.':'')
      await refresh()
      if(!suffix||!body)panel.current?.scrollIntoView({block:'start',behavior:'instant'})
      return true
    }catch(error){
      setNotice(error.message)
      panel.current?.scrollIntoView({block:'start',behavior:'instant'})
      return false
    }
    finally{setBusy(false)}
  }
  const me=data?.me
  const incoming=data?.matches.filter(m=>m.state==='pending'&&!m.outgoing).length
  return <section ref={panel} className="companions">
    {data&&<button className="justify-self-end underline text-sm min-h-11" onClick={refresh}>Refresh matches</button>}
    {notice&&<p role="alert" className="companion-note">{notice} <button className="underline" onClick={()=>{setNotice('');refresh()}}>Refresh</button></p>}
    {!data?!notice&&<p role="status">Finding your trips…</p>:!me.id?<Listing data={data} busy={busy} run={run}/>:<>
      <div className="companion-banner">
        <UsersRound/><span><strong>{me.city} · {date(me.start)} – {date(me.finish)}</strong>
        <small>@{me.handle} · {me.selected.join(', ')}{me.activity&&' · Hosting '+me.activity+' on '+date(me.event)}</small></span>
        <button className="underline" disabled={busy} onClick={async()=>{
          if(await confirm({title:'Leave companion discovery?',description:'This removes your listing, requests and chats. Your trip stays private.',danger:true}))run('/'+me.id)
        }}>Withdraw</button>
      </div>
      <h2>Travel companions</h2>
      <p role="status">{incoming?incoming+' incoming requests · ':''}{data.matches.length?'Overlapping dates come first.':'No matches yet. Keep your listing open and check My trips for new matches.'}</p>
      <p className="companion-note">Listings expire after the trip. Ages are self-declared. Keep your address and booking details private. Meet in public and tell someone you trust.</p>
      <div className="companion-grid">{data.matches.map(m=><Match key={m.id} me={me} match={m} busy={busy} run={run}/>)}</div>
    </>}
  </section>
}
