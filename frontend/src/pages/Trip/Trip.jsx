import QuickPins from '../../components/trip/QuickPins'
import MediaImage from '../../components/common/MediaImage'
import { useConfirm } from '../../components/common/confirmContext'
import { useEffect, useState, lazy, Suspense } from 'react'
import {
  Play,
  MapPin,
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
import { pinPhotoUrl } from '../../utils/pinPhotoUrl'
import ItineraryPlan from '../../components/trip/ItineraryPlan'
import { TRACKING_MODES } from '../../utils/routeTracking'
import { normalizeRouteSamples } from '../../utils/routeGeometry'
import DirectionsLink from '../../components/common/DirectionsLink'
import { tipCategoryLabel } from '../../utils/tipCategories'
import TipTrust from '../../components/common/TipTrust'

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
  const [viewMode, setViewMode] = useState('split') // 'split', 'map', 'timeline'
  const [isSheetOpen, setIsSheetOpen] = useState(false)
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

  // ACTIVE TRIP DASHBOARD
  return (
    <main className="journal-page text-on-surface min-h-[100dvh] pb-24">
      <header className="space-y-4 border-b border-outline-variant/40 px-4 py-4 md:px-6 md:flex md:flex-wrap md:justify-between md:items-end md:gap-4 md:space-y-0">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-primary">Day {activeTrip.currentDay} | Active diary</p>
          <h1 className="mt-1 break-words text-2xl font-extrabold md:text-3xl">{activeTrip.title}</h1>
          <p className="mt-1 text-sm text-on-surface-variant">{activeTrip.destination}</p>
          <p role="status" className="mt-2 flex items-center gap-2 text-sm font-medium"><span className={`h-2.5 w-2.5 rounded-full ${isRecording?'bg-red-600':'bg-amber-500'}`}/>{isRecording?trackingLabels[trackingStatus]||'Recording':trackingLabels[trackingStatus]||'Paused'}{isRecording&&trackingAccuracy!=null&&' | GPS accuracy '+Math.round(trackingAccuracy)+' m'}</p>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <label className="text-xs font-semibold text-on-surface-variant">GPS accuracy mode<select value={trackingMode} onChange={event=>setTrackingMode(event.target.value)} className="mt-1 block rounded-md text-sm"><option disabled value="">Select mode</option>{Object.entries(TRACKING_MODES).map(([mode,config])=><option key={mode} value={mode}>{config.title}</option>)}</select></label>
          {isRecording?<button className="action gap-2" onClick={pauseRecording}><Pause size={16}/>Pause tracking</button>:<button className="action action-primary gap-2" onClick={resumeRecording}><Play size={16}/>Start tracking my day</button>}
          <button className="action gap-2" onClick={handleFinishTrip}><CheckCircle size={16}/>Finish trip</button>
        </div>
      </header>
      <QuickPins key={activeTrip.id} trip={activeTrip}/>
      {paging&&accountVerified&&activeTrip.routeComplete===false&&<p className="px-4 py-2 text-sm text-on-surface-variant" role="status">Showing the recorded route available on this device. <button className="action ml-2" onClick={()=>void loadRoute(activeTrip.id)}>Refresh route</button></p>}
      <div className="px-4 py-3 flex flex-wrap items-center justify-between gap-2 md:px-6">
        <div className="flex gap-2" role="group" aria-label="Diary view">
          <button className="action gap-1" aria-label="Map and timeline" aria-pressed={viewMode==='split'} onClick={()=>setViewMode('split')}><List size={17}/>Map & entries</button>
          <button className="action gap-1" aria-label="Full map" aria-pressed={viewMode==='map'} onClick={()=>setViewMode('map')}><MapIcon size={17}/>Map only</button>
        </div>
        <button aria-label="Add a pin" className="action action-primary gap-1.5" onClick={()=>setIsSheetOpen(true)}><Plus size={18}/>Add a pin</button>
      </div>
      <div className={`relative mx-4 md:mx-6 overflow-hidden rounded-[12px] border border-outline-variant/50 ${viewMode==='map'?'h-[65dvh]':'h-[42dvh] min-h-[260px] md:h-[48dvh]'}`}>
        <Suspense fallback={<div role="status" className="h-full bg-surface-container-low p-4">Opening route map...</div>}>
          <TripMap isRecording={isRecording} route={activeTrip?.route} routeSamples={activeTrip?.routeSamples} pins={activeTrip?.pins} currentDay={activeTrip.currentDay} trackingMode={trackingMode} destination={activeTrip.destination}/>
        </Suspense>
      </div>
      {/* Timeline Section */}
      <div
        className={`flex-1 bg-surface relative z-10 transition-all duration-500 ease-in-out flex flex-col ${viewMode === 'map' ? 'hidden' : ''}`}
      >
        {/* Timeline Content */}
        <div className="flex-1 px-4 md:px-6 pt-5 pb-10">
          <div className="flex flex-wrap justify-between items-center gap-3 mb-5">
            <h2 className="text-2xl font-extrabold">Diary entries</h2>
            {!isRecording && (
              <div className="flex flex-wrap justify-end gap-2">
                {activeTrip.currentDay > 1 && <button onClick={handleUndoDay} className="action text-xs">Undo last day</button>}
                <button onClick={endDay} className="action">
                  End day {activeTrip.currentDay} & start next
                </button>
              </div>
            )}
          </div>
          <Link to={'/trip/' + activeTrip.id} className="action mb-5 inline-flex">
            Manage diary / cancel trip
          </Link>
          {activeTrip.planDays && (
            <ItineraryPlan key={activeTrip.id + ':' + activeTrip.currentDay} trip={activeTrip} onRecord={setRecordStop} />
          )}

          <div className="relative border-l-2 border-primary/20 ml-3 space-y-8 pb-12">
            {activeTrip.pins.length === 0 ? (
              <div className="pl-6 text-on-surface-variant italic font-serif opacity-70">
                Your diary is empty. Add your first memory, note or useful travel tip.
              </div>
            ) : (
              // Group pins chronologically (simplest way is just mapping them for now, but we show the day they were added)
              activeTrip.pins.map((pin, i) => (
                <div key={pin.id || i} className="relative pl-6">
                  {/* Timeline Dot */}
                  <div className="absolute -left-[9px] top-1 w-4 h-4 rounded-full bg-primary ring-4 ring-surface" />

                  {/* Content */}
                  <div className="bg-surface-container-lowest rounded-2xl p-4 shadow-sm border border-outline-variant/10">
                    <div className="flex justify-between items-start mb-2">
                      <h4 className="font-bold text-lg">{pin.title}</h4>
                      <div className="flex gap-2">
                        {pin.day && (
                          <span className="text-[10px] uppercase font-bold text-on-surface-variant bg-surface-container px-2 py-0.5 rounded">
                            Day {pin.day}
                          </span>
                        )}
                        <span className="text-[10px] uppercase font-bold text-primary bg-primary/10 px-2 py-0.5 rounded">
                          {pin.type}
                        </span>
                      </div>
                    </div>
                    {pin.note && (
                      <p className="text-on-surface-variant text-sm font-serif">{pin.note}</p>
                    )}

                    {pin.ethicalNote && <div className="mt-2 rounded-md travel-tip p-3"><p className="text-xs font-semibold text-secondary">{tipCategoryLabel(pin.tipCategory)}</p><p className="mt-1 whitespace-pre-wrap break-words text-sm text-on-surface">{pin.ethicalNote}</p></div>}
                    <div className="mt-2"><TipTrust pin={pin} /></div>
                    {pin.planStopId && <p className="mt-2 text-xs text-on-surface-variant">Planned visit</p>}
                    {(Number.isFinite(pin.lat) || pin.locationName) && (
                      <div className="mt-3 flex items-center gap-1 text-xs font-bold text-on-surface-variant/70">
                        <MapPin
                          size={12}
                          className={Number.isFinite(pin.lat) ? 'text-primary' : ''}
                        />
                        {pin.locationName || (pin.locationSource === 'map' ? 'Approximate map location' : pin.routeSampleId ? 'Recorded route location' : 'Saved GPS location')}
                      </div>
                    )}
                    {pin.routeSampleId && <p className="mt-1 text-xs text-on-surface-variant">Linked to a recorded route point</p>}
                    <DirectionsLink pin={pin} destination={activeTrip.destination} className="mt-2" />
                    {pin.hasPhoto && (
                      <MediaImage src={pinPhotoUrl(pin)} alt={pin.title} photo loading="lazy" className="mt-3 max-h-48 rounded-md object-contain" />
                    )}
                    {pin.moderationState !== 'hidden' && <Link className="mt-2 inline-block text-sm font-semibold text-primary underline underline-offset-4" to={'/explore/map?source=' + encodeURIComponent(pin.id)}>Share as map spot</Link>}
                    <PinControls
                      tripId={activeTrip.id}
                      pin={pin}
                      first={activeTrip.pins[i - 1]?.day !== pin.day}
                      last={activeTrip.pins[i + 1]?.day !== pin.day}
                      onEdit={() => setEditingPin(pin)}
                    />
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {isSheetOpen && (
        <AddPinSheet
          isOpen
          onClose={() => setIsSheetOpen(false)}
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
      <main className="journal-page font-body text-on-surface min-h-[100dvh] pb-24 flex flex-col">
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
