import { Link } from 'react-router-dom'
import { reviewDate } from '../../utils/trust'

export default function TipTrust({ pin }) {
  const observed = reviewDate(pin.observedOn, true)
  const confirmed = reviewDate(pin.lastConfirmedAt)
  if (!pin.ethicalNote && !observed && !['correction_requested', 'hidden'].includes(pin.moderationState)) return null
  return (
    <div className="space-y-1 text-xs text-on-surface-variant">
      {(observed || pin.ethicalNote) && <p>{observed ? `Visited or checked ${observed}` : 'Observation date not provided'}{confirmed && pin.ethicalNote && ` · Last confirmed ${confirmed}`}</p>}
      {pin.moderationState === 'correction_requested' && <p className="rounded-sm bg-secondary/10 px-3 py-2 font-semibold leading-relaxed text-secondary">Update requested. Check current information before relying on this advice.</p>}
      {pin.moderationState === 'hidden' && <p className="rounded-sm bg-secondary/10 px-3 py-2 font-semibold leading-relaxed text-secondary">Hidden from other travellers. <Link to="/profile?tab=trust" className="underline underline-offset-2">View the review decision or appeal</Link>.</p>}
    </div>
  )
}
