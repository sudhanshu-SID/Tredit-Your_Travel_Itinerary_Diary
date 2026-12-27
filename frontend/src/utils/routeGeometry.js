export const ROUTE_GAP_MS = 90_000
const earthRadiusMeters = 6_371_000
const radians = degrees => degrees * Math.PI / 180

export function validCoordinate(lat, lng) {
  return Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180
}

export function distanceMeters(a, b) {
  if (!validCoordinate(a.lat, a.lng) || !validCoordinate(b.lat, b.lng)) return 0
  const latitude = radians(b.lat - a.lat)
  const longitude = radians(b.lng - a.lng)
  const h = Math.sin(latitude / 2) ** 2 +
    Math.cos(radians(a.lat)) * Math.cos(radians(b.lat)) * Math.sin(longitude / 2) ** 2
  return 2 * earthRadiusMeters * Math.asin(Math.sqrt(Math.min(1, Math.max(0, h))))
}

export function normalizeRouteSamples(samples, route = []) {
  if (Array.isArray(samples) && samples.length) return samples
  // Prior versions saved coordinate pairs only. The day and breaks are unknown.
  return (route || []).map(([lat, lng]) => ({
    id: null, lat, lng, day: null, segmentId: null, timestamp: null, accuracy: null,
  }))
}

const timeOf = sample => sample.timestamp ? Date.parse(sample.timestamp) : NaN
const dayOf = sample => Number.isInteger(sample.day) && sample.day > 0 ? sample.day : null

export function splitRoute(samples) {
  const segments = []
  let previous = null
  let segment
  for (const sample of samples) {
    if (!validCoordinate(sample.lat, sample.lng) || (sample.accuracy != null && sample.accuracy > 100)) {
      previous = null
      continue
    }
    const day = dayOf(sample)
    const timestamp = timeOf(sample)
    const last = previous ? timeOf(previous) : NaN
    const elapsed = timestamp - last
    const gap = Number.isFinite(elapsed) && (elapsed > ROUTE_GAP_MS || elapsed < 0 ||
      (elapsed === 0 && previous && distanceMeters(previous, sample) > 0))
    const impossible = previous && Number.isFinite(elapsed) && elapsed > 0 &&
      distanceMeters(previous, sample) / (elapsed / 1000) > 120
    if (!previous || day !== dayOf(previous) || sample.segmentId !== previous.segmentId || gap || impossible) {
      segment = { day, samples: [], meters: 0 }
      segments.push(segment)
    } else {
      segment.meters += distanceMeters(previous, sample)
    }
    segment.samples.push(sample)
    previous = sample
  }
  return segments
}

export function summarizeRoute(samples) {
  const segments = splitRoute(samples)
  const days = new Map()
  for (const segment of segments) {
    const key = segment.day == null ? 'earlier' : String(segment.day)
    const entries = days.get(key) || []
    entries.push(segment)
    days.set(key, entries)
  }
  return {
    segments,
    days,
    meters: segments.reduce((sum, segment) => sum + segment.meters, 0),
  }
}

export function formatDistance(meters) {
  return meters < 1000
    ? Math.round(meters) + ' m'
    : new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 }).format(meters / 1000) + ' km'
}

// Keep short crossings of the international date line short on the map as well.
export function segmentPositions(samples) {
  let previous
  return samples.map(({ lat, lng }) => {
    if (previous != null) {
      while (lng - previous > 180) lng -= 360
      while (lng - previous < -180) lng += 360
    }
    previous = lng
    return [lat, lng]
  })
}
