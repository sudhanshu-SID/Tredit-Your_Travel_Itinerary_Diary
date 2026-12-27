import MediaImage from '../../components/common/MediaImage'
import { useState } from 'react'
import { ArrowLeft, MapPin, ThumbsUp, CheckCircle, Pencil } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useStore } from '../../store/useStore'
import { tipCategoryLabel } from '../../utils/tipCategories'
import { specificLabel } from '../../utils/spotPresentation'
import DirectionsLink from '../../components/common/DirectionsLink'
import TipTrust from '../../components/common/TipTrust'
import TipReport from '../../components/common/TipReport'
import SavedEntryActions from '../../components/common/SavedEntryActions'

export default function SpotDetail({ spot, online, onClose, onEdit, onRefresh }) {
  const { user, reviewAction } = useStore()
  const own = spot.ownerId === user.id
  const [busy, setBusy] = useState(false)
  const visible = spot.published && spot.sourceAvailable !== false && spot.moderationState !== 'hidden'
  const pin = { ...spot, ethicalNote: spot.advice }
  async function respond(kind, enabled) {
    setBusy(true)
    try {
      if (await reviewAction(`/pins/${spot.id}/${kind}`, 'PUT', { enabled }, kind === 'confirmation' ? 'Confirmation updated.' : 'Helpful vote updated.')) await onRefresh()
    } finally { setBusy(false) }
  }
  async function visibility(published) {
    setBusy(true)
    try {
      if (await reviewAction(`/spots/${spot.id}/visibility`, 'PUT', { published }, published ? 'Spot shared publicly.' : 'Spot removed from the public map.', true)) await onRefresh(true)
    } finally { setBusy(false) }
  }
  return (
    <section aria-label="Selected practical spot" className="space-y-4">
      <button type="button" className="inline-flex items-center gap-2 text-sm font-semibold text-primary" onClick={onClose}><ArrowLeft size={16} /> Back to spots</button>
      <div className="space-y-2">
        <p className="text-xs font-semibold text-primary">{tipCategoryLabel(spot.category)}</p>
        <h2 className="break-words text-2xl font-extrabold leading-snug">{spot.title}</h2>
        <p className="flex items-start gap-2 text-sm text-on-surface-variant"><MapPin size={17} className="shrink-0" />{spot.place}</p>
        <p className="text-sm text-on-surface-variant">Contributed by {spot.sourceAuthor || spot.author}</p>
        {spot.fromDiary && <p className="text-xs text-on-surface-variant">Shared from a diary entry. Recognition stays with the original advice.</p>}
        <TipTrust pin={pin} />
        {!spot.published && <p className="rounded-md bg-surface-container-low p-3 text-sm">This spot is saved privately. You can share it again when ready.</p>}
        {spot.sourceAvailable === false && <p className="rounded-md bg-secondary/10 p-3 text-sm font-semibold text-secondary">The source entry is unavailable. This spot is hidden from the community map.</p>}
      </div>
      {spot.hasPhoto && <MediaImage src={`/api/spots/${spot.id}/photo?v=${spot.photoVersion || ''}`} alt={spot.title} photo loading="lazy" className="max-h-56 w-full rounded-md object-cover" />}
      <p className="travel-tip whitespace-pre-wrap break-words text-base leading-relaxed">{spot.advice}</p>
      <div className="rounded-md bg-surface-container-low p-4"><p className="text-sm font-semibold">{specificLabel(spot.category)}</p><p className="mt-1 whitespace-pre-wrap break-words text-sm text-on-surface-variant">{spot.details || 'Unknown until checked by a traveller.'}</p></div>
      <DirectionsLink pin={{ lat: spot.lat, lng: spot.lng }} destination={spot.place} />
      {spot.sourceDiaryId && <Link className="block text-sm font-semibold text-primary underline underline-offset-4" to={`/trip/${spot.sourceDiaryId}${spot.sourcePinId ? `#pin-${spot.sourcePinId}` : ''}`}>Read the original diary</Link>}
      {visible && <SavedEntryActions id={spot.id} allowPlan />}
      {visible && (own ? <p className="text-sm font-medium text-on-surface-variant">{spot.fromDiary ? '' : `${spot.votes || 0} helpful votes · `}{spot.confirmations || 0} confirmations</p> : (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-2">
            {!spot.fromDiary && <button className="action gap-1.5" disabled={busy || !online} aria-pressed={Boolean(spot.voted)} onClick={() => respond('helpful', !spot.voted)}><ThumbsUp size={16} />{spot.voted ? 'Remove helpful vote' : 'Mark helpful'} ({spot.votes || 0})</button>}
            <button className="action gap-1.5" disabled={busy || !online} aria-pressed={Boolean(spot.confirmed)} onClick={() => respond('confirmation', !spot.confirmed)}><CheckCircle size={16} />{spot.confirmed ? 'Remove confirmation' : 'Confirm still useful'} ({spot.confirmations || 0})</button>
          </div>
          <TipReport pin={pin} />
        </div>
      ))}
      {own && <div className="flex flex-wrap gap-2 border-t border-outline-variant/40 pt-4">
        <button className="action gap-2" disabled={busy || !online} onClick={onEdit}><Pencil size={16} />Edit spot</button>
        <button className="action" disabled={busy || !online || (!spot.published && spot.sourceAvailable === false)} onClick={() => visibility(!spot.published)}>{spot.published ? 'Remove from public map' : 'Share publicly'}</button>
      </div>}
    </section>
  )
}
