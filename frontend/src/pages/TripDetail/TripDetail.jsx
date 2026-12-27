import QuickPins from '../../components/trip/QuickPins'
import MediaImage from '../../components/common/MediaImage'
import { lazy, Suspense, useEffect, useState } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import { ArrowLeft, MapPin } from 'lucide-react'
import { useStore } from '../../store/useStore'
import PinItem from '../../components/common/PinItem'
import SavedEntryActions from '../../components/common/SavedEntryActions'
import TipFeedback from '../../components/common/TipFeedback'
import TipReport from '../../components/common/TipReport'

import DiaryActions from '../../components/trip/DiaryActions'
import DiaryManagement from '../../components/trip/DiaryManagement'
import PinControls from '../../components/trip/PinControls'
import AddPinSheet from '../../components/trip/AddPinSheet'
import ItineraryPlan from '../../components/trip/ItineraryPlan'
import {PlanCollaborators,SharedPlan} from '../../components/trip/PlanCollaboration'
import { readerPinPreview } from '../../utils/directions'

const TripMap = lazy(() => import('../../components/map/TripMap'))

function RecordedRoute({ trip }) {
  const [result, setResult] = useState(null)
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const loadRoute = useStore(state => state.loadRoute)
  async function toggle() {
    if (open || result) {
      setOpen(!open)
      return
    }
    setBusy(true)
    try {
      const loaded = await loadRoute(trip.id)
      setResult(loaded)
      setOpen(true)
    } catch {
      useStore.setState({ notice: 'Could not load the recorded route.' })
    } finally {
      setBusy(false)
    }
  }
  return (
    <section className="my-5">
      <button className="action" aria-expanded={open} disabled={busy} onClick={toggle}>
        {busy ? 'Loading route...' : open ? 'Hide private route' : 'View private route'}
      </button>
      {open && result?.cached && <p className="text-xs mt-2 text-on-surface-variant">Showing the route available on this device. Reconnect for the latest recording.</p>}
      {open && result &&
        (result.samples.length || trip.pins.some((p) => Number.isFinite(p.lat)) ? (
          <div className="mt-3 h-80 sm:h-96">
            <Suspense fallback={<p role="status">Opening map...</p>}>
              <TripMap isRecording={false} routeSamples={result.samples} pins={trip.pins} currentDay={trip.currentDay} destination={trip.destination} />
            </Suspense>
          </div>
        ) : (
          <p className="mt-2">This diary has no recorded locations.</p>
        ))}
    </section>
  )
}

export default function TripDetail() {
  const { id } = useParams()
  const { hash } = useLocation()
  const { user, change, trips, accountVerified, paging, loadDiary, loadDiscoveryData, refreshDiscoveryState } = useStore()
  const trip = trips.find((item) => item.id === id)
  const tripId = trip?.id
  const [editingPin, setEditingPin] = useState(null)
  const [recordStop, setRecordStop] = useState(null)
  const [previewId, setPreviewId] = useState(null)
  const [publishing, setPublishing] = useState(false)
  const [access,setAccess]=useState(null)
  const [detail,setDetail]=useState(null)
  const foreign=Boolean(trip && trip.createdByUserId!==user.id)
  const revision=trip?.revision
  const role=trip?.collaborationRole

  useEffect(() => {
    if (!tripId || !hash.startsWith('#pin-')) return
    const frame = requestAnimationFrame(() => {
      const target = document.getElementById(hash.slice(1))
      target?.scrollIntoView({ block: 'start' })
      target?.focus({ preventScroll: true })
    })
    return () => cancelAnimationFrame(frame)
  }, [hash, tripId, access?.allowed,detail?.ready,trip?.summary])

  useEffect(()=>{
    if(paging||!foreign||!accountVerified||!navigator.onLine)return
    let active=true
    const check=async()=>{
      try {
        const result=await loadDiscoveryData('/trips/'+encodeURIComponent(id)+'/access')
        if(!active||!result)return
        if(result.revision!==revision || (result.role||null)!==(role||null)) await refreshDiscoveryState()
        if(active)setAccess({id,allowed:true})
      }catch(error){if(active)setAccess({id,error:error.message})}
    }
    void check()
    window.addEventListener('focus',check)
    const timer=setInterval(check,60_000)
    return ()=>{active=false;window.removeEventListener('focus',check);clearInterval(timer)}
  },[id,foreign,accountVerified,paging,revision,role,loadDiscoveryData,refreshDiscoveryState])
  useEffect(()=>{
    if(!paging||!accountVerified||!navigator.onLine)return
    let active=true
    const open=async()=>{
      try {
        const loaded=await loadDiary(id)
        if(active&&loaded){setDetail({id,ready:true});setAccess({id,allowed:true})}
      }catch(error){if(active){setDetail({id,error:error.message});setAccess({id,error:error.message})}}
    }
    const check=async()=>{
      const current=useStore.getState().trips.find(trip=>trip.id===id)
      if(!current||current.createdByUserId===user.id)return
      try {
        const data=await loadDiscoveryData('/trips/'+encodeURIComponent(id)+'/access')
        if(!active||!data)return
        if(data.revision!==current.revision||(data.role||null)!==(current.collaborationRole||null)) await open()
        else setAccess({id,allowed:true})
      }catch(error){if(active)setAccess({id,error:error.message})}
    }
    void open()
    window.addEventListener('focus',check)
    const timer=setInterval(check,60000)
    return ()=>{active=false;window.removeEventListener('focus',check);clearInterval(timer)}
  },[id,paging,accountVerified,loadDiary,loadDiscoveryData,user.id])
  if(paging&&accountVerified&&navigator.onLine&&(!trip||trip.summary)&&detail?.id!==id)
    return <main className="journal-page page-shell"><h1>Opening diary...</h1><p role="status">Loading diary entries.</p></main>
  if(trip?.summary)
    return <main className="journal-page page-shell space-y-3"><h1>{trip.title}</h1><p role="status">{detail?.id===id&&detail.error?detail.error:'Connect to download this diary before viewing and editing its entries.'}</p><Link className="action" to="/ledger">My trips</Link></main>
  if(foreign && (!accountVerified || !navigator.onLine || access?.id!==id || !access.allowed))
    return <main className="journal-page page-shell space-y-3"><h1>Shared diary</h1><p role="status">{!navigator.onLine?'Connect to verify shared access.':access?.id===id?access.error:'Checking access...'}</p><Link className="action" to="/explore">Explore</Link></main>

  if (!trip) {
    return (
      <main className="journal-page mx-auto max-w-lg px-6 py-16">
        <h1 className="mb-4 text-3xl font-bold">Diary unavailable</h1>
        {detail?.id===id&&detail.error&&<p role="alert">{detail.error}</p>}
        <Link to="/ledger" className="text-primary underline">
          Open My trips
        </Link>
      </main>
    )
  }
  const own = trip.createdByUserId === user.id
  const preview = own && previewId === trip.id
  if (trip.status === 'draft' && !own && trip.collaborationRole) return <SharedPlan key={trip.id} trip={trip} />
  if (trip.status === 'draft' && own) return (
    <main className="journal-page mx-auto max-w-2xl px-6 pt-8 pb-32">
      <Link to="/ledger?tab=future" className="inline-flex items-center gap-2 text-primary font-semibold">
        <ArrowLeft size={16} /> Upcoming plans
      </Link>
      <header className="py-6">
        <p className="text-sm font-semibold text-primary mb-2">Private trip plan</p>
        <h1 className="text-4xl font-display font-extrabold break-words">{trip.title}</h1>
        <p className="mt-3 flex items-center gap-2 text-on-surface-variant"><MapPin size={16} /> {trip.destination}</p>
      </header>
      <DiaryActions trip={trip} />
      <DiaryManagement key={"management-" + trip.id} trip={trip} />
      <ItineraryPlan key={"itinerary-" + trip.id} trip={trip} />
      <PlanCollaborators trip={trip} />
    </main>
  )

  async function publish() {
    setPublishing(true)
    const saved = await change('/trips/' + trip.id + '/visibility', 'PUT', { published: true }, 'Diary published.')
    setPublishing(false)
    if (saved) setPreviewId(null)
  }

  const groups = new Map(trip.days.map((day) => [day.day, { ...day, pins: [] }]))
  for (const pin of trip.pins) {
    if (preview && pin.moderationState === 'hidden') continue
    const day = pin.day ?? 0
    if (!groups.has(day)) groups.set(day, { day, pins: [] })
    groups.get(day).pins.push(pin)
  }

  return (
    <main className="journal-page mx-auto max-w-2xl px-6 pt-8 pb-32">
      <Link to={own?"/ledger":trip.visibility==="published"?"/explore":"/profile?tab=shared-with-me"} className="inline-flex items-center gap-2 text-primary font-semibold">
        <ArrowLeft size={16} /> {own?"My trips":trip.visibility==="published"?"Explore":"Shared with me"}
      </Link>
      <header className="py-8">
        <h1 className="text-4xl font-display font-extrabold break-words">{trip.title}</h1>
        <p className="mt-3 flex items-center gap-2 text-on-surface-variant">
          <MapPin size={16} />
          {trip.destination}
        </p>
      </header>
      {own && !preview && trip.status === 'archived' && <QuickPins key={trip.id} trip={trip}/>}
      {preview ? (
        <section className="my-5 rounded-2xl bg-surface-container-low p-4 space-y-3">
          <h2 className="font-bold">Reader preview</h2>
          <p className="text-sm text-on-surface-variant">This is what a traveller can read after publication. Your recorded route stays private. Readers get exact saved pin locations only where you enabled sharing for directions.</p>
          {trip.pins.some(pin => pin.moderationState === 'hidden') && <p className="text-sm font-semibold text-secondary">Entries hidden after moderation review are excluded from this preview.</p>}
          <p className="text-sm">{trip.author} · Published diary</p>
          <div className="flex flex-wrap gap-2">
            <button className="action" disabled={publishing} onClick={publish}>{publishing ? 'Publishing…' : 'Publish diary'}</button>
            <button className="action" disabled={publishing} onClick={() => setPreviewId(null)}>Back to editing</button>
          </div>
        </section>
      ) : (
        <>
          <DiaryActions trip={trip} onPreview={() => setPreviewId(trip.id)} />
          {own && <DiaryManagement key={"management-" + trip.id} trip={trip} />}
        </>
      )}
      {own && !preview && trip.status === 'archived' && (
        <RecordedRoute key={"route-" + trip.id} trip={trip} />
      )}
      {trip.coverImage && (
        <MediaImage src={trip.coverImage} alt="" className="w-full h-52 object-cover rounded-2xl mb-8" />
      )}
      {own && !preview && trip.planDays && (
        <ItineraryPlan key={"itinerary-" + trip.id} trip={trip} onRecord={setRecordStop} />
      )}
      {own && !preview && trip.planDays && <h2 className="text-2xl font-bold mb-5">Diary entries</h2>}
      {[...groups.values()]
        .sort((a, b) => (a.day || Infinity) - (b.day || Infinity))
        .map((group) => (
          <section key={group.day} className="mb-8 space-y-3">
            <h2 className="text-2xl font-serif font-semibold">
              {group.day ? `Day ${group.day}` : 'Trip pins'}
              {group.title && ` · ${group.title}`}
            </h2>
            {group.summary && <p>{group.summary}</p>}
            {group.pins.map((pin, index) => (
              <div key={pin.id} id={`pin-${pin.id}`} tabIndex={-1} className="scroll-mt-6 rounded-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary">
                <PinItem pin={preview ? readerPinPreview(pin) : pin} destination={trip.destination} />
                {own && !preview && pin.moderationState !== 'hidden' && <Link className="mt-2 inline-block text-sm font-semibold text-primary underline underline-offset-4" to={'/explore/map?source=' + encodeURIComponent(pin.id)}>Share as map spot</Link>}
                {own && !preview && pin.routeSampleId && <p className="text-xs mt-2 text-on-surface-variant">Linked to a recorded route point</p>}
                {own && !preview && pin.planStopId && (
                  <p className="text-xs mt-2 text-on-surface-variant">
                    Planned stop · {trip.plannedStops?.find(stop => stop.id === pin.planStopId)?.title || 'Original itinerary'}
                  </p>
                )}
                {own && !preview && (
                  <PinControls
                    tripId={trip.id}
                    pin={pin}
                    first={index === 0}
                    last={index === group.pins.length - 1}
                    onEdit={() => setEditingPin(pin)}
                  />
                )}
                {pin.ethicalNote && !pin.sourceAuthor && (trip.visibility === 'published' || preview) && (
                  <div className="mt-2"><TipFeedback pin={pin} own={own} preview={preview} /></div>
                )}
                {!preview && trip.visibility === 'published' && pin.moderationState !== 'hidden' && <div className="mt-2"><SavedEntryActions id={pin.id} /></div>}
                {!own && trip.visibility === 'published' && <TipReport pin={pin} />}
              </div>
            ))}
          </section>
        ))}
      {groups.size === 0 && (
        <p className="text-on-surface-variant">This diary has no entries yet.</p>
      )}
      {own && trip.status === 'active' && (
        <Link to="/trip" className="text-primary underline">
          Continue your diary
        </Link>
      )}
      {own && !preview && editingPin && trip.pins.some((pin) => pin.id === editingPin.id) && (
        <AddPinSheet
          key={editingPin.id}
          isOpen
          tripId={trip.id}
          pin={editingPin}
          currentDay={editingPin.day}
          onClose={() => setEditingPin(null)}
        />
      )}
      {own && trip.status === 'active' && recordStop && (
        <AddPinSheet key={recordStop.id} isOpen tripId={trip.id} plannedStop={recordStop} currentDay={trip.currentDay} onClose={() => setRecordStop(null)} />
      )}
    </main>
  )
}
