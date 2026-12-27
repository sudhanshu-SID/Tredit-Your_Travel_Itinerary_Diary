import { useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { ArrowLeft, CalendarDays } from 'lucide-react'
import { useStore } from '../../store/useStore'
import { useConfirm } from '../../components/common/confirmContext'
import { useEditorDraft } from '../../store/useEditorDraft'
import PlanScheduleFields from '../../components/trip/PlanScheduleFields'

export default function PlanNew() {
  const confirm = useConfirm()
  const change = useStore(state => state.change)
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const requestedDestination = (params.get('destination') || '').slice(0,160)
  const initialDraft = () => ({ id: crypto.randomUUID(), title: '', destination: requestedDestination, start: '', days: 3 })
  const { draft, update, ready, error, clear, reset } = useEditorDraft('new-plan', initialDraft)
  const { id, title, destination, start, days } = draft
  const [busy, setBusy] = useState(false)

  async function create(event) {
    event.preventDefault()
    if (!title.trim() || !destination.trim()) return
    setBusy(true)
    if (useStore.getState().trips.some(trip=>trip.id===id)) { await clear(); navigate("/trip/"+id); return }
    const saved = await change('/trips/plans', 'POST', {
      clientId: id, title, destination, planStart: start || null, planDays: Number(days),
    }, 'Trip plan created.')
    setBusy(false)
    if (saved) { await clear(); navigate('/trip/' + id) }
  }

  return (
    <main className="journal-page mx-auto max-w-xl px-6 pt-8 pb-32">
      <Link to="/ledger?tab=future" className="inline-flex items-center gap-2 font-semibold text-primary">
        <ArrowLeft size={16} /> Upcoming plans
      </Link>
      <header className="my-8">
        <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-primary/10 text-primary">
          <CalendarDays size={30} />
        </div>
        <h1 className="text-4xl font-display font-extrabold">Plan a trip</h1>
        <p className="mt-3 text-on-surface-variant">Choose where you want to go, set your travel days and build your private itinerary.</p>
      </header>
      <form onSubmit={create} className="journal-panel space-y-5 p-4 sm:p-6">
        <p role="status" className="text-sm text-on-surface-variant">{error || (ready ? "Unfinished plans are saved on this device." : "Opening your draft...")}</p>
        <fieldset disabled={!ready || busy} className="space-y-5">
        <label className="block font-semibold">
          Trip name
          <input required maxLength={120} value={title} onChange={event => update('title', event.target.value)} className="mt-1 block w-full rounded-md" placeholder="A weekend in Goa" />
        </label>
        <label className="block font-semibold">
          Destination
          <input required maxLength={160} value={destination} onChange={event => update('destination', event.target.value)} className="mt-1 block w-full rounded-md" placeholder="Goa, India" />
        </label>
        <PlanScheduleFields start={start} days={days} onStart={value=>update('start',value)} onDays={value=>update('days',value)} />
        <button className="action action-primary w-full"
          disabled={busy || !title.trim() || !destination.trim() || !Number.isInteger(Number(days)) || Number(days) < 1 || Number(days) > 3660}>
          {busy ? 'Saving…' : 'Create plan'}
        </button>
          {requestedDestination && requestedDestination!==destination && <p className="text-sm text-on-surface-variant">You have a draft for another destination. Keep editing it or discard it to plan {requestedDestination}.</p>}
          <button type="button" className="action w-full" onClick={async()=>{if(await confirm({title:"Discard this plan draft?",description:"Your unfinished plan details will be removed.",confirmLabel:"Discard draft",danger:true}))reset(initialDraft())}}>Discard draft</button>
        </fieldset>
      </form>
    </main>
  )
}
