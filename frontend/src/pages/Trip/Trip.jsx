import QuickPins from '../../components/trip/QuickPins'
import JournalEntry, { EntryShortcuts, JournalDay } from '../../components/trip/JournalEntry'
import { useConfirm } from '../../components/common/confirmContext'
import { useEffect, useState, lazy, Suspense } from 'react'
import {
  Play,
  Search,
  List,
  Map as MapIcon,
  ChevronLeft,
  Plus,
  Pause,
  CheckCircle,
} from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import { useEditorDraft } from '../../store/useEditorDraft'
import { useStore } from '../../store/useStore'
const TripMap = lazy(() => import('../../components/map/TripMap'))
import AddPinSheet from '../../components/trip/AddPinSheet'
import PinControls from '../../components/trip/PinControls'
import ItineraryPlan from '../../components/trip/ItineraryPlan'
import { TRACKING_MODES } from '../../utils/routeTracking'
import { normalizeRouteSamples } from '../../utils/routeGeometry'

export default function Trip() {
  const confirm = useConfirm()
  const {
    activeTrip,
    isRecording,
    trackingMode,
    paging,accountVerified,loadRoute,
    trackingStatus,
    trackingAccuracy,
    setTrackingMode,
    pauseRecording,
    resumeRecording,
    endDay,
    undoDay,
    finishTrip,
  } = useStore()
  const [viewMode, setViewMode] = useState('timeline')
  const [entryType, setEntryType] = useState(null)
  const [query, setQuery] = useState('')
  const [searching, setSearching] = useState(false)
  const [editingPin, setEditingPin] = useState(null)
  const [recordStop, setRecordStop] = useState(null)

  const navigate = useNavigate()
  const trackingLabels = {
    locating: 'Locating…', weak: 'Weak GPS signal', stale: 'Waiting for a recent fix',
    jump: 'Unreliable GPS fix', interrupted: 'Waiting for GPS',
    recovered: 'GPS recovered', recording: 'Recording', paused: 'Paused',
    denied: 'Permission denied', hidden: 'Paused while hidden', unavailable: 'GPS unavailable',
    'storage-error': 'Storage unavailable',
  }

  useEffect(() => () => pauseRecording(), [pauseRecording])
  const activeId=activeTrip?.id
  useEffect(()=>{
    if(paging&&accountVerified&&activeId)void loadRoute(activeId)
  },[paging,accountVerified,activeId,loadRoute])

  const handleFinishTrip = async () => {
    if (await confirm({title:'Finish this trip?',description:'Your entries and recorded route will be kept in My trips.',confirmLabel:'Finish trip'})) {
      if (await finishTrip()) navigate('/ledger')
    }
  }

  async function handleUndoDay() {
    const day = activeTrip.currentDay
    const hasCaptures = activeTrip.pins.some(pin => pin.day === day) ||
      normalizeRouteSamples(activeTrip.routeSamples, activeTrip.route).some(point => point.day === day)
    if (!hasCaptures || await confirm({title:'Undo day '+day+'?',description:'Entries and route points will move into day '+(day-1)+'. Your planned itinerary stays the same.',confirmLabel:'Undo day'}))
      void undoDay()
  }

  if (!activeTrip) return <StartDiary />

  const today = new Date()
  const groups = new Map()
  for (const pin of activeTrip.pins) {
    const day = pin.day ?? activeTrip.currentDay
    if (!groups.has(day)) groups.set(day, [])
    groups.get(day).push(pin)
  }
  const filter = query.trim().toLowerCase()
  const showMap = isRecording || viewMode !== 'timeline'

  return (
    <main className="journal-page journal-book min-h-[100dvh] pb-32">
      <header className="journal-toolbar">
        <h1>{activeTrip.title}</h1>
        <div role="group" aria-label="Diary view">
          <button aria-pressed={viewMode === 'timeline' && !searching} onClick={() => {
            setViewMode('timeline')
            setSearching(false)
            setQuery('')
          }}>Timeline</button>
          <button aria-pressed={searching} onClick={() => {
            setSearching(!searching)
            setQuery('')
            setViewMode('timeline')
          }}><Search size={15}/>Search</button>
          <button aria-label="Map and timeline" aria-pressed={viewMode !== 'timeline'} onClick={() => setViewMode('split')}><MapIcon size={16}/>Map</button>
          <button aria-label="Add a pin" className="journal-new" onClick={() => setEntryType('note')}><Plus size={17}/>New entry</button>
        </div>
      </header>
      <section className="journal-intro">
        <p className="journal-meta">{today.toLocaleDateString('en-GB',{weekday:'long'})} · {activeTrip.destination} · Day {activeTrip.currentDay}</p>
        <h2>{today.toLocaleDateString('en-GB',{day:'numeric',month:'long'})}</h2>
        {searching ? (
          <input type="search" autoFocus aria-label="Search diary entries" className="journal-prompt" placeholder="Search titles, places or notes" value={query} onChange={e => setQuery(e.target.value)}/>
        ) : (
          <button className="journal-prompt" onClick={() => setEntryType('note')}>What’s worth keeping from today?</button>
        )}
        <EntryShortcuts onAdd={setEntryType}/>
        <a href="#trip-tools" className="journal-jump">{isRecording ? 'Tracking · Pause or manage trip' : 'Trip tools & GPS'} ↓</a>
      </section>
      {showMap && <>
        <button className="action mx-4" onClick={() => setViewMode(viewMode === 'map' ? 'split' : 'map')}>
          <List size={16}/>{viewMode === 'map' ? 'Show entries' : 'Full map'}
        </button>
      <div className={`relative mx-4 md:mx-6 overflow-hidden rounded-[12px] border border-outline-variant/50 ${viewMode==='map'?'h-[65dvh]':'h-[42dvh] min-h-[260px] md:h-[48dvh]'}`}>
        <Suspense fallback={<div role="status" className="h-full bg-surface-container-low p-4">Opening route map...</div>}>
          <TripMap isRecording={isRecording} route={activeTrip?.route} routeSamples={activeTrip?.routeSamples} pins={activeTrip?.pins} currentDay={activeTrip.currentDay} trackingMode={trackingMode} destination={activeTrip.destination}/>
        </Suspense>
      </div>

      </>}
      {paging && accountVerified && activeTrip.routeComplete === false && <button className="action" onClick={() => loadRoute(activeTrip.id)}>Refresh route</button>}
      {viewMode !== 'map' && <>
        <section aria-label="Diary entries" className="journal-stream">
          {Array.from(groups.keys()).sort((a,b) => b-a).map(day => {
            const pins = groups.get(day)
            const matches = pins.filter(pin => [pin.title, pin.note, pin.locationName, pin.ethicalNote, pin.type].some(value => value?.toLowerCase().includes(filter)))
            if (!matches.length) return null
            return <section key={day}>
              <JournalDay day={day} pins={pins}/>
              {matches.map(pin => {
                const i = pins.indexOf(pin)
                return <JournalEntry key={pin.id} pin={pin} destination={activeTrip.destination}>
                  {pin.planStopId && <p className="text-xs">Planned visit</p>}
                  {pin.routeSampleId && <p className="text-xs">Linked to a recorded route point</p>}
                    {pin.moderationState !== 'hidden' && <Link className="mt-2 inline-block text-sm font-semibold text-primary underline underline-offset-4" to={'/explore/map?source=' + encodeURIComponent(pin.id)}>Share as map spot</Link>}
                    <PinControls
                      tripId={activeTrip.id}
                      pin={pin}
                      first={i === 0}
                      last={i === pins.length - 1}
                      onEdit={() => setEditingPin(pin)}
                    />

                </JournalEntry>
              })}
            </section>
          })}
          <p className="journal-empty">{filter ? 'No matching entries' : 'Your diary is empty. Add your first memory, note or useful travel tip.'}</p>
        </section>
          {activeTrip.planDays && (
            <ItineraryPlan key={activeTrip.id + ':' + activeTrip.currentDay} trip={activeTrip} onRecord={setRecordStop} />
          )}


      </>}
      <section id="trip-tools" tabIndex={-1} className="journal-tools" aria-label="Trip tools">
        <div className="flex flex-wrap items-end justify-center gap-3">
          <p role="status" className="self-center text-sm">{isRecording || trackingStatus !== 'paused' ? trackingLabels[trackingStatus] : 'GPS paused'}{isRecording && trackingAccuracy != null && ' · GPS accuracy ' + Math.round(trackingAccuracy) + ' m'}</p>
          <label className="text-xs font-semibold text-on-surface-variant">GPS accuracy mode<select value={trackingMode} onChange={event=>setTrackingMode(event.target.value)} className="mt-1 block rounded-md text-sm"><option disabled value="">Select mode</option>{Object.entries(TRACKING_MODES).map(([mode,config])=><option key={mode} value={mode}>{config.title}</option>)}</select></label>
          {isRecording?<button className="action gap-2" onClick={pauseRecording}><Pause size={16}/>Pause tracking</button>:<button className="action action-primary gap-2" onClick={resumeRecording}><Play size={16}/>Start tracking my day</button>}
          <button className="action gap-2" onClick={handleFinishTrip}><CheckCircle size={16}/>Finish trip</button>

        </div>
        <div className="mt-3 flex flex-wrap justify-center gap-2">
            {!isRecording && (
              <div className="flex flex-wrap justify-end gap-2">
                {activeTrip.currentDay > 1 && <button onClick={handleUndoDay} className="action text-xs">Undo last day</button>}
                <button onClick={endDay} className="action">
                  End day {activeTrip.currentDay} & start next
                </button>
              </div>
            )}

          <Link to={'/trip/' + activeTrip.id} className="action">Manage diary / cancel trip</Link>
        </div>
        <QuickPins key={activeTrip.id} trip={activeTrip}/>
      </section>

      {entryType && (
        <AddPinSheet
          isOpen
          initialType={entryType}
          onClose={() => setEntryType(null)}
          currentDay={activeTrip.currentDay}
        />
      )}
      {editingPin && activeTrip.pins.some((pin) => pin.id === editingPin.id) && (
        <AddPinSheet
          key={editingPin.id}
          isOpen
          tripId={activeTrip.id}
          pin={editingPin}
          currentDay={editingPin.day}
          onClose={() => setEditingPin(null)}
        />
      )}
      {recordStop && (
        <AddPinSheet key={recordStop.id} isOpen tripId={activeTrip.id} plannedStop={recordStop} currentDay={activeTrip.currentDay} onClose={() => setRecordStop(null)} />
      )}
    </main>
  )
}

function StartDiary() {
  const startTrip = useStore(state => state.startTrip)
  const { draft, update, ready, error, clear } = useEditorDraft('new-diary', () => ({ title: '', destination: '' }))
  const { title, destination } = draft
  const [busy, setBusy] = useState(false)
  async function handleStartTrip(event) {
    event.preventDefault()
    if (!ready || busy || !title.trim() || !destination.trim()) return
    setBusy(true)
    const saved = await startTrip({ title: title.trim(), destination: destination.trim(), startDate: new Date().toISOString() })
    if (saved) await clear()
    else setBusy(false)
  }

    return (
      <main className="journal-page journal-book journal-start font-body min-h-[100dvh] pb-24 flex flex-col">
        <nav className="p-6 flex items-center">
          <Link
            to="/"
            aria-label="Back to Home"
            className="w-10 h-10 rounded-full bg-surface-container flex items-center justify-center"
          >
            <ChevronLeft size={20} />
          </Link>
        </nav>

        <div className="flex-1 flex flex-col items-center justify-center p-6 text-center max-w-md mx-auto">
          <div className="w-16 h-16 bg-primary/10 rounded-[2rem] flex items-center justify-center mb-4 rotate-3 shadow-sm border border-primary/20">
            <MapIcon size={40} className="text-primary -rotate-3" />
          </div>

          <h1 className="text-4xl font-display font-black tracking-tight mb-4">
            Ready to hit the road?
          </h1>
          <p className="text-on-surface-variant font-serif text-lg leading-relaxed mb-6">
            Keep a private diary of places you visit and tips for the next traveller.
          </p>

          <form onSubmit={handleStartTrip} className="journal-panel p-5 w-full space-y-4 text-left">
            <p role="status" className="text-sm text-on-surface-variant">{error || (ready ? "Unfinished details are saved on this device." : "Opening your draft...")}</p>
            <fieldset disabled={!ready || busy} className="space-y-4">
            <label className="block font-semibold">
              Trip name
              <input
                required
                maxLength={120}
                value={title}
                onChange={(event) => update('title', event.target.value)}
                className="mt-1 block w-full rounded-md"
              />
            </label>
            <label className="block font-semibold">
              Destination
              <input
                required
                maxLength={160}
                value={destination}
                onChange={(event) => update('destination', event.target.value)}
                className="mt-1 block w-full rounded-md"
              />
            </label>
            <button
              disabled={busy || !title.trim() || !destination.trim()}
              className="w-full py-5 bg-primary text-white font-bold rounded-2xl shadow-xl shadow-primary/30 flex items-center justify-center gap-3 hover:bg-primary-container active:scale-[0.98] transition-all"
            >
              <Play size={20} fill="currentColor" />
              Start trip diary
            </button>
            </fieldset>
          </form>

          <p className="text-xs text-on-surface-variant mt-6 max-w-xs">
            Location tracking is strictly opt-in and is only active while you are logging a trip.
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-3">
            <Link to="/plan/new" className="action">Plan a future trip</Link>
            <Link to="/ledger?tab=future" className="action">Upcoming plans</Link>
          </div>
        </div>
      </main>
    )
}
