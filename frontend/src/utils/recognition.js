import { tipCategoryLabel } from './tipCategories.js'

export function cachedContributions(trips, ownerId) {
  return trips.filter(trip => trip.createdByUserId === ownerId && trip.visibility === 'published')
    .flatMap(trip => trip.pins.filter(pin => pin.ethicalNote?.trim() && !pin.sourceAuthor && pin.moderationState !== 'hidden').map(pin => ({
      pinId: pin.id, tripId: trip.id, title: pin.title, tripTitle: trip.title, destination: trip.destination,
      category: pin.tipCategory, timestamp: pin.timestamp, votes: pin.votes || 0, confirmations: pin.confirmations || 0,
    })))
    .sort((a, b) => String(b.timestamp || '').localeCompare(String(a.timestamp || '')))
}

export function contributionSummary(contributions) {
  const categories = new Map()
  let score = 0
  let confirmations = 0
  for (const tip of contributions) {
    const label = tipCategoryLabel(tip.category)
    const group = categories.get(label) || { label, tips: 0, points: 0, confirmations: 0 }
    group.tips++
    group.points += tip.votes || 0
    group.confirmations += tip.confirmations || 0
    categories.set(label, group)
    score += tip.votes || 0
    confirmations += tip.confirmations || 0
  }
  return { score, confirmations, categories: [...categories.values()].sort((a, b) => b.points - a.points || a.label.localeCompare(b.label)) }
}
