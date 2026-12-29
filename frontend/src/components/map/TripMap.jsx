import { useEffect, useMemo, useRef, useState } from 'react'
import { MapContainer, TileLayer, Marker, Popup, Polyline, Circle, CircleMarker, useMap } from 'react-leaflet'
import { LocateFixed, Maximize2 } from 'lucide-react'
import L from 'leaflet'
import { useStore } from '../../store/useStore'
import { formatDistance, normalizeRouteSamples, segmentPositions, summarizeRoute, validCoordinate } from '../../utils/routeGeometry'
import { evaluatePosition, interruptTracking, locationErrorMessage, newTrackingSession, TRACKING_MODES } from '../../utils/routeTracking'
import { defaultCenter, mapAttribution, mapTileUrl } from './mapConfig'
import DirectionsLink from '../common/DirectionsLink'
import MapSize from './MapSize'
import markerIcon from 'leaflet/dist/images/marker-icon.png'
import markerIcon2x from 'leaflet/dist/images/marker-icon-2x.png'
import markerShadow from 'leaflet/dist/images/marker-shadow.png'

const pinIcon = L.icon({
  iconUrl: markerIcon, iconRetinaUrl: markerIcon2x, shadowUrl: markerShadow, iconSize:[25,41],iconAnchor:[12,41],popupAnchor:[1,-34],shadowSize:[41,41],
})

const segmentColors = ['#075acb', '#07817a', '#9253c1', '#a45116']

// Let one-finger swipes scroll the diary. Full map restores map gestures.
function MapGestures({interactive}) {
  const map = useMap()
  useEffect(() => {
    for (const handler of [map.dragging,map.touchZoom,map.scrollWheelZoom,map.doubleClickZoom]) {
      if (interactive) handler.enable()
      else handler.disable()
    }
  },[interactive,map])
  return null
}

function LocationTracker({ mode, onPosition }) {
  const map = useMap()
  const addRoutePoint = useStore(state => state.addRoutePoint)
  const pauseRecording = useStore(state => state.pauseRecording)
  const setTrackingStatus = useStore(state => state.setTrackingStatus)
  useEffect(() => {
    let active = true
    let centered = false
    let tracker = newTrackingSession()
    const config = TRACKING_MODES[mode] || TRACKING_MODES.balanced
    const pauseIfHidden = () => {
      if (document.hidden && useStore.getState().isRecording) {
        pauseRecording('hidden')
        useStore.setState({ notice: 'Tracking paused while the trip screen was hidden. Resume when ready.' })
      }
    }
    const fail = error => {
      if (!active || !useStore.getState().isRecording) return
      if (error?.code === 1) {
        pauseRecording('denied')
        useStore.setState({ notice: locationErrorMessage(error) })
      } else {
        tracker = interruptTracking(tracker)
        setTrackingStatus('interrupted')
      }
    }
    if (!navigator.geolocation || document.hidden) {
      pauseRecording(document.hidden ? 'hidden' : 'unavailable')
      useStore.setState({ notice: 'Location tracking is unavailable. You can still add manual places.' })
      return
    }
    document.addEventListener('visibilitychange', pauseIfHidden)
    setTrackingStatus('locating')
    let watchId
    try {
      watchId = navigator.geolocation.watchPosition(position => {
        if (!active || !useStore.getState().isRecording || document.hidden) return
        const result = evaluatePosition(tracker, position, mode)
        tracker = result.state
        setTrackingStatus(result.status, result.accuracy)
        if (result.sample) {
          onPosition(result.sample)
          void addRoutePoint(result.sample)
          if (!centered) {
            map.setView([result.sample.lat, result.sample.lng], 15, { animate: false })
            centered = true
          }
        }
      }, fail, { enableHighAccuracy: config.highAccuracy, maximumAge: 10_000, timeout: 20_000 })
    } catch (error) {
      pauseRecording('unavailable')
      useStore.setState({ notice: locationErrorMessage(error) })
    }
    return () => {
      active = false
      document.removeEventListener('visibilitychange', pauseIfHidden)
      if (watchId != null) navigator.geolocation.clearWatch(watchId)
    }
  }, [map, addRoutePoint, pauseRecording, setTrackingStatus, mode, onPosition])
  return null
}

function FitViewport({ positions, fitKey }) {
  const map = useMap()
  const fitted = useRef(null)
  useEffect(() => {
    if (!positions.length || fitted.current === fitKey) return
    fitted.current = fitKey
    if (positions.length === 1) map.setView(positions[0], 15, { animate: false })
    else map.fitBounds(L.latLngBounds(positions), { padding: [35, 35], maxZoom: 16, animate: false })
  }, [map, positions, fitKey])
  return null
}

function LocateControl({ location, onLocation, onFit }) {
  const map = useMap()
  const [locating, setLocating] = useState(false)
  const [message, setMessage] = useState('')
  const active = useRef(true)
  useEffect(() => {
    active.current = true
    return () => { active.current = false }
  }, [])

  function locate() {
    if (!navigator.geolocation) {
      setMessage('Location is unavailable in this browser.')
      return
    }
    setLocating(true)
    setMessage('')
    const fail = error => {
      if (!active.current) return
      setLocating(false)
      setMessage(locationErrorMessage(error))
    }
    try {
      navigator.geolocation.getCurrentPosition(position => {
        if (!active.current) return
        const { latitude: lat, longitude: lng, accuracy } = position.coords
        if (!validCoordinate(lat, lng)) return fail()
        onLocation({ lat, lng, accuracy })
        map.setView([lat, lng], accuracy > 1000 ? 11 : 16)
        setLocating(false)
        setMessage(Number.isFinite(accuracy) ? 'Current location · ±' + Math.round(accuracy) + ' m' : 'Current location')
      }, fail, { enableHighAccuracy: true, maximumAge: 10_000, timeout: 20_000 })
    } catch (error) {
      fail(error)
    }
  }

  return (
    <>
      <div className={`absolute right-3 z-[500] flex flex-col gap-2 bottom-6`}>
        <button type="button" aria-label="Fit recorded route" title="Fit recorded route" className="rounded-xl bg-surface p-3 text-primary shadow-lg" onClick={onFit}>
          <Maximize2 size={19} />
        </button>
        <button type="button" aria-label="Get current location" title="Get current location"
          disabled={locating} className="rounded-xl bg-surface p-3 text-primary shadow-lg disabled:opacity-60" onClick={locate}>
          <LocateFixed size={22} className={locating ? 'animate-pulse' : ''} />
        </button>
      </div>
      {message && <p role="status" className="absolute top-1/2 left-3 right-16 z-[500] rounded-lg bg-surface/95 p-2 text-xs text-on-surface shadow-md">{message}</p>}
      {location && validCoordinate(location.lat, location.lng) && (
        <>
          {Number.isFinite(location.accuracy) && location.accuracy > 0 &&
            <Circle center={[location.lat, location.lng]} radius={location.accuracy} pathOptions={{ color: '#1678db', fillOpacity: 0.12, weight: 1 }} />}
          <CircleMarker center={[location.lat, location.lng]} radius={8} pathOptions={{ color: 'white', fillColor: '#1678db', weight: 3, fillOpacity: 1 }}>
            <Popup>Your current location</Popup>
          </CircleMarker>
        </>
      )}
    </>
  )
}

function TileBackground({ onUnavailable }) {
  const handlers = useMemo(() => ({ tileerror: () => onUnavailable(true), tileload: () => onUnavailable(false) }), [onUnavailable])
  return <TileLayer attribution={mapAttribution} url={mapTileUrl} eventHandlers={handlers} />
}

export default function TripMap({ interactive = true, isRecording, route = [], routeSamples, pins = [], currentDay, trackingMode = 'balanced', destination = '' }) {
  const [selectedDay, setSelectedDay] = useState('all')
  const [fitToken, setFitToken] = useState(0)
  const [location, setLocation] = useState(null)
  const [tilesUnavailable, setTilesUnavailable] = useState(false)
  const [offline, setOffline] = useState(() => !navigator.onLine)
  useEffect(() => {
    const update = () => setOffline(!navigator.onLine)
    window.addEventListener('online', update)
    window.addEventListener('offline', update)
    return () => {
      window.removeEventListener('online', update)
      window.removeEventListener('offline', update)
    }
  }, [])

  const samples = useMemo(() => normalizeRouteSamples(routeSamples, route), [routeSamples, route])
  const summary = useMemo(() => summarizeRoute(samples), [samples])
  const availableDays = [...new Set([
    ...summary.days.keys(),
    ...pins.map(pin => Number.isInteger(pin.day) && pin.day > 0 ? String(pin.day) : 'earlier'),
    ...(currentDay ? [String(currentDay)] : []),
  ])].sort((a, b) => a === 'earlier' ? 1 : b === 'earlier' ? -1 : Number(a) - Number(b))
  const day = selectedDay === 'all' || availableDays.includes(selectedDay) ? selectedDay : 'all'
  const segments = day === 'all' ? summary.segments : summary.days.get(day) || []
  const displayedPins = pins.filter(pin => validCoordinate(pin.lat, pin.lng) &&
    (day === 'all' || (day === 'earlier' ? !pin.day : String(pin.day) === day)))
  const selectedDistance = segments.reduce((sum, segment) => sum + segment.meters, 0)
  const positions = [...segments.flatMap(segment => segmentPositions(segment.samples)), ...displayedPins.map(pin => [pin.lat, pin.lng])]
  const fitKey = day + ':' + fitToken

  return (
    <div className="w-full h-full rounded-[12px] overflow-hidden shadow-sm relative z-0">
      <MapContainer center={positions[0] || defaultCenter} zoom={positions.length ? 15 : 4}
        style={{ height: '100%', width: '100%' }} zoomControl={false}>
        <MapSize />
        <MapGestures interactive={interactive}/>
        <TileBackground onUnavailable={setTilesUnavailable} />
        <FitViewport positions={positions} fitKey={fitKey} />
        {isRecording && <LocationTracker mode={trackingMode} onPosition={setLocation} />}
        {segments.map((segment, index) => segment.samples.length > 1 ? (
          <Polyline key={segment.day + ':' + index} positions={segmentPositions(segment.samples)}
            pathOptions={{ color: segmentColors[((segment.day || 1) - 1) % segmentColors.length], weight: 4, opacity: 0.8 }} />
        ) : (
          <CircleMarker key={segment.day + ':' + index} center={[segment.samples[0].lat, segment.samples[0].lng]}
            radius={4} pathOptions={{ color: '#075acb', fillOpacity: 0.8 }} />
        ))}
        {displayedPins.map(pin => (
          <Marker icon={pinIcon} key={pin.id} position={[pin.lat, pin.lng]} alt={pin.title} title={pin.title}>
            <Popup>
              <h4 className="font-bold text-sm text-primary">{pin.title}</h4>
              <p className="text-xs">{pin.locationName || pin.note}</p>
              <p className="text-xs">Day {pin.day || 'unknown'}{pin.routeSampleId ? ' · Recorded route point' : ''}</p>
              <DirectionsLink pin={pin} destination={destination} />
            </Popup>
          </Marker>
        ))}
        <LocateControl location={location} onLocation={setLocation} onFit={() => setFitToken(value => value + 1)} />
      </MapContainer>
      <div className={`absolute left-3 z-[450] max-w-[65%] rounded-[12px] bg-surface/95 p-3 text-on-surface shadow-lg bottom-6`} role="region" aria-label="Recorded route summary">
        <p className="text-xs font-semibold text-on-surface-variant">Recorded distance</p>
        <p className="text-xl font-bold text-primary">{formatDistance(selectedDistance)}</p>
        <p className="text-[10px] text-on-surface-variant">Total {formatDistance(summary.meters)} · {segments.length} {segments.length === 1 ? 'segment' : 'segments'}</p>
        <p className="text-[10px] text-on-surface-variant">GPS estimate · gaps excluded</p>
        <label className="block mt-2 text-xs font-semibold">
          <span className="sr-only">Route day</span>
          <select value={day} onChange={event => setSelectedDay(event.target.value)} className="w-full rounded-md py-1 text-xs">
            <option value="all">All days</option>
            {availableDays.map(value => <option key={value} value={value}>{value === 'earlier' ? 'Earlier route (day unknown)' : 'Day ' + value}</option>)}
          </select>
        </label>
        {summary.days.has('earlier') && (day === 'earlier' || day === 'all') && <p className="mt-1 text-[10px] text-on-surface-variant">Earlier route gaps and dates are unknown.</p>}
        {(offline || tilesUnavailable) && <p className="mt-1 text-[10px] text-on-surface-variant">Map background unavailable. Recorded paths remain visible.</p>}
      </div>
    </div>
  )
}
