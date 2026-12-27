export const specificLabels = {
  water: ['Reported water availability', 'Example: refill tap, ask the host, drinking-water status unknown'],
  waste: ['Waste accepted', 'Example: general waste, recycling, plastic collection'],
  transport: ['Stop or route details', 'Example: bus stop name, route number, operator'],
  'local-economy': ['Local business details', 'Example: food, locally run shop, opening information'],
  wildlife: ['Wildlife or nature guidance', 'Example: marked paths, viewing restrictions'],
  culture: ['Customs or access details', 'Example: photography or entry guidance'],
  stays: ['Responsible stay practices', 'Example: refill access, reusable items, local ownership'],
  accessibility: ['Accessibility details', 'Example: step-free entrance, ramps, accessible toilets'],
}

export function specificLabel(category) { return specificLabels[category]?.[0] || 'Additional details' }
