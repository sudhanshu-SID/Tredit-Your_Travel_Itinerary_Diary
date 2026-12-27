import MediaImage from '../common/MediaImage'
import { useConfirm } from '../common/confirmContext'
import { useState } from 'react'
import { useEditorDraft } from '../../store/useEditorDraft'
import { CalendarDays, ChevronLeft, ChevronRight, MapPin, Plus } from 'lucide-react'
import { useStore } from '../../store/useStore'
import { formatPlanDate, planEndDate, planSummary } from '../../utils/planDates'
import { stopPhotoUrl } from '../../utils/pinPhotoUrl'
import PlanScheduleFields from './PlanScheduleFields'
import TipCategorySelect from './TipCategorySelect'
import { tipCategoryLabel } from '../../utils/tipCategories'

const categories = ['note', 'food', 'spot', 'stay', 'transport']
const visitLabels = { pending: 'Pending', visited: 'Visited', skipped: 'Skipped' }

function ScheduleEditor({ trip, onClose }) {
  const confirm = useConfirm()
  const change = useStore(state => state.change)
  const { draft, update, ready, error, clear } = useEditorDraft('schedule:'+trip.id, () => ({start:trip.planStart || '', days:trip.planDays, revision:trip.revision}))
  const {start,days,revision}=draft
  const [busy, setBusy] = useState(false)
  const minimum = Math.max(1, ...trip.plannedStops.map(stop => stop.day))

  async function save(event) {
    event.preventDefault()
    if (revision !== trip.revision && !await confirm({title:'Save updated dates?',description:'The itinerary changed while you were editing. Your dates replace the current schedule.',confirmLabel:'Save dates'})) return
    setBusy(true)
    const saved = await change('/trips/' + trip.id + '/plan', 'PATCH', { planStart: start || null, planDays: Number(days) }, 'Trip dates updated.')
    setBusy(false)
    if (saved) { await clear(); onClose() }
  }

  return (
    <form className="rounded-2xl bg-surface-container-low p-4 space-y-3" onSubmit={save}>
      <p role="status" className="text-sm text-on-surface-variant">{error || (ready ? "Unfinished date changes are saved on this device." : "Opening your draft...")}</p>
      <fieldset disabled={!ready || busy} className="space-y-3">
      <PlanScheduleFields start={start} days={days} onStart={value=>update("start",value)} onDays={value=>update("days",value)} minimum={minimum} />
      <div className="flex flex-wrap gap-2">
        <button className="action" disabled={busy || Number(days) < minimum || Number(days) > 3660 || !Number.isInteger(Number(days))}>Save dates</button>
        <button type="button" className="action" disabled={busy} onClick={onClose}>Close editor</button>
        <button type="button" className="action" onClick={async()=>{if(await confirm({title:'Discard date changes?',description:'Your unfinished date changes will be removed.',confirmLabel:'Discard draft',danger:true})){await clear();onClose()}}}>Discard draft</button>
      </div>
      </fieldset>
    </form>
  )
}

function StopEditor({ trip, stop, initialDay, onSaved, onCancel }) {
  const confirm = useConfirm()
  const change = useStore(state => state.change)
  const { draft, update, ready, error, clear } = useEditorDraft('stop:'+trip.id+':'+(stop?.id || 'new'), () => ({
    clientId:crypto.randomUUID(), title:stop?.title || '', locationName:stop?.locationName || '',
    type:stop?.type || 'spot', note:stop?.note || '', ethicalNote:stop?.ethicalNote || '',
    tipCategory:stop?.tipCategory || '', day:stop?.day || initialDay, revision:trip.revision,
  }))
  const { clientId,title,locationName,type,note,ethicalNote,tipCategory,revision } = draft
  const day = Math.max(1,Math.min(draft.day,trip.planDays))
  const [busy, setBusy] = useState(false)

  async function save(event) {
    event.preventDefault()
    if (!title.trim()) return
    if (stop && revision !== trip.revision && !await confirm({title:'Save this stop?',description:'The itinerary changed while you were editing. Your edits replace the current stop details.',confirmLabel:'Save changes'})) return
    setBusy(true)
    const base = '/trips/' + trip.id + '/stops'
    const saved = await change(stop ? base + '/' + stop.id : base, stop ? 'PATCH' : 'POST', {
      clientId, title, locationName, type, note, ethicalNote, tipCategory: ethicalNote.trim() ? tipCategory : '', day: Number(day),
    }, stop ? 'Planned stop updated.' : 'Stop added to itinerary.')
    setBusy(false)
    if (saved) { await clear(); onSaved(Number(day)) }
  }

  return (
    <form onSubmit={save} className="journal-panel space-y-3 rounded-2xl border border-outline-variant/30 bg-surface-container-lowest p-4" aria-label={stop ? 'Edit planned stop' : 'Add planned stop'}>
      <h3 className="font-bold">{stop ? 'Edit planned stop' : 'Add a planned stop'}</h3>
      <p role="status" className="text-sm text-on-surface-variant">{error || (ready ? "Unfinished stops are saved on this device." : "Opening your draft...")}</p>
      <fieldset disabled={!ready || busy} className="space-y-3">
      {stop?.sourceAuthor && <p className="text-sm text-on-surface-variant">From a diary by {stop.sourceAuthor}. Attribution stays with the stop when you customize it.</p>}
      <label className="block text-sm font-semibold">
        Stop name
        <input required maxLength={160} value={title} onChange={event => update("title",event.target.value)} className="mt-1 block w-full rounded-md" placeholder="Sunrise at the beach" />
      </label>
      <label className="block text-sm font-semibold">
        Place name (optional)
        <input maxLength={160} value={locationName} onChange={event => update("locationName",event.target.value)} className="mt-1 block w-full rounded-md" />
      </label>
      <div className="grid grid-cols-2 gap-3">
        <label className="block text-sm font-semibold">
          Planned day
          <select value={day} onChange={event => update("day",Number(event.target.value))} className="mt-1 block w-full rounded-md">
            {Array.from({ length: trip.planDays }, (_, index) => <option key={index + 1} value={index + 1}>Day {index + 1}</option>)}
          </select>
        </label>
        <label className="block text-sm font-semibold">
          Category
          <select value={type} onChange={event => update("type",event.target.value)} className="mt-1 block w-full rounded-md capitalize">
            {categories.map(category => <option key={category} value={category}>{category}</option>)}
          </select>
        </label>
      </div>
      <label className="block text-sm font-semibold">
        Planning notes
        <textarea maxLength={4000} value={note} onChange={event => update("note",event.target.value)} className="mt-1 block w-full rounded-md" rows={3} placeholder="Opening hours, transport, things to remember" />
      </label>
      <label className="block text-sm font-semibold">
        Responsible travel advice (optional)
        <textarea maxLength={2000} value={ethicalNote} onChange={event => update("ethicalNote",event.target.value)} className="mt-1 block w-full rounded-md" rows={2} />
      </label>
      <TipCategorySelect value={tipCategory} onChange={value=>update("tipCategory",value)} disabled={!ethicalNote.trim()} privatePlan />
      <div className="flex flex-wrap gap-2">
        <button className="action" disabled={busy || !title.trim()}>{busy ? 'Saving…' : 'Save stop'}</button>
        <button className="action" type="button" disabled={busy} onClick={onCancel}>Close editor</button>
        <button className="action" type="button" onClick={async()=>{if(await confirm({title:'Discard stop changes?',description:'Your unfinished stop details will be removed.',confirmLabel:'Discard draft',danger:true})){await clear();onCancel()}}}>Discard draft</button>
      </div>
      </fieldset>
    </form>
  )
}

function PlannedStop({ trip, stop, first, last, editorOpen, onEdit, onRecord }) {
  const confirm = useConfirm()
  const change = useStore(state => state.change)
  const [busy, setBusy] = useState(false)
  const path = '/trips/' + trip.id + '/stops/' + stop.id
  const drafting = trip.status === 'draft'
  const linked = trip.pins.filter(pin => pin.planStopId === stop.id)

  async function update(suffix, method, body, message) {
    setBusy(true)
    await change(path + suffix, method, body, message)
    setBusy(false)
  }

  return (
    <article className="rounded-2xl border border-outline-variant/25 bg-surface-container-low p-4 space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="font-bold break-words">{stop.title}</h3>
          {stop.locationName && <p className="mt-1 flex items-center gap-1 text-sm text-on-surface-variant"><MapPin size={14} />{stop.locationName}</p>}
        </div>
        <span className="shrink-0 rounded-full bg-surface px-2 py-1 text-xs font-semibold capitalize text-primary">{drafting ? stop.type : visitLabels[stop.visitStatus]}</span>
      </div>
      {stop.sourceAuthor && <p className="text-xs text-on-surface-variant">From a diary by {stop.sourceAuthor}</p>}
      {stop.note && <p className="text-sm whitespace-pre-wrap break-words">{stop.note}</p>}
      {stop.ethicalNote && <div className="rounded-lg travel-tip p-3 text-sm text-on-surface"><p className="mb-1 text-xs font-semibold text-secondary">{tipCategoryLabel(stop.tipCategory)}</p><p className="whitespace-pre-wrap break-words">{stop.ethicalNote}</p></div>}
      {stop.hasPhoto && <MediaImage src={stopPhotoUrl(stop)} alt={stop.title} photo className="max-h-40 rounded-lg object-contain" />}
      {drafting ? (
        <div className="flex flex-wrap gap-2">
          <button className="action" disabled={busy || editorOpen} onClick={onEdit}>Edit stop</button>
          <button className="action" disabled={busy || editorOpen || first} aria-label={'Move ' + stop.title + ' up'} onClick={() => update('/order', 'PUT', { direction: 'up' })}>↑ Up</button>
          <button className="action" disabled={busy || editorOpen || last} aria-label={'Move ' + stop.title + ' down'} onClick={() => update('/order', 'PUT', { direction: 'down' })}>↓ Down</button>
          <button className="action text-error" disabled={busy || editorOpen} onClick={async () => {
            if (await confirm({title:'Remove this planned stop?',description:'The stop will be removed from your itinerary.',confirmLabel:'Remove stop',danger:true})) void update('', 'DELETE', undefined, 'Stop removed.')
          }}>Remove stop</button>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap gap-2">
            {Object.entries(visitLabels).map(([status, label]) => (
              <button className="action" key={status} disabled={busy || stop.visitStatus === status} aria-pressed={stop.visitStatus === status}
                onClick={() => update('/status', 'PUT', { visitStatus: status }, 'Visit status saved.')}>{label}</button>
            ))}
            {trip.status === 'active' && onRecord && <button className="action" onClick={() => onRecord(stop)}>Record visit</button>}
          </div>
          {linked.length > 0 && (
            <div className="text-sm">
              <p className="font-semibold">Diary entries</p>
              {linked.map(pin => <p key={pin.id} className="text-on-surface-variant">Day {pin.day} · {pin.title}</p>)}
            </div>
          )}
        </>
      )}
    </article>
  )
}

export default function ItineraryPlan({ trip, onRecord }) {
  const [selectedDay, setSelectedDay] = useState(() => Math.min(trip.currentDay || 1, trip.planDays || 1))
  const [editingSchedule, setEditingSchedule] = useState(false)
  const [editor, setEditor] = useState(null)
  const days = trip.planDays || 1
  const day = Math.min(selectedDay, days)
  const stops = trip.plannedStops || []
  const dayStops = stops.filter(stop => stop.day === day)
  const drafting = trip.status === 'draft'
  const dayDate = planEndDate(trip.planStart, day)
  const visited = stops.filter(stop => stop.visitStatus === 'visited').length
  const skipped = stops.filter(stop => stop.visitStatus === 'skipped').length

  function selectDay(value) {
    setEditor(null)
    setSelectedDay(value)
  }

  return (
    <section aria-label="Itinerary plan" className="journal-panel my-6 space-y-4 rounded-3xl border border-outline-variant/25 bg-surface-container-lowest p-4 sm:p-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-xl font-bold"><CalendarDays size={21} className="text-primary" />{drafting ? 'Your itinerary' : 'Original itinerary'}</h2>
          <p className="mt-1 text-sm text-on-surface-variant">{planSummary(trip)}</p>
        </div>
        {drafting && <button className="action" disabled={Boolean(editor)} aria-expanded={editingSchedule} onClick={() => setEditingSchedule(!editingSchedule)}>Edit dates</button>}
      </header>
      {editingSchedule && drafting && <ScheduleEditor trip={trip} onClose={() => setEditingSchedule(false)} />}
      {!drafting && <p className="text-sm text-on-surface-variant">{visited} visited · {skipped} skipped · {stops.length - visited - skipped} pending. Your planned days and stops remain available for comparison.</p>}
      <div className="flex items-center gap-2">
        <button className="action" aria-label="Previous planned day" disabled={day <= 1 || Boolean(editor)} onClick={() => selectDay(day - 1)}><ChevronLeft size={18} /></button>
        <label className="flex-1 text-sm font-semibold">
          <span className="sr-only">Itinerary day</span>
          <select value={day} disabled={Boolean(editor)} onChange={event => selectDay(Number(event.target.value))} className="block w-full rounded-md">
            {Array.from({ length: days }, (_, index) => <option key={index + 1} value={index + 1}>Day {index + 1}</option>)}
          </select>
        </label>
        <button className="action" aria-label="Next planned day" disabled={day >= days || Boolean(editor)} onClick={() => selectDay(day + 1)}><ChevronRight size={18} /></button>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-semibold text-on-surface-variant">{dayDate ? formatPlanDate(dayDate) + ' · ' : ''}{dayStops.length} {dayStops.length === 1 ? 'stop' : 'stops'}</p>
        {drafting && <button className="action inline-flex items-center gap-1" disabled={Boolean(editor) || editingSchedule} onClick={() => setEditor({ day })}><Plus size={16} /> Add a stop</button>}
      </div>
      {editor && drafting && (
        <StopEditor key={editor.stop?.id || 'new-' + editor.day} trip={trip} stop={editor.stop} initialDay={editor.day}
          onSaved={savedDay => { setEditor(null); setSelectedDay(savedDay) }} onCancel={() => setEditor(null)} />
      )}
      {dayStops.length === 0 && !editor && <p className="rounded-xl border border-dashed border-outline-variant/30 p-4 text-sm text-on-surface-variant">{drafting ? 'No stops planned for this day yet. Add a place you want to visit.' : 'There were no stops planned for this day.'}</p>}
      {dayStops.map((stop, index) => (
        <PlannedStop key={stop.id} trip={trip} stop={stop} first={index === 0} last={index === dayStops.length - 1} editorOpen={Boolean(editor) || editingSchedule}
          onEdit={() => setEditor({ stop, day })} onRecord={onRecord} />
      ))}
    </section>
  )
}
