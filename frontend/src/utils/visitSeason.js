// Suggested windows for outdoor sightseeing, not live forecasts.
// Regional references: audleytravel.com/{india,thailand,usa}/best-time-to-visit,
// japan.travel/en/gc/tips/, himachaltourism.gov.in/destination/manali/,
// australia.com/en-us/facts-and-planning/when-to-go/best-time-to-visit.html
// and ricksteves.com/travel-tips/trip-planning/timing-your-trip.
const cooler = ['Nov – Feb', 'Cooler days make it easier to explore on foot and spend the afternoon outdoors.']
const mild = ['Apr – May · Sep – Oct', 'Spring and early autumn are good for long walks without the peak summer heat.']
const summer = ['Jun – Aug', 'Long daylight hours give you more time for outdoor sightseeing and day trips.']
const hills = ['Apr – May · Oct – Nov', 'Try spring for hillside walks or autumn for clearer views after the monsoon.']
const tropical = ['May – Sep', 'The dry season usually brings less humidity and fewer showers for outdoor trips.']
const southern = ['Mar – Apr · Oct – Nov', 'Autumn and spring bring milder weather for walks and day trips.']
const countries = {
  India: cooler,
  Japan: ['Apr – May · Oct – Nov', 'Look for spring blooms or autumn colour. The exact weeks vary with elevation and weather.'],
  Thailand: ['Nov – Feb', 'The cooler, drier part of the year suits outdoor markets, temples and day trips.'],
  France: mild, Spain: mild, Germany: ['May – Jun · Sep', 'Mild days suit walking tours, riverside paths and outdoor cafés.'],
  Italy: ['May – Jun · Sep – Oct', 'Try late spring or early autumn for open-air sightseeing. Popular landmarks can still be busy.'],
  'United Kingdom': ['May – Sep', 'Longer days leave time for parks and countryside walks. Pack a rain layer even in summer.'],
  'United States': mild, Australia: southern,
}

const exceptions = [
  ['manali jagatsukh shimla dharamshala nainital mussoorie gangtok darjeeling tawang shillong munnar ooty', hills],
  ['ladakh leh', ['Jun – Sep', 'Summer is the main window for high passes and road trips. Check local road openings before setting out.']],
  ['srinagar gulmarg', ['Apr – Jun', 'Choose spring and early summer for green valleys and meadow walks. Winter offers a different trip for snow lovers.']],
  ['cherrapunji', ['Oct – Nov', 'Visit after the heaviest rains for walking trails and valley views. Waterfalls are fuller during the monsoon.']],
  ['goa panaji palolem kerala alappuzha kochi diu port-blair kavaratti phuket krabi', ['Dec – Feb', 'Drier weather generally suits beach days and boat trips. Check local sea conditions before booking.']],
  ['chennai puducherry', ['Jan – Feb', 'Plan coastal walks after the main northeast monsoon rains and before summer temperatures rise.']],
  ['rishikesh', ['Mar – Apr · Oct – Nov', 'Milder days suit riverside walks and nearby hikes outside the summer monsoon.']],
  ['sapporo chamonix annecy chicago', summer],
  ['darwin cairns', tropical],
  ['brisbane gold-coast', ['May – Sep', 'Milder days and lower humidity suit coastal walks and outdoor markets.']],
  ['hobart', ['Dec – Feb', 'The southern summer brings longer, warmer days for exploring the waterfront and nearby trails.']],
  ['miami orlando', cooler],
  ['honolulu', ['Apr – May · Sep – Oct', 'These months are good starting points for warm beach days outside the busiest holiday weeks.']],
  ['san-francisco', ['Sep – Oct', 'Early autumn often brings warmer days and less coastal fog for bay views.']],
  ['las-vegas seville cordoba', ['Mar – Apr · Oct', 'Choose milder days for walking around town before or after the intense summer heat.']],
  ['new-york-city boston', ['May – Jun · Sep – Oct', 'Late spring is good for parks and waterfront walks. Try autumn for changing leaves.']],
]
const byPlace = new Map(exceptions.flatMap(([keys,window]) => keys.split(' ').map(key => [key,window])))

export function visitSeason(place) {
  const country = place.country || 'India'
  const recommendation = byPlace.get(place.slug) ?? (Object.hasOwn(countries,country) && countries[country])
  if (!recommendation) return null
  const [months, reason] = recommendation
  return {months, reason}
}
