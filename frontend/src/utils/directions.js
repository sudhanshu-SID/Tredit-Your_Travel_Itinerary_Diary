import { validCoordinate } from './routeGeometry.js'

export function directionsUrl(pin, destination = '') {
  let target
  if (validCoordinate(pin.lat, pin.lng)) target = pin.lat + ',' + pin.lng
  else if (validCoordinate(pin.directionLat, pin.directionLng)) target = pin.directionLat + ',' + pin.directionLng
  else if (pin.locationName?.trim()) target = [pin.locationName.trim(), (destination || '').trim()].filter(Boolean).join(', ')
  if (!target) return null
  return 'https://www.google.com/maps/dir/?' + new URLSearchParams({ api: '1', destination: target }).toString()
}

export function readerPinPreview(pin) {
  const { lat, lng, routeSampleId: _routeSampleId, locationSource: _locationSource, locationAccuracy: _locationAccuracy,
    shareDirections, planStopId: _planStopId, directionLat: _directionLat, directionLng: _directionLng, ...visible } = pin
  if (shareDirections && validCoordinate(lat, lng))
    return { ...visible, directionLat: lat, directionLng: lng }
  return visible
}
