import { Link } from 'react-router-dom'
import { MapPin } from 'lucide-react'
import DirectionsLink from './DirectionsLink'
import TipTrust from './TipTrust'
import SavedEntryActions from './SavedEntryActions'
import { tipCategoryLabel } from '../../utils/tipCategories'

export default function DiscoveryEntry({ entry, onChange }) {
  const link = entry.kind==='spot' ? '/explore/map?spot='+entry.id : '/trip/'+entry.tripId+'#pin-'+entry.id
  const pin = { ...entry, locationName:entry.place, ethicalNote:entry.advice }
  return <article className="space-y-2 py-4">
    <div className="flex flex-wrap justify-between gap-2">
      <h3 className="break-words text-lg font-bold"><Link to={link} className="inline-flex min-h-6 items-center hover:underline">{entry.title}</Link></h3>
      <span className="text-xs font-semibold text-primary">{entry.category ? tipCategoryLabel(entry.category) : entry.type}</span>
    </div>
    <p className="flex items-start gap-2 text-sm text-on-surface-variant"><MapPin size={16} className="shrink-0" />{[entry.destination,entry.place].filter((value,i,items)=>value && items.indexOf(value)===i).join(' / ')} · {entry.author}</p>
    {entry.advice && <p className="travel-tip whitespace-pre-wrap break-words text-sm">{entry.advice}</p>}
    {entry.details && <p className="whitespace-pre-wrap break-words text-sm text-on-surface-variant">{entry.details}</p>}
    {entry.votes > 0 && <p className="text-xs font-semibold text-primary">{entry.votes} helpful {entry.votes===1?'vote':'votes'}</p>}
    <TipTrust pin={pin} />
    <div className="flex flex-wrap items-center gap-4"><Link to={link} className="inline-flex min-h-6 items-center text-sm font-semibold text-primary underline underline-offset-4">{entry.kind==='spot' ? 'Open map spot' : 'Read entry in diary'}</Link><DirectionsLink pin={pin} destination={entry.destination} /></div>
    <SavedEntryActions id={entry.id} allowPlan onChange={onChange} />
  </article>
}
