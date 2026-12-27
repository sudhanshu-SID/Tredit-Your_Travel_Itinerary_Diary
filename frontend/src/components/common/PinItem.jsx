import MediaImage from './MediaImage'
import { Utensils, MapPin, Hotel, Bus, Leaf } from 'lucide-react'
import { pinPhotoUrl } from '../../utils/pinPhotoUrl'
import DirectionsLink from './DirectionsLink'
import { tipCategoryLabel } from '../../utils/tipCategories'
import TipTrust from './TipTrust'

const PIN_ICONS = {
  food: Utensils,
  spot: MapPin,
  stay: Hotel,
  transport: Bus,
}

const PIN_COLORS = {
  food: '#fd6c00', // secondary-container
  spot: '#0056d2', // surface-tint
  stay: '#5400cc', // tertiary
  transport: '#0040a1', // primary
}

export default function PinItem({ pin, destination = '' }) {
  const Icon = PIN_ICONS[pin.type] || MapPin

  return (
    <div className="flex gap-3.5 p-4 bg-surface-container-low rounded-2xl">
      <div
        className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 shadow-sm"
        style={{ background: PIN_COLORS[pin.type] || '#737785' }}
      >
        <Icon size={18} color="#fff" />
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="flex justify-between items-start">
          <h4 className="font-bold text-on-surface text-base leading-tight break-words">{pin.title}</h4>
          <span className="text-[10px] uppercase font-bold text-outline tracking-wider">
            {pin.type}
          </span>
        </div>
        {pin.sourceAuthor && <p className="text-sm">From a diary by {pin.sourceAuthor}</p>}
        {pin.hasPhoto && (
          <MediaImage
            src={pinPhotoUrl(pin)}
            alt={pin.title} photo
            loading="lazy"
            className="mt-2 max-h-56 rounded-md object-contain"
          />
        )}
        {pin.locationName && <p className="text-sm text-primary">{pin.locationName}</p>}
        <DirectionsLink pin={pin} destination={destination} className="self-start mt-1" />
        {pin.note && (
          <p className="text-sm text-on-surface-variant leading-relaxed opacity-80">{pin.note}</p>
        )}
        {pin.ethicalNote && (
          <div className="mt-2 rounded-md travel-tip px-3 py-2 text-sm break-words">
            <p className="flex items-center gap-1.5 text-xs font-semibold text-secondary"><Leaf size={14} className="shrink-0" aria-hidden="true" />{tipCategoryLabel(pin.tipCategory)}</p>
            <p className="mt-1 text-on-surface whitespace-pre-wrap">{pin.ethicalNote}</p>
          </div>
        )}
        <TipTrust pin={pin} />
      </div>
    </div>
  )
}
