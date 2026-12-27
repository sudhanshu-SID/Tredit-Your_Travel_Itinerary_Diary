export function planEndDate(start, days) {
  if (typeof start !== 'string' || !start || !Number.isInteger(days) || days < 1) return null
  const date = new Date(start + 'T00:00:00Z')
  if (!Number.isFinite(date.getTime()) || start.startsWith('0000') || date.toISOString().slice(0, 10) !== start) return null
  date.setUTCDate(date.getUTCDate() + days - 1)
  if (date.getUTCFullYear() > 9999) return null
  return date.toISOString().slice(0, 10)
}

export function formatPlanDate(value) {
  if (!value) return ''
  const date = new Date(value + 'T00:00:00Z')
  if (!Number.isFinite(date.getTime())) return 'Date unavailable'
  return new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(date)
}

export function planSummary(trip) {
  const days = trip.planDays || 1
  const duration = days + (days === 1 ? ' day' : ' days')
  if (!trip.planStart) return duration + ' · Dates flexible'
  const end = trip.planEnd || planEndDate(trip.planStart, days)
  return duration + ' · ' + formatPlanDate(trip.planStart) + (days > 1 ? ' – ' + formatPlanDate(end) : '')
}
