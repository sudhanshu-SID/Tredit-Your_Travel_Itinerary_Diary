import { ExternalLink } from 'lucide-react'
import { directionsUrl } from '../../utils/directions'

export default function DirectionsLink({ pin, destination, className = '' }) {
  const url = directionsUrl(pin, destination)
  if (!url) return null
  return (
    <a href={url} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer"
      className={'inline-flex min-h-6 items-center gap-1 text-xs font-semibold text-primary underline underline-offset-2 ' + className}>
      Directions in Google Maps <ExternalLink size={12} />
    </a>
  )
}
