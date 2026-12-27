import { useState } from 'react'
import { MapContainer, TileLayer, CircleMarker, Polyline, useMapEvents } from 'react-leaflet'
import MapSize from './MapSize'
import { defaultCenter, mapAttribution, mapTileUrl } from './mapConfig'
import { distanceMeters, segmentPositions, summarizeRoute, validCoordinate } from '../../utils/routeGeometry'

function PickerEvents({ onChoose }) {
  useMapEvents({
    click(event) {
      const { lat, lng } = event.latlng.wrap()
      onChoose({ lat, lng, source: 'map' })
    },
  })
  return null
}

export default function LocationPicker({ samples, initialLocation, onConfirm, onCancel }) {
  const [selected, setSelected] = useState(initialLocation || null)
  const [latitude,setLatitude] = useState(initialLocation?.lat?.toString() || '')
  const [longitude,setLongitude] = useState(initialLocation?.lng?.toString() || '')
  const [snap, setSnap] = useState(true)
  const center = selected || samples.at(-1)
  const summary = summarizeRoute(samples)

  function choose(point) {
    setLatitude(String(point.lat))
    setLongitude(String(point.lng))
    if (snap && samples.length) {
      let nearest
      let distance = 100
      for (const sample of samples) {
        if (!sample.id || !validCoordinate(sample.lat, sample.lng)) continue
        const gap = distanceMeters(point, sample)
        if (gap <= distance) {
          nearest = sample
          distance = gap
        }
      }
      if (nearest) {
        setLatitude(String(nearest.lat))
        setLongitude(String(nearest.lng))
        setSelected({ lat: nearest.lat, lng: nearest.lng, source: 'route', routeSampleId: nearest.id, accuracy: nearest.accuracy })
        return
      }
    }
    setSelected(point)
  }

  function coordinateChange(lat,lng) {
    setLatitude(lat)
    setLongitude(lng)
    if (lat.trim() && lng.trim() && validCoordinate(Number(lat),Number(lng))) {
      setSelected({lat:Number(lat),lng:Number(lng),source:'map'})
    } else setSelected(null)
  }

  return (
    <section className="space-y-3 rounded-xl border border-outline-variant/30 p-3" aria-label="Choose a map location">
      <p className="text-sm font-semibold">Tap a place on the map</p>
      <div className="h-64 overflow-hidden rounded-xl">
        <MapContainer center={center ? [center.lat, center.lng] : defaultCenter} zoom={center ? 14 : 4}
          style={{ width: '100%', height: '100%' }}>
          <MapSize />
          <TileLayer url={mapTileUrl} attribution={mapAttribution} />
          {summary.segments.map((segment, index) => (
            <Polyline key={index} positions={segmentPositions(segment.samples)} color="#075acb" weight={4} />
          ))}
          <PickerEvents onChoose={choose} />
          {selected && <CircleMarker center={[selected.lat, selected.lng]} radius={8} pathOptions={{ color: '#075acb', fillOpacity: 0.9 }} />}
        </MapContainer>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <label className="text-xs font-semibold">Latitude<input className="mt-1 w-full rounded-md" inputMode="decimal" value={latitude} onChange={event=>coordinateChange(event.target.value,longitude)}/></label>
        <label className="text-xs font-semibold">Longitude<input className="mt-1 w-full rounded-md" inputMode="decimal" value={longitude} onChange={event=>coordinateChange(latitude,event.target.value)}/></label>
      </div>
      {samples.length > 0 && (
        <label className="flex items-center gap-2 text-xs">
          <input type="checkbox" checked={snap} onChange={event => setSnap(event.target.checked)} />
          Prefer a nearby recorded route point
        </label>
      )}
      <p className="text-xs text-on-surface-variant">
        {selected ? selected.source === 'route' ? 'Recorded route point selected.' : 'Approximate map position selected.' : 'Select a point before confirming.'}
        {' '}If map tiles are unavailable, you can enter coordinates, use a recorded point or enter the place name.
      </p>
      <div className="flex gap-2">
        <button type="button" className="action" disabled={!selected} onClick={() => onConfirm(selected)}>Use selected location</button>
        <button type="button" className="action" onClick={onCancel}>Cancel</button>
      </div>
    </section>
  )
}
