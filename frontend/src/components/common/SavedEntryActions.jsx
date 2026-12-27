import { useDiaryPage } from '../../utils/useDiaryPage'
import { useState } from 'react'
import { Bookmark, BookmarkCheck, Plus } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useStore } from '../../store/useStore'

export default function SavedEntryActions({ id, allowPlan = false, onChange }) {
  const { savedEntryIds, toggleSavedEntry, accountVerified, trips, user, reviewAction, pendingCount } = useStore()
  const saved = savedEntryIds.includes(id)
  const [busy,setBusy] = useState(false)
  const [open,setOpen] = useState(false)
  const [planId,setPlanId] = useState('')
  const [day,setDay] = useState(1)
  const [receipt,setReceipt] = useState(() => crypto.randomUUID())
  const page=useDiaryPage({scope:'future'},open&&allowPlan)
  const plans = trips.filter(trip => trip.createdByUserId === user.id && trip.status === 'draft')
  const plan = plans.find(trip => trip.id === planId)
  const online = accountVerified && navigator.onLine
  async function toggle() {
    setBusy(true)
    try { if (await toggleSavedEntry(id,!saved)) onChange?.() } finally { setBusy(false) }
  }
  async function add(event) {
    event.preventDefault()
    setBusy(true)
    try {
      if (await reviewAction('/discovery/entries/'+id+'/plan','POST',{tripId:planId,day:Number(day),stopId:receipt},'Entry added to your plan.',true)) {
        setOpen(false)
        setReceipt(crypto.randomUUID())
      }
    } finally { setBusy(false) }
  }
  return <div className="space-y-3">
    <div className="flex flex-wrap gap-2">
      <button type="button" className="action gap-2" aria-pressed={saved} disabled={!online || busy} onClick={toggle}>{saved ? <BookmarkCheck size={16} /> : <Bookmark size={16} />}{saved ? 'Saved' : 'Save entry'}</button>
      {saved && <Link to="/profile?tab=saved-places" className="text-sm font-semibold text-primary underline">View saved places</Link>}
      {allowPlan && <button type="button" className="action gap-2" disabled={!online || busy} aria-expanded={open} onClick={()=>setOpen(value=>!value)}><Plus size={16} />Add to plan</button>}
    </div>
    {open && (plans.length ? <form className="space-y-2 rounded-md bg-surface-container-low p-3" onSubmit={add} aria-label="Add saved entry to plan">
      <label className="block text-sm font-semibold">Upcoming plan<select className="mt-1 block w-full rounded-md text-sm" required value={planId} onChange={event=>{setPlanId(event.target.value);setDay(1);setReceipt(crypto.randomUUID())}}><option value="">Choose a plan</option>{plans.map(item=><option value={item.id} key={item.id}>{item.title}</option>)}</select></label>
      {page.more&&<button type="button" className="action" disabled={page.loading} onClick={page.next}>Load more plans</button>}
      {page.error&&<p role="alert">{page.error}</p>}
      {plan && <label className="block text-sm font-semibold">Day<input type="number" min="1" max={plan.planDays} value={day} onChange={event=>{setDay(event.target.value);setReceipt(crypto.randomUUID())}} className="mt-1 block w-full rounded-md text-sm" required /></label>}
      {pendingCount>0 && <p className="text-xs text-on-surface-variant">Sync pending diary changes before adding a saved entry.</p>}
      <button className="action" disabled={!plan || busy || pendingCount>0}>Add stop</button>
    </form> : <p className="text-sm">Create an upcoming plan first. <Link className="font-semibold text-primary underline" to="/plan/new">Create plan</Link></p>)}
  </div>
}
