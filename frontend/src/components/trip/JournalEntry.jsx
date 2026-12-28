import { createElement } from 'react'
import { Bus, BedDouble, MapPin, Pencil, Utensils } from 'lucide-react'
import DirectionsLink from '../common/DirectionsLink'
import MediaImage from '../common/MediaImage'
import TipTrust from '../common/TipTrust'
import { pinPhotoUrl } from '../../utils/pinPhotoUrl'
import { tipCategoryLabel } from '../../utils/tipCategories'
import './journal.css'

const categories = {
  note: [Pencil, 'Journal'],
  spot: [MapPin, 'Place'],
  food: [Utensils, 'Food & drink'],
  stay: [BedDouble, 'Stay'],
  transport: [Bus, 'Transport'],
}

export function EntryShortcuts({ onAdd }) {
  return <div className="entry-shortcuts" role="group" aria-label="New entry by type">
    {Object.entries(categories).map(([type, [Icon, label]]) => (
      <button key={type} onClick={() => onAdd(type)}>{createElement(Icon, { size: 16 })}{label}</button>
    ))}
  </div>
}

export function JournalDay({ day, pins, title, summary }) {
  const date = new Date(pins[0]?.timestamp)
  const valid = Number.isFinite(date.getTime())
  const yesterday = new Date()
  yesterday.setDate(yesterday.getDate() - 1)
  let label = day ? 'Day ' + day : 'Trip pins'
  if (valid && date.toDateString() === new Date().toDateString()) label = 'Today'
  else if (valid && date.toDateString() === yesterday.toDateString()) label = 'Yesterday'
  return <header className="journal-day">
    {valid && <p className="journal-meta">
      {date.toLocaleDateString('en-GB', { weekday:'long', day:'numeric', month:'long' })}
      {day && label !== 'Day ' + day ? ' · Day ' + day : ''}
    </p>}
    <h2>{label}{title && ' · ' + title}</h2>
    {summary && <p>{summary}</p>}
  </header>
}

export default function JournalEntry({ pin, destination, children }) {
  const [Icon, label] = categories[pin.type] || categories.note
  const date = new Date(pin.timestamp)
  const location = pin.locationName || (Number.isFinite(pin.lat) &&
    (pin.locationSource === 'map' ? 'Approximate map location' : pin.routeSampleId ? 'Recorded route location' : 'Saved GPS location'))
  return (
    <article className="journal-entry" id={'pin-' + pin.id} tabIndex={-1}>
      <div className="journal-writing">
        <div className="journal-meta">
          <Icon size={15} aria-hidden="true"/> {label}
          {Number.isFinite(date.getTime()) && <time dateTime={date.toISOString()}>
            · {date.toLocaleTimeString('en-GB', { hour:'2-digit', minute:'2-digit' })}
          </time>}
        </div>
        <h3>{pin.title}</h3>
        {pin.sourceAuthor && <p className="text-sm">From a diary by {pin.sourceAuthor}</p>}
        {pin.note && <p className="journal-note">{pin.note}</p>}
        {location && <p className="flex items-center gap-1 text-sm"><MapPin size={14} className="shrink-0"/>{location}</p>}
        <DirectionsLink pin={pin} destination={destination}/>
        {pin.ethicalNote && <aside className="travel-tip rounded-md p-3 text-sm">
          <strong>{tipCategoryLabel(pin.tipCategory)}</strong>
          <p className="whitespace-pre-wrap">{pin.ethicalNote}</p>
        </aside>}
        <TipTrust pin={pin}/>
        {children}
      </div>
      {pin.hasPhoto && <figure className="journal-photo">
        <MediaImage src={pinPhotoUrl(pin)} alt={pin.title} photo />
        <figcaption>{pin.locationName || pin.title}</figcaption>
      </figure>}
    </article>
  )
}
