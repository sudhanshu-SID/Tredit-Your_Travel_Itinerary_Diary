import { Link } from 'react-router-dom'
import { ArrowUpRight, CalendarDays, Globe2, LockKeyhole, MapPin, Route } from 'lucide-react'
import MediaImage from './MediaImage'
import { pinPhotoUrl, stopPhotoUrl } from '../../utils/pinPhotoUrl'
import { destinationPhoto } from '../../utils/destinationPhoto'

export default function TripCard({ trip, compact = false, featured = false }) {
  const published = trip.visibility === 'published'
  const plan = trip.status === 'draft'
  const count = plan
    ? trip.stopCount ?? trip.plannedStops?.length
    : trip.pinCount ?? trip.pins?.length
  const date = plan ? trip.planStart : trip.startDate
  const days = plan ? trip.planDays : trip.currentDay
  const cover = trip.coverImage || (trip.coverPin && pinPhotoUrl(trip.coverPin,true)) ||
    (trip.coverStop && stopPhotoUrl(trip.coverStop,true)) || destinationPhoto(trip.destination)
  const profile = trip.authorHandle ? '@'+trip.authorHandle : trip.createdByUserId
  const name = <>By {trip.author}{trip.authorHandle && <small>@{trip.authorHandle}</small>}</>
  return (
    <article className={'journey-card'+(compact?' journey-compact':featured?' journey-featured':'')}>
      <Link to={'/trip/'+trip.id} className="journey-main">
        <div className="journey-cover">
          <MediaImage src={cover} alt="" sizes={compact?'96px':'(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw'} className="h-full w-full object-cover" fallbackClassName="journey-placeholder" />
          {!compact && !featured && <span className="journey-privacy">
            {published?<Globe2 size={13}/>:<LockKeyhole size={13}/>}
            {published?'Public':'Private'}
          </span>}
        </div>
        <div className="journey-copy">
          <div className="journey-destination"><MapPin size={15}/><span>{trip.destination}</span><ArrowUpRight size={18}/></div>
          <h3>{trip.title}</h3>
          <div className="journey-meta">
            {date && <span><CalendarDays size={14}/>{new Date(date).toLocaleDateString('en-IN',{month:'short',day:'numeric',year:'numeric',...(plan?{timeZone:'UTC'}:{})})}</span>}
            {days>0 && <span>{days} {days===1?'day':'days'}</span>}
            {count>0 && !compact && <span><Route size={15}/>{count} {count===1?'stop':'stops'}</span>}
          </div>
          {featured && <span className="journey-read">Read diary <ArrowUpRight size={16}/></span>}
        </div>
      </Link>
      {!compact && published && trip.author && <footer>
        <span aria-hidden="true">{trip.author.trim()[0]?.toUpperCase()}</span>
        {trip.authorPublic && profile
          ? <Link to={'/traveller/'+encodeURIComponent(profile)}>{name}</Link>
          : <p>{name}</p>}
      </footer>}
    </article>
  )
}
