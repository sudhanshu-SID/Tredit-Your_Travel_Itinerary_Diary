import DiscoverySort from '../../components/common/DiscoverySort'
import SpotDrafts from './SpotDrafts'
import { useConfirm } from '../../components/common/confirmContext'
import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowLeft, LocateFixed, MapPin, Plus, Search } from 'lucide-react'
import { Link, useSearchParams } from 'react-router-dom'
import { useStore } from '../../store/useStore'
import { listEditors, readEditor, writeEditor, deleteEditor } from '../../store/offlineStorage'
import { tipCategories, tipCategoryLabel } from '../../utils/tipCategories'
import { validCoordinate } from '../../utils/routeGeometry'
import { locationErrorMessage } from '../../utils/routeTracking'
import CommunityMapCanvas from '../../components/map/CommunityMapCanvas'
import SpotDetail from './SpotDetail'
import SpotEditor from './SpotEditor'
import DiscoveryEntry from '../../components/common/DiscoveryEntry'

const editorKey = 'community-spot'
const newDraft = () => ({ id: crypto.randomUUID(), createdAt: Date.now(), title: '', place: '', category: '', advice: '', details: '', observedOn: '', lat: null, lng: null, photo: null, publicLocation: false })
const query = (path, fields) => path + '?' + new URLSearchParams(fields).toString()

export default function CommunityMap() {
  const confirm = useConfirm()
  const { user, trips, accountVerified, syncStatus, loadDiscoveryData, reviewAction, queueSpot, spotQueue, syncingSpotId, spotSyncError, retrySpot, discardSpot } = useStore()
  const online = accountVerified && navigator.onLine && syncStatus !== 'offline'
  const [params, setParams] = useSearchParams()
  const selectedId = params.get('spot') || params.get('pin')
  const diaryPoint = Boolean(params.get('pin'))
  const placeSlug = params.get('place')
  const sourceId = params.get('source')
  const [viewport, setViewport] = useState(null)
  const [center, setCenter] = useState(null)
  const [position, setPosition] = useState(null)
  const [sort,setSort] = useState('helpful')
  const [category, setCategory] = useState('')
  const [search, setSearch] = useState('')
  const [searchResults, setSearchResults] = useState(null)
  const [feed, setFeed] = useState(null)
  const [detail, setDetail] = useState(null)
  const [mine, setMine] = useState(null)
  const [showMine, setShowMine] = useState(false)
  const [revision, setRevision] = useState(0)
  const [editor, setEditor] = useState(null)
  const [draftKey,setDraftKey] = useState(editorKey)
  const [extraDrafts,setExtraDrafts] = useState([])
  const [savedDraft, setSavedDraft] = useState(null)
  const [nearby, setNearby] = useState(null)
  const [picking, setPicking] = useState(false)
  const [locating, setLocating] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const mapRef = useRef(null)
  const panelRef = useRef(null)
  const focused = useRef(null)
  const searchController = useRef(null)
  const sourceHandled = useRef(null)
  const currentEditor = useRef(null)
  useEffect(() => { currentEditor.current = editor }, [editor])
  useEffect(() => () => searchController.current?.abort(), [])
  const refresh = useCallback(() => setRevision(value => value + 1), [])
  const onViewport = useCallback(next => setViewport(current => current?.bbox === next.bbox && current?.zoom === next.zoom ? current : next), [])

  useEffect(() => {
    let active = true
    if (editor) return
    listEditors(user.id,editorKey).then(rows => {
      if (!active) return
      setSavedDraft(rows.find(row=>row.key===editorKey)?.draft || null)
      setExtraDrafts(rows.filter(row=>String(row.key).startsWith(editorKey+':')))
    }).catch(error => setMessage(error.message))
    return () => { active = false }
  }, [user.id, editor])

  useEffect(() => {
    if (!sourceId || sourceHandled.current === sourceId) return
    const trip = trips.find(item => item.createdByUserId === user.id && item.pins?.some(pin => pin.id === sourceId))
    const pin = trip?.pins.find(item => item.id === sourceId)
    if (!pin || pin.moderationState === 'hidden') {
      sourceHandled.current = sourceId
      Promise.resolve().then(() => setMessage('This diary entry is unavailable to share.'))
      return
    }
    sourceHandled.current = sourceId
    readEditor(user.id, editorKey).then(async existing => {
      const draft = existing || { ...newDraft(), sourcePinId: sourceId, title: pin.title, place: pin.locationName || trip.destination, category: pin.tipCategory || '', advice: pin.ethicalNote || '', observedOn: pin.observedOn || '', lat: pin.lat ?? null, lng: pin.lng ?? null }
      await writeEditor(user.id, editorKey, draft)
      setDraftKey(editorKey)
      setEditor(draft)
      setSavedDraft(draft)
      if (existing && existing.sourcePinId !== sourceId) setMessage('Finish your saved spot before sharing another diary entry.')
      if (validCoordinate(draft.lat, draft.lng)) setCenter({ lat: draft.lat, lng: draft.lng, zoom: 15 })
      setParams(current => { const next = new URLSearchParams(current); next.delete('source'); next.delete('spot'); return next }, { replace: true })
    }).catch(error => setMessage(error.message))
  }, [sourceId, trips, user.id, setParams])

  const feedKey = viewport ? query('/spots', { bbox: viewport.bbox, zoom: viewport.zoom, category, sort }) : ''
  useEffect(() => {
    if (!online || !feedKey) return
    const controller = new AbortController()
    const timer = setTimeout(() => {
      loadDiscoveryData(feedKey, controller.signal).then(data => {
        if (!controller.signal.aborted && data) setFeed({ key: feedKey, ...data })
      }).catch(error => { if (!controller.signal.aborted) setFeed({ key: feedKey, error: error.message, clusters: [] }) })
    }, 250)
    return () => { clearTimeout(timer); controller.abort() }
  }, [online, feedKey, revision, spotQueue.length, loadDiscoveryData])

  useEffect(() => {
    if (!online || !placeSlug) return
    const controller = new AbortController()
    loadDiscoveryData('/catalog/' + encodeURIComponent(placeSlug), controller.signal).then(place => {
      if (!controller.signal.aborted && place) setCenter({lat:place.lat,lng:place.lng,zoom:place.zoom})
    }).catch(error=>{if (!controller.signal.aborted) setMessage(error.message)})
    return ()=>controller.abort()
  }, [online,placeSlug,loadDiscoveryData])

  useEffect(() => {
    if (!online || !selectedId) return
    const controller = new AbortController()
    loadDiscoveryData((diaryPoint ? '/discovery/entries/' : '/spots/') + encodeURIComponent(selectedId), controller.signal).then(data => {
      if (controller.signal.aborted || !data) return
      setDetail({ id: selectedId, data })
      if (focused.current !== selectedId && validCoordinate(data.lat,data.lng)) {
        focused.current = selectedId
        setCenter({ lat: data.lat, lng: data.lng, zoom: 15 })
      }
    }).catch(error => { if (!controller.signal.aborted) setDetail({ id: selectedId, error: error.message }) })
    return () => controller.abort()
  }, [online, selectedId, diaryPoint, revision, loadDiscoveryData])

  useEffect(() => {
    if (!online || !showMine) return
    const controller = new AbortController()
    loadDiscoveryData('/spots/mine', controller.signal).then(data => { if (!controller.signal.aborted && data) setMine({ data }) })
      .catch(error => { if (!controller.signal.aborted) setMine({ error: error.message }) })
    return () => controller.abort()
  }, [online, showMine, revision, spotQueue.length, loadDiscoveryData])

  const nearbyKey = editor && editor.category && validCoordinate(editor.lat, editor.lng) ? query('/spots/nearby', { lat: editor.lat, lng: editor.lng, category: editor.category }) : ''
  useEffect(() => {
    if (!online || !nearbyKey) return
    const controller = new AbortController()
    const timer = setTimeout(() => {
      loadDiscoveryData(nearbyKey, controller.signal).then(data => { if (!controller.signal.aborted && data) setNearby({ key: nearbyKey, data }) }).catch(() => {})
    }, 300)
    return () => { clearTimeout(timer); controller.abort() }
  }, [nearbyKey, online, loadDiscoveryData])

  function selectSpot(id, kind = 'spot') {
    setPicking(false)
    if (editor) setEditor(null)
    setParams({ [kind === 'diary' ? 'pin' : 'spot']: id })
    panelRef.current?.scrollIntoView({ block: 'nearest' })
  }
  function closeDetail() {
    focused.current = null
    setParams({})
  }
  function zoomCluster(item) { setCenter({ lat: item.lat, lng: item.lng, zoom: Math.min(19, (viewport?.zoom || 5) + 3) }) }
  async function find(event, order = sort) {
    event?.preventDefault()
    const value = search.trim()
    if (!value) { setSearchResults(null); return }
    searchController.current?.abort()
    const controller = new AbortController()
    searchController.current = controller
    setSearchResults({ places: [], spots: [], loading: online })
    try {
      const [places,spots] = online ? await Promise.all([
        loadDiscoveryData(query('/catalog', {q:value}),controller.signal),
        loadDiscoveryData(query('/spots/search', {q:value,category,sort:order}),controller.signal)
      ]) : [[],[]]
      if (!controller.signal.aborted) setSearchResults({ places: (places || []).map(place=>({...place,title:place.name})), spots: spots || [] })
    } catch (error) {
      if (!controller.signal.aborted) setSearchResults({ places: [], spots: [], error: error.message })
    }
  }
  async function startEditor(key = editorKey) {
    try {
      const draft = await readEditor(user.id, key) || newDraft()
      setDraftKey(key)
      setEditor(draft)
      setPicking(false)
      closeDetail()
      if (validCoordinate(draft.lat, draft.lng)) setCenter({ lat: draft.lat, lng: draft.lng, zoom: 15 })
      panelRef.current?.scrollIntoView({ block: 'nearest' })
    } catch (error) { setMessage(error.message) }
  }
  function patchEditor(changes) {
    const current = currentEditor.current
    if (!current || current.id !== editor?.id) return
    const next = { ...current, ...changes }
    if ('lat' in changes || 'lng' in changes) next.publicLocation = false
    currentEditor.current = next
    setEditor(next)
    if (!next.editing) {
      if(draftKey===editorKey) setSavedDraft(next)
      writeEditor(user.id, draftKey, next).catch(error => setMessage(error.message))
    }
  }
  function pickPoint(point) {
    patchEditor({ lat: Number(point.lat.toFixed(6)), lng: Number(point.lng.toFixed(6)) })
    setPicking(false)
    panelRef.current?.scrollIntoView({ block: 'nearest' })
  }
  function locate(forEditor = false) {
    if (!navigator.geolocation) { setMessage('Location is unavailable on this device. Choose a place manually.'); return }
    setLocating(true)
    navigator.geolocation.getCurrentPosition(result => {
      const point = { lat: result.coords.latitude, lng: result.coords.longitude }
      setLocating(false)
      setPosition(point)
      setCenter({ ...point, zoom: 15 })
      if (forEditor) pickPoint(point)
    }, error => { setLocating(false); setMessage(locationErrorMessage(error)) }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 30000 })
  }
  async function save() {
    setBusy(true)
    try {
      const { editing, ...body } = editor
      delete body.createdAt
      const success = editing ? await reviewAction('/spots/' + body.id, 'PATCH', body, 'Spot updated.', true) : await queueSpot(body)
      if (!success) return
      if (!editing) {
        await deleteEditor(user.id, draftKey)
        if(draftKey===editorKey) setSavedDraft(null)
        setShowMine(true)
        setMessage('Your spot is saved. Check My spots for its publishing status.')
      }
      setEditor(null)
      setPicking(false)
      refresh()
    } catch (error) { setMessage(error.message) } finally { setBusy(false) }
  }
  function editSpot(spot) {
    setEditor({ ...newDraft(), id: spot.id, title: spot.title, place: spot.place, category: spot.category, advice: spot.advice, details: spot.details || '', observedOn: spot.observedOn || '', lat: spot.lat, lng: spot.lng, hasPhoto: spot.hasPhoto, expectedRevision: spot.revision, editing: true })
  }
  async function discardDraft() {
    if (!await confirm({title:'Discard this unfinished spot?',description:'Your locally saved draft will be removed.',confirmLabel:'Discard draft',danger:true})) return
    try { await deleteEditor(user.id, draftKey); setEditor(null); if(draftKey===editorKey) setSavedDraft(null); setPicking(false) }
    catch (error) { setMessage(error.message) }
  }
  async function editQueued(item) {
    if (savedDraft) { setMessage('Finish your current draft before editing a queued spot.'); return }
    try {
      await writeEditor(user.id, editorKey, item.body)
      if (!await discardSpot(item.id)) { await deleteEditor(user.id, editorKey); setMessage('This spot has already started publishing.'); return }
      setDraftKey(editorKey)
      setSavedDraft(item.body)
      setEditor(item.body)
    } catch (error) { setMessage(error.message) }
  }
  const clusters = online && feed?.key === feedKey ? feed.clusters : []
  const currentDetail = online && detail?.id === selectedId ? detail : null

  return (
    <main className="mx-auto max-w-7xl space-y-5 px-4 pb-32 pt-6 sm:px-6">
      <Link to="/explore" className="inline-flex items-center gap-2 text-sm font-semibold text-primary"><ArrowLeft size={16} /> Explore</Link>
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="max-w-xl"><h1 className="text-3xl font-extrabold tracking-tight md:text-4xl">Community map</h1><p className="mt-2 text-sm leading-relaxed text-on-surface-variant">Find refill points, waste facilities, public transport and other useful places shared by travellers. Each helpful vote from another traveller on your original published spot earns one Tredit point.</p></div>
        <div className="flex flex-wrap gap-2"><button className="action" aria-pressed={showMine} onClick={() => { setShowMine(value => !value); closeDetail(); setEditor(null); setPicking(false) }}>My spots{spotQueue.length ? ' (' + spotQueue.length + ' pending)' : ''}</button><button onClick={() => startEditor()} className="inline-flex items-center gap-2 rounded-md bg-primary px-4 py-3 text-sm font-bold text-white"><Plus size={18} />{savedDraft ? 'Resume draft' : 'Add a spot'}</button></div>
      </header>
      {!editor && !selectedId && <SpotDrafts
        rows={savedDraft ? [{key:editorKey,draft:savedDraft}, ...extraDrafts] : extraDrafts}
        onResume={startEditor}
        onAdd={()=>startEditor(savedDraft ? editorKey+':'+crypto.randomUUID() : editorKey)}
      />}
      {!online && <p role="status" className="rounded-md bg-surface-container-low p-3 text-sm">{navigator.onLine ? 'Connect to Tredit to see public spots.' : 'You are offline. Public spots need a connection.'} You can still save a draft or queue a spot for publishing.</p>}
      {message && <div role="status" className="flex justify-between gap-3 rounded-md bg-primary/10 p-3 text-sm"><p>{message}</p><button className="font-semibold text-primary" onClick={() => setMessage('')}>Dismiss</button></div>}
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-3 sm:grid-cols-[1fr_1fr_auto] xl:grid-cols-[1.4fr_1fr_1fr_auto]">
        <form onSubmit={find} className="col-span-full flex min-w-0 items-stretch gap-2 xl:col-span-1"><label className="min-w-0 flex-1 text-sm font-semibold">Find a place or spot<input className="mt-1 block w-full rounded-md border-outline-variant/60 bg-surface-container-lowest text-sm" placeholder="Try Goa or water refill" maxLength={100} value={search} onChange={event => setSearch(event.target.value)} /></label><button type="submit" className="action self-end gap-1.5"><Search size={17} />Search</button></form>
        <div className="col-span-full min-w-0 sm:col-span-1">
          <DiscoverySort value={sort} onChange={value=>{setSort(value);if(searchResults) void find(null,value)}}/>
        </div>
        <label className="min-w-0 text-sm font-semibold">Category<select value={category} onChange={event => { setCategory(event.target.value); searchController.current?.abort(); setSearchResults(null) }} className="mt-1 block w-full rounded-md border-outline-variant/60 bg-surface-container-lowest text-sm min-h-11 truncate"><option value="">All categories</option>{tipCategories.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}</select></label>
        <button onClick={() => locate()} disabled={locating} className="action gap-2"><LocateFixed size={17} />{locating ? 'Locating…' : 'Near me'}</button>
      </div>
      {searchResults && <section className="space-y-2 rounded-md border border-outline-variant/40 p-3" aria-label="Search results"><div className="flex justify-between"><h2 className="font-bold">Search results</h2><button className="text-sm text-primary" onClick={() => { searchController.current?.abort(); setSearchResults(null) }}>Close results</button></div>
        {searchResults.places.map(place => <button key={place.slug} className="action mr-2" onClick={() => { setCenter(place); setSearchResults(null) }}>Go to {place.title}</button>)}
        {searchResults.spots.map(spot => <button key={spot.id} className="block w-full rounded-md p-2 text-left text-sm hover:bg-surface-container-low" onClick={() => { selectSpot(spot.id, spot.kind); setSearchResults(null) }}><strong>{spot.title}</strong><span className="ml-2 text-on-surface-variant">{spot.destination || spot.place} / {spot.votes || 0} helpful</span></button>)}
        {searchResults.loading ? <p className="text-sm">Searching…</p> : searchResults.error ? <p className="text-sm">{searchResults.error}</p> : !searchResults.spots.length && !searchResults.places.length && <p className="text-sm">No matching destinations or public spots. Move the map to explore another area.</p>}
      </section>}
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <div ref={mapRef} className="min-w-0 space-y-2"><CommunityMapCanvas clusters={clusters} center={center} position={position} picked={editor} selectedId={selectedId} onViewport={onViewport} onSelect={selectSpot} onCluster={zoomCluster} picking={picking} onPick={pickPoint} /><p className="text-xs text-on-surface-variant">Move or zoom the map to find more spots. Tap a cluster to zoom in.</p></div>
        <div ref={panelRef} className="min-w-0 space-y-4 rounded-md border border-outline-variant/40 bg-surface-container-lowest p-4 lg:max-h-[65vh] lg:overflow-y-auto">
          {editor ? <SpotEditor key={editor.id} draft={editor} editing={editor.editing} online={online} busy={busy} nearby={online && nearby?.key === nearbyKey ? nearby.data.filter(item => item.id !== editor.id) : []} onChange={patchEditor} onPick={() => { setPicking(true); mapRef.current?.scrollIntoView({ block: 'nearest' }) }} onLocate={() => locate(true)} locating={locating} onSave={save} onClose={async () => {
            if (!editor.editing && (validCoordinate(editor.lat,editor.lng) || editor.category || editor.title || editor.place || editor.advice || editor.details || editor.observedOn || editor.photo || editor.sourcePinId)) {
              setBusy(true)
              try { await writeEditor(user.id,draftKey,editor) }
              catch(error) { setMessage(error.message); return }
              finally { setBusy(false) }
              setMessage('Draft saved on this device. Resume it here when ready.')
            }
            setEditor(null)
            setPicking(false)
          }} onDiscard={discardDraft} onNearby={spot => selectSpot(spot.id)} />
            : selectedId ? currentDetail?.data ? diaryPoint ? <><button className="action" onClick={closeDetail}>Back to spots</button><DiscoveryEntry entry={currentDetail.data} /></> : <SpotDetail key={selectedId} spot={currentDetail.data} online={online} onClose={closeDetail} onEdit={() => editSpot(currentDetail.data)} onRefresh={refresh} /> : <><button className="action" onClick={closeDetail}>Back to spots</button><p role="status">{!online ? 'Connect to open this spot.' : currentDetail?.error || 'Opening spot…'}</p></>
              : showMine ? <section className="space-y-3"><h2 className="text-xl font-extrabold">My spots</h2>{spotSyncError && <p className="text-sm text-secondary">{spotSyncError}</p>}
                {spotQueue.map(item => <div key={item.id} className="space-y-2 rounded-md border border-outline-variant/40 p-3"><h3 className="font-bold">{item.body.title}</h3><p className="text-sm">{syncingSpotId === item.id ? 'Publishing…' : item.error || 'Waiting to publish'}</p><div className="flex flex-wrap gap-2">{item.error && <><button className="action" onClick={() => retrySpot(item.id).catch(error => setMessage(error.message))}>Retry</button><button className="action" onClick={() => editQueued(item)}>Edit queued spot</button></>}<button className="action" disabled={syncingSpotId === item.id} onClick={async () => { if (await confirm({title:'Discard this queued spot?',description:'This spot will no longer be published when you reconnect.',confirmLabel:'Discard spot',danger:true})) discardSpot(item.id).catch(error => setMessage(error.message)) }}>Discard</button></div></div>)}
                {online ? mine?.error ? <p>{mine.error}</p> : mine?.data ? mine.data.length ? mine.data.map(spot => <button key={spot.id} className="block w-full rounded-md border border-outline-variant/40 p-3 text-left hover:bg-surface-container-low" onClick={() => selectSpot(spot.id)}><strong>{spot.title}</strong><p className="text-xs text-on-surface-variant">{spot.place} · {spot.moderationState === 'hidden' || spot.sourceAvailable === false ? 'Hidden' : spot.published ? 'Public' : 'Private'}</p></button>) : <p className="text-sm text-on-surface-variant">Your published spots will appear here.</p> : <p>Loading your spots…</p> : <p className="text-sm">Connect to manage published spots.</p>}</section>
                : <section className="space-y-3"><h2 className="text-xl font-extrabold">Spots in this area</h2>{!online ? <p className="text-sm">Connect to browse fellow travellers' spots.</p> : feed?.key !== feedKey ? <p role="status" className="text-sm">Loading map spots…</p> : feed?.error ? <div><p className="text-sm">{feed.error}</p><button onClick={refresh} className="action mt-2">Retry</button></div> : !clusters.length ? <p className="text-sm text-on-surface-variant">No spots here yet. Know a useful place? Add it for fellow travellers.</p> : clusters.map(item => <button key={item.id} className="flex w-full items-start gap-3 rounded-md border border-outline-variant/40 p-3 text-left transition-colors hover:bg-surface-container-low" onClick={() => item.count > 1 ? zoomCluster(item) : selectSpot(item.spotId,item.kind)}><MapPin size={20} className="mt-0.5 shrink-0 text-primary" /><span className="min-w-0"><strong className="block break-words">{item.count > 1 ? item.count + ' spots in this area' : item.title}</strong><span className="text-xs text-on-surface-variant">{item.count > 1 ? 'Zoom in to explore' : [item.destination, (item.kind === 'diary' ? 'Diary place - ' : '') + tipCategoryLabel(item.category), (item.votes || 0)+' helpful'].filter(Boolean).join(' / ')}</span></span></button>)}{feed?.key === feedKey && feed.truncated && <p className="text-sm">Zoom in to see more results.</p>}</section>}
        </div>
      </div>
    </main>
  )
}
