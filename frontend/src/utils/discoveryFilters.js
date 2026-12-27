const seasons = { winter:[12,1,2], spring:[3,4,5], summer:[6,7,8], autumn:[9,10,11] }
const styles = {
  food: pin=>pin.type==='food' || pin.tipCategory==='local-economy',
  nature: pin=>pin.tipCategory==='wildlife',
  culture: pin=>pin.tipCategory==='culture',
  transport: pin=>pin.type==='transport' || pin.tipCategory==='transport',
  stay: pin=>pin.type==='stay' || pin.tipCategory==='stays',
}
export function filterDiaries(trips,{ query='',category='All',duration='',season='',style='' }={}) {
  const text=query.trim().toLowerCase()
  const seasonMonths=Object.hasOwn(seasons,season) ? seasons[season] : null
  const styleMatch=Object.hasOwn(styles,style) ? styles[style] : null
  return trips.filter(trip=>{
    const pins=trip.pins.filter(pin=>pin.moderationState!=='hidden')
    const days=trip.currentDay || 1
    const started=new Date(trip.startDate)
    const month=Number.isFinite(started.getTime()) ? started.getUTCMonth()+1 : null
    const durationMatches=!duration || (duration==='short' && days<=3) || (duration==='week' && days>=4 && days<=7) || (duration==='long' && days>=8)
    return durationMatches && (!seasonMonths || seasonMonths.includes(month)) && (!styleMatch || pins.some(styleMatch)) &&
      (category==='All' || pins.some(pin=>pin.type===category.toLowerCase())) &&
      (!text || [trip.title,trip.destination,trip.author,trip.authorHandle && '@'+trip.authorHandle].some(value=>value?.toLowerCase().includes(text)))
  })
}
