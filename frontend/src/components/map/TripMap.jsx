import { useEffect } from 'react'
import { MapContainer, TileLayer, Marker, Popup, Polyline, useMap } from 'react-leaflet'
import L from 'leaflet'
import { useStore } from '../../store/useStore'

import markerIcon from 'leaflet/dist/images/marker-icon.png'
import markerIcon2x from 'leaflet/dist/images/marker-icon-2x.png'
import markerShadow from 'leaflet/dist/images/marker-shadow.png'

const pinIcon = new L.Icon.Default({
  iconUrl: markerIcon,
  iconRetinaUrl: markerIcon2x,
  shadowUrl: markerShadow,
  imagePath: '',
})

function LocationTracker() {
  const map = useMap()
  const addRoutePoint = useStore((state) => state.addRoutePoint)
  const pauseRecording = useStore((state) => state.pauseRecording)
  useEffect(() => {
    function unavailable() {
      pauseRecording()
      useStore.setState({ notice: 'Location is unavailable. You can still add a place manually.' })
    }
    if (!navigator.geolocation) {
      unavailable()
      return
    }
    let active = true
    let centered = false
    const watchId = navigator.geolocation.watchPosition(
      (position) => {
        if (!active) return
        const point = [position.coords.latitude, position.coords.longitude]
        addRoutePoint(point)
        if (!centered) {
          map.flyTo(point, 15)
          centered = true
        }
      },
      () => {
        if (active) unavailable()
      },
      { enableHighAccuracy: true, maximumAge: 10000, timeout: 10000 },
    )
    return () => {
      active = false
      navigator.geolocation.clearWatch(watchId)
    }
  }, [map, addRoutePoint, pauseRecording])
  return null
}

function MapSize() {
  const map = useMap()
  useEffect(() => {
    const observer = new ResizeObserver(() => map.invalidateSize())
    observer.observe(map.getContainer())
    return () => observer.disconnect()
  }, [map])
  return null
}

export default function TripMap({ isRecording, route = [], pins = [] }) {
  // Default center (e.g. India)
  const defaultCenter = [20.5937, 78.9629]

  return (
    <div className="w-full h-full rounded-2xl overflow-hidden shadow-sm relative z-0">
      <MapContainer
        center={route.length > 0 ? route[route.length - 1] : defaultCenter}
        zoom={route.length > 0 ? 15 : 4}
        style={{ height: '100%', width: '100%' }}
        zoomControl={false}
      >
        <MapSize />
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OSM</a>'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />

        {isRecording && <LocationTracker />}

        {/* Render the recorded path */}
        {route.length > 1 && (
          <Polyline positions={route} color="#0055ff" weight={4} opacity={0.7} />
        )}

        {/* Render user pins */}
        {pins.map((pin, idx) => {
          if (Number.isFinite(pin.lat) && Number.isFinite(pin.lng)) {
            return (
              <Marker icon={pinIcon} key={pin.id || idx} position={[pin.lat, pin.lng]}>
                <Popup className="font-body">
                  <div className="p-1">
                    <h4 className="font-bold text-sm text-primary mb-1">{pin.title}</h4>
                    <p className="text-xs text-on-surface-variant m-0">{pin.note}</p>
                    {pin.type && (
                      <span className="inline-block mt-2 px-2 py-0.5 bg-primary/10 text-primary text-[10px] rounded uppercase font-bold tracking-wider">
                        {pin.type}
                      </span>
                    )}
                  </div>
                </Popup>
              </Marker>
            )
          }
          return null
        })}
      </MapContainer>
    </div>
  )
}
