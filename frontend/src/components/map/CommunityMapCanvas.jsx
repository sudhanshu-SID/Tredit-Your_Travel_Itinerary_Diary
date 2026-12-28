import { useCallback, useEffect, useState } from 'react'
import { MapContainer, TileLayer, CircleMarker, Tooltip, useMap, useMapEvents } from 'react-leaflet'
import MapSize from './MapSize'
import { defaultCenter, mapAttribution, mapTileUrl } from './mapConfig'
import { validCoordinate } from '../../utils/routeGeometry'

const colors = { water: '#0056d2', waste: '#237b48', transport: '#a34b06', 'local-economy': '#7952a3', wildlife: '#187e70', culture: '#9f3b54', stays: '#986419', accessibility: '#415eaf' }
const wrap = value => ((value + 180) % 360 + 360) % 360 - 180

function MapEvents({ center, onViewport, picking, onPick }) {
  const map = useMap()
  const report = useCallback(() => {
    const bounds = map.getBounds()
    const span = bounds.getEast() - bounds.getWest()
    const west = span >= 360 ? -180 : wrap(bounds.getWest())
    const east = span >= 360 ? 180 : wrap(bounds.getEast())
    onViewport({ bbox: [Math.max(-90, bounds.getSouth()), west, Math.min(90, bounds.getNorth()), east].map(value => value.toFixed(5)).join(','), zoom: Math.round(map.getZoom()), center: { lat: map.getCenter().lat, lng: wrap(map.getCenter().lng) } })
  }, [map, onViewport])
  useMapEvents({ moveend: report, resize: report, click(event) {
    if (picking) { const { lat, lng } = event.latlng.wrap(); onPick({ lat, lng }) }
  } })
  useEffect(() => { report() }, [report])
  useEffect(() => {
    if (center) map.setView([center.lat, center.lng], center.zoom, { animate: false })
  }, [center, map])
  return null
}

export default function CommunityMapCanvas({ clusters, center, position, picked, selectedId, onViewport, onSelect, onCluster, picking, onPick, privateMap = false }) {
  const [tilesUnavailable, setTilesUnavailable] = useState(false)
  return (
    <div role="region" aria-label={privateMap?'Personal travel map':'Community spot map'} className="relative isolate h-[42vh] min-h-64 max-h-[620px] overflow-hidden rounded-md border border-outline-variant/40 bg-surface-container-low lg:h-[65vh]">
      <MapContainer center={defaultCenter} zoom={5} minZoom={2} maxZoom={19} maxBounds={[[-85, -180], [85, 180]]} maxBoundsViscosity={1} style={{ height: '100%', width: '100%' }}>
        <MapSize />
        <TileLayer maxZoom={19} url={mapTileUrl} attribution={mapAttribution} noWrap eventHandlers={{ tileerror: () => setTilesUnavailable(true), tileload: () => setTilesUnavailable(false) }} />
        <MapEvents center={center} onViewport={onViewport} picking={picking} onPick={onPick} />
        {clusters.map(item => (
          <CircleMarker key={item.id} center={[item.lat, item.lng]} radius={item.count > 1 ? Math.min(22, 13 + Math.log2(item.count)) : item.spotId === selectedId ? 11 : 7}
            pathOptions={{ color: '#fff', weight: 2, fillColor: item.count > 1 ? '#0040a1' : colors[item.category] || '#0040a1', fillOpacity: 0.95 }}
            eventHandlers={{ click: () => { if (picking) onPick({ lat: item.lat, lng: item.lng }); else if (item.count > 1) onCluster(item); else onSelect(item.spotId,item.kind) } }}>
            {item.count > 1 ? <Tooltip permanent direction="center" className="community-cluster-label" opacity={1}>{item.count}</Tooltip> : <Tooltip direction="top">{item.title}</Tooltip>}
          </CircleMarker>
        ))}
        {position && <CircleMarker center={[position.lat, position.lng]} radius={8} pathOptions={{ color: '#ffffff', weight: 3, fillColor: '#2563eb', fillOpacity: 1 }}><Tooltip>Your location</Tooltip></CircleMarker>}
        {picked && validCoordinate(picked.lat, picked.lng) && <CircleMarker center={[picked.lat, picked.lng]} radius={12} pathOptions={{ color: '#fff', weight: 3, fillColor: '#8542ce', fillOpacity: 1 }}><Tooltip>{privateMap?'Selected private visit':'Selected public spot'}</Tooltip></CircleMarker>}
      </MapContainer>
      {tilesUnavailable && !picking && <p role="status" className="pointer-events-none absolute left-12 top-3 z-[500] max-w-[75%] rounded-md bg-surface px-3 py-2 text-xs text-on-surface shadow-sm">Map background unavailable. You can still use the spot list and coordinates.</p>}
      {picking && <p role="status" className="pointer-events-none absolute left-3 top-3 z-[500] max-w-[70%] rounded-sm bg-[#102b40] px-3 py-2 text-sm font-semibold text-white">{privateMap?'Tap the place you visited':'Tap the place you want to share'}</p>}
    </div>
  )
}
