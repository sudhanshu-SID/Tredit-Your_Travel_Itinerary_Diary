export const tipCategories = [
  { id: 'water', label: 'Water conservation', keywords: 'drinking water refill bottle' },
  { id: 'waste', label: 'Waste management', keywords: 'garbage rubbish trash recycling litter disposal' },
  { id: 'transport', label: 'Public transport', keywords: 'bus train metro transit' },
  { id: 'local-economy', label: 'Local economy', keywords: 'local businesses food restaurant cafe shopping' },
  { id: 'wildlife', label: 'Wildlife protection', keywords: 'animals nature habitat' },
  { id: 'culture', label: 'Cultural respect', keywords: 'customs etiquette heritage photography' },
  { id: 'stays', label: 'Sustainable stays', keywords: 'accommodation guesthouse hotel homestay' },
  { id: 'accessibility', label: 'Accessibility', keywords: 'wheelchair step-free ramp accessible' },
]

export function tipCategoryLabel(category) {
  return tipCategories.find(item => item.id === category)?.label || 'General advice'
}

export function findTravelTips(trips, { query = '', category = '' } = {}) {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
  return trips.filter(trip => trip.visibility === 'published').flatMap(trip =>
    trip.pins.filter(pin => {
      if (!pin.ethicalNote?.trim() || pin.moderationState === 'hidden') return false
      const definition = tipCategories.find(item => item.id === pin.tipCategory)
      const matchesCategory = !category || (category === 'general'
        ? !definition
        : pin.tipCategory === category)
      const text = [pin.title, pin.type, pin.locationName, pin.ethicalNote, definition?.label || 'General advice', definition?.keywords, trip.destination, trip.title, trip.author, pin.sourceAuthor]
        .filter(Boolean).join(' ').toLowerCase()
      return matchesCategory && words.every(word => text.includes(word))
    }).map(pin => ({ trip, pin })),
  )
}
