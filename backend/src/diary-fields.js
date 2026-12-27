export function reject(message, status = 400) {
  throw Object.assign(new Error(message), { status })
}

export function field(value, max, required = false) {
  if (value == null && !required) return ''
  if (typeof value !== 'string' || value.length > max || (required && !value.trim()))
    reject('Check the entry and try again.')
  return value.trim()
}

export function coordinates(lat, lng) {
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180)
    reject('Invalid coordinates.')
}

export function changed(result) {
  if (!result.rowCount) reject('This diary or action is unavailable.', 404)
}

const tipCategories = new Set([
  'water', 'waste', 'transport', 'local-economy', 'wildlife', 'culture', 'stays', 'accessibility',
])

function observationDate(value) {
  if (value == null || value === '') return null
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000')) reject('Choose a valid observation date.')
  const date = new Date(value + 'T00:00:00Z')
  // Allow the next UTC calendar day for travellers already in a later time zone.
  const latest = new Date(Date.now() + 86400000).toISOString().slice(0, 10)
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value || value > latest) reject('Choose the date you visited or checked the place.')
  return value
}

export function pinFields(body, previous = {}) {
  const { lat, lng, type } = body
  if (!['note', 'food', 'spot', 'stay', 'transport'].includes(type)) reject('Choose a pin type.')
  if (lat != null || lng != null) coordinates(lat, lng)
  const { routeSampleId, locationSource, locationAccuracy } = body
  if (routeSampleId != null && (typeof routeSampleId !== 'string' || routeSampleId.length > 64))
    reject('Invalid recorded location.')
  if (locationSource != null && !['gps', 'route', 'map'].includes(locationSource))
    reject('Choose a valid location source.')
  if (locationSource === 'route' && !routeSampleId) reject('Choose a recorded route point.')
  if (locationAccuracy != null && (!Number.isFinite(locationAccuracy) || locationAccuracy < 0 || locationAccuracy > 100000))
    reject('Invalid location accuracy.')
  if (body.shareDirections != null && typeof body.shareDirections !== 'boolean')
    reject('Choose whether to share the saved map point.')
  const ethicalNote = field(body.ethicalNote, 2000)
  const category = body.tipCategory === undefined ? previous.tipCategory : body.tipCategory
  if (category != null && category !== '' && !tipCategories.has(category)) reject('Choose a valid travel tip category.')
  return {
    type,
    lat: lat ?? undefined,
    lng: lng ?? undefined,
    routeSampleId: routeSampleId || undefined,
    locationSource: routeSampleId ? 'route' : lat != null ? locationSource || undefined : undefined,
    locationAccuracy: lat != null ? locationAccuracy ?? undefined : undefined,
    shareDirections: body.shareDirections === true && (lat != null || routeSampleId) ? true : undefined,
    title: field(body.title, 160, true),
    note: field(body.note, 4000),
    locationName: field(body.locationName, 160),
    ethicalNote,
    tipCategory: ethicalNote && category ? category : null,
    observedOn: observationDate(body.observedOn === undefined ? previous.observedOn : body.observedOn),
  }
}
