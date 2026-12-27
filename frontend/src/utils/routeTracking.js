import { distanceMeters, ROUTE_GAP_MS, validCoordinate } from './routeGeometry.js'

export const TRACKING_MODES = {
  balanced: { title: 'Balanced GPS', highAccuracy: false, interval: 10_000, movement: 20, accuracy: 65 },
  precise: { title: 'Precise GPS', highAccuracy: true, interval: 5_000, movement: 12, accuracy: 35 },
}

export const newTrackingSession = (segmentId = crypto.randomUUID()) => ({
  segmentId, lastAccepted: null, lastReliableAt: null, interrupted: false,
})

export function interruptTracking(state) {
  return { ...state, interrupted: true }
}

export function evaluatePosition(state, position, mode = 'balanced', now = Date.now(), newSegment = () => crypto.randomUUID()) {
  const config = TRACKING_MODES[mode] || TRACKING_MODES.balanced
  const { latitude: lat, longitude: lng, accuracy } = position.coords || {}
  const timestamp = position.timestamp
  if (!validCoordinate(lat, lng) || !Number.isFinite(accuracy) || accuracy < 0 || accuracy > config.accuracy)
    return { state, status: 'weak', accuracy }
  if (!Number.isFinite(timestamp) || now - timestamp > 30_000 || timestamp > now + 10_000)
    return { state, status: 'stale', accuracy }
  if (state.lastReliableAt != null && timestamp <= state.lastReliableAt)
    return { state, status: state.interrupted ? 'interrupted' : 'recording', accuracy }

  const point = { lat, lng, accuracy, timestamp }
  const last = state.lastAccepted
  const gap = state.interrupted || (state.lastReliableAt != null && timestamp - state.lastReliableAt > ROUTE_GAP_MS)
  if (last && !gap) {
    const elapsed = timestamp - last.timestamp
    const distance = distanceMeters(last, point)
    if (elapsed > 0 && distance > 100 && distance / (elapsed / 1000) > 120)
      return { state, status: 'jump', accuracy }
    const minimumMovement = Math.max(config.movement, Math.min(40, Math.max(last.accuracy, accuracy)))
    if (elapsed < config.interval || distance < minimumMovement)
      return { state: { ...state, lastReliableAt: timestamp }, status: 'recording', accuracy }
  }
  const segmentId = last && gap ? newSegment() : state.segmentId
  const nextState = { segmentId, lastAccepted: point, lastReliableAt: timestamp, interrupted: false }
  return {
    state: nextState,
    status: last && gap ? 'recovered' : 'recording',
    accuracy,
    sample: { lat, lng, accuracy, timestamp: new Date(timestamp).toISOString(), segmentId },
  }
}

export function locationErrorMessage(error) {
  if (error?.code === 1) return 'Location permission was denied. You can still enter a place manually or choose a recorded point.'
  if (error?.code === 3) return 'Location request timed out. Move into an open area and try again.'
  return 'Location is unavailable. Try again or enter a place manually.'
}
