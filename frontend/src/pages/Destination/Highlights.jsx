import { MapPin, ArrowUpRight } from 'lucide-react'

import { destinationSights, mapUrl } from './sights.js'

export default function Highlights({ dest }) {
  const {intro,places} = destinationSights(dest)
  const target = dest.lat != null && dest.lng != null ? [dest.lat,dest.lng].join(',') : [dest.name,dest.region].join(', ')
  return <section className="journal-panel p-5 sm:p-7 space-y-4" aria-label="Destination overview">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="text-2xl font-extrabold">{dest.name} at a glance</h2>
      <a href={mapUrl(target)} target="_blank" rel="noreferrer" className="action gap-2"><MapPin size={16}/>Open {dest.name} in Google Maps</a>
    </div>
    {intro && <p className="max-w-3xl leading-relaxed text-on-surface-variant">{intro}</p>}
    {places.length > 0 && <>
      <h3 className="font-bold">Popular sights in and around {dest.name}</h3>
      <ul className="grid gap-2 sm:grid-cols-2">{places.map(({name,href})=><li key={name}>
        <a className="flex h-full items-center justify-between gap-2 rounded-[10px] bg-primary/10 p-4 font-semibold text-primary hover:underline" href={href} target="_blank" rel="noreferrer">{name}<ArrowUpRight className="shrink-0" size={17}/></a>
      </li>)}</ul>
    </>}
  </section>
}
