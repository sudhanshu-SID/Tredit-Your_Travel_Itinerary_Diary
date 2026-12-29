import { preparePhoto } from '../../utils/preparePhoto'
import { useConfirm } from '../common/confirmContext'
import ModalDialog from '../common/ModalDialog'
import { createElement, useState, useEffect, useRef, lazy, Suspense } from 'react'
import { BookOpen, Utensils, Bed, Bus, Camera, MapPin, X, Navigation } from 'lucide-react'
import { useStore } from '../../store/useStore'
import { pinPhotoUrl } from '../../utils/pinPhotoUrl'
import { readEditor, writeEditor, deleteEditor } from '../../store/offlineStorage'
import { normalizeRouteSamples, validCoordinate } from '../../utils/routeGeometry'
import { locationErrorMessage } from '../../utils/routeTracking'
import TipCategorySelect from './TipCategorySelect'

const LocationPicker = lazy(() => import('../map/LocationPicker'))

const prompts = {
  note: [BookOpen, 'A moment I want to remember…'],
  food: [Utensils, 'What did you try?'],
  spot: [MapPin, 'What did you find?'],
  stay: [Bed, 'Where did you wake up?'],
  transport: [Bus, 'How did you get there?'],
}

function sampleLabel(sample, index) {
  const time = sample.timestamp ? new Date(sample.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'Point ' + (index + 1)
  return (sample.day ? 'Day ' + sample.day : 'Earlier route') + ' · ' + time +
    (Number.isFinite(sample.accuracy) ? ' · ±' + Math.round(sample.accuracy) + ' m' : '')
}

export default function AddPinSheet({ isOpen, onClose, currentDay, tripId, pin, plannedStop, quick, initialType }) {
  const confirm = useConfirm()
  const titleRef=useRef(null)
  const addPin = useStore((state) => state.addPin)
  const change = useStore((state) => state.change)
  const ownerId = useStore(state => state.user.id)
  const activeTripId = useStore(state => state.activeTrip?.id)
  const diaryId = tripId || activeTripId
  const diary = useStore(state => state.trips.find(trip => trip.id === diaryId))
  const currentRevision = diary?.revision
  const loadRoute = useStore(state => state.loadRoute)
  // Keep the original :new draft available through New entry. Shortcuts start
  // independent drafts so text, photos and location consent stay with that entry.
  const newKey = initialType ? 'new:' + initialType : 'new'
  const draftKey = quick ? diaryId+':quick:'+quick.clientId : diaryId + ':' + (pin?.id || (plannedStop ? 'visit-' + plannedStop.id : newKey))

  const [title, setTitle] = useState(pin?.title || plannedStop?.title || '')
  const [note, setNote] = useState(pin?.note || '')
  const [ethicalNote, setEthicalNote] = useState(pin?.ethicalNote || '')
  const [tipCategory, setTipCategory] = useState(pin?.tipCategory || '')
  const [observedOn, setObservedOn] = useState(pin?.observedOn || '')
  const now = new Date()
  const today = new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10)
  const [locationName, setLocationName] = useState(pin?.locationName || plannedStop?.locationName || '')
  const [type, setType] = useState(pin?.type || plannedStop?.type || initialType || 'note')
  const [isLocating, setIsLocating] = useState(false)
  const [showPicker, setShowPicker] = useState(false)
  const [loadingRoute, setLoadingRoute] = useState(false)
  const [location, setLocation] = useState(
    Number.isFinite(pin?.lat) ? {
      lat: pin.lat, lng: pin.lng, source: pin.locationSource,
      routeSampleId: pin.routeSampleId, accuracy: pin.locationAccuracy,
    } : null,
  )
  const [shareDirections, setShareDirections] = useState(pin?.shareDirections === true)
  const allSamples = normalizeRouteSamples(diary?.routeSamples, diary?.route).filter(sample => validCoordinate(sample.lat, sample.lng))
  const daySamples = allSamples.filter(sample => sample.day === (pin?.day || currentDay))
  const recordedSamples = (daySamples.length ? daySamples : allSamples).slice(-100)
  const locationRequest = useRef(0)
  useEffect(() => () => { locationRequest.current++ }, [])

  const [photo, setPhoto] = useState(null)
  const [removeExisting, setRemoveExisting] = useState(false)
  const [busy, setBusy] = useState(false)
  const [clientId, setClientId] = useState(() => crypto.randomUUID())
  const [draftReady, setDraftReady] = useState(false)
  const [draftRevision, setDraftRevision] = useState(currentRevision)
  const completed = useRef(false)
  useEffect(() => {
    let mounted = true
    readEditor(ownerId, draftKey).then(draft => {
      if (!mounted) return
      if (draft) {
        setTitle(draft.title)
        setNote(draft.note)
        setEthicalNote(draft.ethicalNote || '')
        setTipCategory(current => draft.tipCategory ?? current)
        setObservedOn(current => draft.observedOn ?? current)
        setLocationName(draft.locationName)
        setType(initialType ?? draft.type ?? 'note')
        setLocation(draft.location)
        setShareDirections(draft.shareDirections === true)
        setPhoto(draft.photo)
        setRemoveExisting(draft.removeExisting)
        setClientId(draft.clientId)
        setDraftRevision(draft.revision ?? null)
      }
      setDraftReady(true)
    }).catch(() => {
      if (mounted) {
        setDraftReady(true)
        useStore.setState({ notice: 'Could not restore the local editor draft.' })
      }
    })
    return () => { mounted = false }
  }, [ownerId, draftKey, initialType])
  useEffect(() => {
    if (!draftReady || completed.current) return
    void writeEditor(ownerId, draftKey, {
      ...(quick && {createdAt:quick.createdAt,day:currentDay}),
      title, note, ethicalNote, tipCategory, observedOn, locationName, type, location, shareDirections, photo, removeExisting, clientId, revision: draftRevision,
    }).catch(() => {
      useStore.setState({ notice: 'The editor draft could not be saved. Check available device storage.' })
    })
  }, [quick, currentDay, ownerId, draftKey, draftReady, title, note, ethicalNote, tipCategory, observedOn, locationName, type, location, shareDirections, photo, removeExisting, clientId, draftRevision])
  useEffect(()=>{if(draftReady)titleRef.current?.focus({preventScroll:true})},[draftReady])
  if (!isOpen) return null

  function chooseLocation(point) {
    setLocation(point)
    // A different point needs its own sharing decision.
    setShareDirections(false)
  }

  const handleGetLocation = () => {
    const request = ++locationRequest.current
    setIsLocating(true)
    const fail = error => {
      if (request !== locationRequest.current) return
      setIsLocating(false)
      useStore.setState({ notice: locationErrorMessage(error) })
    }
    if (!navigator.geolocation) return fail()
    try {
      navigator.geolocation.getCurrentPosition(
        async (pos) => {
          if (request !== locationRequest.current) return
          const { latitude: lat, longitude: lng, accuracy } = pos.coords
          if (!validCoordinate(lat, lng) || !Number.isFinite(accuracy) || accuracy < 0 || accuracy > 100000) return fail()
          setIsLocating(false)
          if (accuracy > 65 && !await confirm({title:'Use an approximate GPS location?',description:'Estimated accuracy: '+Math.round(accuracy)+' metres.',confirmLabel:'Use location'})) return
          if(request===locationRequest.current)chooseLocation({ lat, lng, source: 'gps', accuracy })
        },
        fail,
        { enableHighAccuracy: true, timeout: 20_000, maximumAge: 5000 },
      )
    } catch (error) {
      fail(error)
    }
  }

  function attachRecorded(sample) {
    if (!sample) return
    chooseLocation({ lat: sample.lat, lng: sample.lng, source: sample.id ? 'route' : 'map',
      routeSampleId: sample.id || undefined, accuracy: sample.accuracy ?? undefined })
  }

  async function fetchRoute() {
    setLoadingRoute(true)
    const result = await loadRoute(diaryId)
    setLoadingRoute(false)
    if (!result.samples.length) useStore.setState({ notice: 'No recorded route points are available on this device yet.' })
  }

  const handleSave = async () => {
    if (!title.trim()) {
      useStore.setState({notice:'Enter a title for this diary entry.'})
      return
    }
    if (observedOn && observedOn > today && observedOn !== pin?.observedOn) {
      useStore.setState({ notice: 'Choose the date you visited or checked the place.' })
      return
    }
    if (pin && draftRevision !== currentRevision &&
      !await confirm({title:'Save changes to this entry?',description:'The diary changed since the draft was created. Your draft replaces the current entry.',confirmLabel:'Save changes'})) return

    setBusy(true)
    if (quick && diary.visibility==='published' && !await confirm({title:'Add to published diary?',description:'Other travellers will be able to read this entry.',confirmLabel:'Add entry'})) {setBusy(false);return}
    const values = {
      clientId,
      ...(quick && {draftTime:new Date(quick.createdAt).toISOString()}),
      planStopId: plannedStop?.id,
      photo,
      removePhoto: removeExisting,
      title: title.trim(),
      note: note.trim(),
      ethicalNote: ethicalNote.trim(),
      tipCategory: ethicalNote.trim() ? tipCategory : '',
      observedOn,
      locationName, // Save manual name
      type,
      day: currentDay,
      lat: location?.lat,
      lng: location?.lng,
      routeSampleId: location?.routeSampleId,
      locationSource: location?.source,
      locationAccuracy: location?.accuracy,
      shareDirections: Boolean(location && shareDirections),
      timestamp: new Date().toISOString(),
    }
    const saved = pin
      ? await change('/trips/' + tripId + '/pins/' + pin.id, 'PATCH', values, 'Pin updated.')
      : quick ? await change('/trips/'+diaryId+'/pins','POST',values,'Draft added to diary.')
      : await addPin(values)

    setBusy(false)
    if (!saved) return
    completed.current = true
    await deleteEditor(ownerId, draftKey).catch(() => {})
    setPhoto(null)
    // Reset and close
    setTitle('')
    setNote('')
    setEthicalNote('')
    setTipCategory('')
    setObservedOn('')
    setLocationName('')
    setLocation(null)
    onClose()
  }

  async function discardDraft() {
    if(!await confirm({title:'Discard this editor draft?',description:'Your unfinished edits will be removed.',confirmLabel:'Discard draft',danger:true}))return
    completed.current = true
    try {
      await deleteEditor(ownerId, draftKey)
      onClose()
    } catch {
      completed.current = false
      useStore.setState({ notice: 'Could not discard the local draft. Try again.' })
    }
  }

  return (
    <ModalDialog sheet label={pin ? 'Edit pin' : 'Add a pin'} onClose={onClose} busy={busy}>
        {/* Header */}
        <div className="flex items-center justify-between p-4 border-b border-outline-variant/20">
          <h3 className="font-bold text-lg text-on-surface">{pin ? 'Edit pin' : plannedStop ? 'Record visit' : 'Add to Timeline'}</h3>
          <button
            aria-label="Close"
            onClick={onClose}
            disabled={busy}
            className="action rounded-full !p-2"
          >
            <X size={20} className="text-on-surface-variant" />
          </button>
        </div>

        {/* Form Body */}
        <div className="sheet-body p-4 sm:p-6" inert={!draftReady || busy}>
          {plannedStop && <p className="mb-4 text-sm text-on-surface-variant">Planned for day {plannedStop.day}. Record what you experienced today in your diary.</p>}
          {pin && draftRevision !== currentRevision && (
            <p className="mb-4 text-sm text-secondary">This diary changed since the editor draft was created. Review your edits before saving.</p>
          )}
          {/* Type Selector */}
          <div className="grid grid-cols-5 gap-1 mb-3" role="group" aria-label="Entry type">
            {Object.entries(prompts).map(([t,[Icon]]) => (
              <button
                key={t}
                aria-pressed={type === t}
                onClick={() => setType(t)}
                className={`flex flex-col items-center gap-1 py-2 text-[.68rem] font-semibold capitalize rounded-xl ${
                  type === t
                    ? 'bg-[#205344] text-white'
                    : 'bg-surface-container text-on-surface-variant hover:bg-surface-container-high'
                }`}
              >
                {createElement(Icon,{size:18})}{t}
              </button>
            ))}
          </div>

          <label className="block text-sm font-semibold mb-4">Pin title
            <input ref={titleRef} type="text" maxLength={160} placeholder={prompts[type]?.[1]} className="mt-1 block w-full rounded-md" value={title} onChange={event=>setTitle(event.target.value)} />
          </label>
          <label className="block text-sm font-semibold mb-4">Notes (optional)
            <textarea aria-label="Notes" maxLength={4000} placeholder="One detail you don’t want to forget…" className="mt-1 block w-full rounded-md resize-y" rows={2} value={note} onChange={event=>setNote(event.target.value)} />
          </label>
          <div className="flex flex-col gap-3">
            {location && (
              <div className="space-y-2">
                <p className="text-xs text-primary font-semibold">
                  {location.source === 'route' ? 'Recorded route point attached' : location.source === 'map' ? 'Approximate map position attached' : 'Location attached'}
                  {Number.isFinite(location.accuracy) ? ' · ±' + Math.round(location.accuracy) + ' m' : ''}
                </p>
                <label className="flex items-start gap-2 rounded-xl bg-primary/5 p-3 text-xs">
                  <input type="checkbox" checked={shareDirections} onChange={event => setShareDirections(event.target.checked)} />
                  <span><span className="font-semibold">Allow readers to open this saved map point for directions</span><br />
                    People with access to this diary can see and copy this pin's coordinates. Your recorded route stays private.</span>
                </label>
                <button className="action self-start" disabled={isLocating} onClick={() => chooseLocation(null)}>Remove attached location</button>
              </div>
            )}

            <label className="inline-flex cursor-pointer items-center gap-2 self-start rounded-full border px-4 py-3 text-sm font-semibold focus-within:ring-2">
              <Camera size={18} /> {pin?.hasPhoto ? 'Replace photo' : 'Add photo (optional)'}
              <input
                key={photo ? 'attached' : 'empty'}
                disabled={busy}
                className="sr-only" type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={async event=>{
                  const file=event.target.files[0]
                  if(!file)return
                  setBusy(true)
                  try{
                    setPhoto(await preparePhoto(file))
                    setRemoveExisting(false)
                  }catch(error){
                    useStore.setState({notice:error.message})
                  }finally{setBusy(false)}
                }}
              />
            </label>
            {pin?.hasPhoto && !photo && (
              <div className="flex items-center gap-3">
                {!removeExisting && (
                  <img src={pinPhotoUrl(pin)} alt="Current photo" className="h-16 w-20 object-cover rounded-md" />
                )}
                <button type="button" className="action" onClick={() => setRemoveExisting(!removeExisting)}>
                  {removeExisting ? 'Keep current photo' : 'Remove current photo'}
                </button>
              </div>
            )}
            {photo && (
              <div className="flex items-center gap-3">
                <img
                  src={photo}
                  alt="Selected photo"
                  className="h-16 w-20 object-cover rounded-md"
                />
                <button type="button" className="action" onClick={() => setPhoto(null)}>
                  {pin?.hasPhoto ? 'Discard replacement' : 'Remove photo'}
                </button>
              </div>
            )}
          </div>
          <details className="entry-extra">
            <summary>Place & GPS{locationName || location ? ' · Added' : ''}</summary>
          <div className="flex flex-col gap-3">
            {/* Manual Location Name (Optional) */}
            <div className="flex items-center gap-3 p-3 rounded-xl border border-outline-variant/30 bg-surface-container-lowest">
              <MapPin size={18} className="text-on-surface-variant/50" />
              <input
                type="text"
                maxLength={160}
                aria-label="Place name"
                placeholder="Name of place (e.g. Lazy Dog Cafe)"
                className="bg-transparent border-none focus:outline-none text-sm w-full text-on-surface"
                value={locationName}
                onChange={(e) => setLocationName(e.target.value)}
              />
            </div>

            {/* GPS Location (Strictly Optional) */}
            <button
              className={`flex items-center gap-3 p-3 rounded-xl border transition-colors ${location ? 'border-primary bg-primary/5 text-primary' : 'border-outline-variant/30 text-on-surface-variant bg-surface-container-lowest hover:bg-surface-container-low'}`}
              onClick={handleGetLocation}
              disabled={isLocating}
            >
              <Navigation size={18} className={isLocating ? 'animate-pulse' : ''} />
              <span className="text-sm font-semibold flex-1 text-left">
                {isLocating ? 'Finding you…' : 'Attach current GPS location'}
              </span>
            </button>
            <div className="space-y-2 rounded-xl border border-outline-variant/30 p-3">
              <p className="text-sm font-semibold">Recorded or manual location</p>
              {recordedSamples.length ? (
                <>
                  <button className="action" disabled={isLocating} type="button" onClick={() => attachRecorded(recordedSamples.at(-1))}>Use latest recorded point</button>
                  <label className="block text-xs text-on-surface-variant">
                    Choose a recorded route point{daySamples.length ? ' for this day' : ''}
                    <select aria-label="Recorded route point" disabled={isLocating} className="mt-1 block w-full rounded-md text-sm"
                      value={location?.routeSampleId || ''} onChange={event => {
                        if (event.target.value) attachRecorded(recordedSamples.find((sample, index) => (sample.id || 'cached-' + index) === event.target.value))
                      }}>
                      <option value="">Select a recorded point</option>
                      {recordedSamples.map((sample, index) => <option key={sample.id || index} value={sample.id || 'cached-' + index}>{sampleLabel(sample, index)}</option>)}
                    </select>
                  </label>
                </>
              ) : (
                <button className="action" type="button" disabled={loadingRoute || isLocating} onClick={fetchRoute}>
                  {loadingRoute ? 'Loading route…' : 'Load recorded route points'}
                </button>
              )}
              <button type="button" className="action" disabled={isLocating} onClick={() => setShowPicker(!showPicker)}>
                {showPicker ? 'Close map picker' : 'Choose location on map'}
              </button>
              {showPicker && (
                <Suspense fallback={<p role="status" className="text-sm">Opening map…</p>}>
                  <LocationPicker samples={allSamples} initialLocation={location}
                    onConfirm={point => { chooseLocation(point); setShowPicker(false) }} onCancel={() => setShowPicker(false)} />
                </Suspense>
              )}
              <p className="text-xs text-on-surface-variant">GPS and map coordinates are optional. A place name is enough to save a pin.</p>
            </div>
          </div>
          </details>
          <details className="entry-extra">
            <summary>Travel tip & date{ethicalNote || observedOn ? ' · Added' : ''}</summary>
          <div className="mb-5 space-y-3 rounded-md border border-outline-variant/40 p-3">
            <label className="block text-sm font-semibold">
              Responsible travel tip (optional)
              <textarea
                maxLength={2000}
                value={ethicalNote}
                onChange={(event) => setEthicalNote(event.target.value)}
                placeholder="Where could another traveller refill a bottle or support a local guide?"
                className="mt-2 w-full rounded-md border-outline-variant text-sm"
              />
              {(pin?.votes > 0 || pin?.confirmations > 0) && ethicalNote.trim() !== (pin.ethicalNote || '') && (
                <span className="block mt-1 text-xs text-on-surface-variant">
                  Changing the tip resets its helpful votes and confirmations.
                </span>
              )}
            </label>
            <TipCategorySelect value={tipCategory} onChange={setTipCategory} disabled={!ethicalNote.trim()} />
          </div>
          <label className="mb-5 block text-sm font-semibold text-on-surface">
            Date visited or checked (optional)
            <input type="date" value={observedOn} max={today} onChange={event => setObservedOn(event.target.value)} className="mt-1 block w-full rounded-md border-outline-variant bg-surface-container-lowest text-sm text-on-surface" />
            <span className="mt-1 block text-xs font-normal text-on-surface-variant">This helps travellers understand how current the information is.</span>
          </label>
          </details>
          <button type="button" className="action mt-2 w-full text-error" disabled={!draftReady || busy} onClick={discardDraft}>
            Discard editor draft
          </button>
        </div>

        {/* Footer */}
        <div className="sticky bottom-0 z-10 px-4 py-2 border-t border-outline-variant/20 bg-surface-container-lowest">
          <button
            className="w-full py-3 bg-[#205344] text-white font-bold rounded-full disabled:opacity-60 transition-all active:scale-[0.98]"
            disabled={!draftReady || busy || isLocating || !title.trim()}
            onClick={handleSave}
          >
            {busy ? 'SAVING…' : pin ? 'SAVE CHANGES' : 'ADD TO TIMELINE'}
          </button>
          <p className="mt-2 text-xs text-on-surface-variant">Just a title is enough. Close to save a draft.</p>

        </div>
    </ModalDialog>
  )
}
