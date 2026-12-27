import { useState } from 'react'
import { ThumbsUp, CheckCircle } from 'lucide-react'
import { useStore } from '../../store/useStore'

export default function TipFeedback({ pin, own, preview = false }) {
  const change = useStore(state => state.change)
  const [busy, setBusy] = useState(false)
  if (!pin.ethicalNote?.trim() || pin.sourceAuthor || pin.moderationState === 'hidden') return null
  const votes = pin.votes || 0
  const confirmations = pin.confirmations || 0

  async function respond(kind, enabled) {
    setBusy(true)
    try {
      await change(`/pins/${pin.id}/${kind}`, 'PUT', { enabled })
    } finally {
      setBusy(false)
    }
  }

  if (own && !preview) return <p className="text-sm font-medium text-on-surface-variant">{votes} helpful {votes === 1 ? 'vote' : 'votes'} · {confirmations} {confirmations === 1 ? 'confirmation' : 'confirmations'}</p>

  const buttonClass = pressed => `inline-flex min-h-10 items-center gap-2 rounded-md px-3 py-2 text-sm font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:opacity-60 ${pressed ? 'bg-primary text-white' : 'bg-surface-container-low text-primary hover:bg-surface-container-high'}`
  return (
    <div className="flex flex-wrap items-center gap-2" role="group" aria-label={`Responses to ${pin.title}`}>
      <button type="button" className={buttonClass(pin.voted)} disabled={preview || busy} aria-pressed={Boolean(pin.voted)} onClick={() => respond('helpful', !pin.voted)}>
        <ThumbsUp size={16} aria-hidden="true" /> {pin.voted ? 'Remove helpful vote' : 'Mark tip helpful'} ({votes})
      </button>
      <button type="button" className={buttonClass(pin.confirmed)} disabled={preview || busy} aria-pressed={Boolean(pin.confirmed)} title="Confirm advice you have personally found still useful" onClick={() => respond('confirmation', !pin.confirmed)}>
        <CheckCircle size={16} aria-hidden="true" /> {pin.confirmed ? 'Remove confirmation' : 'Confirm still useful'} ({confirmations})
      </button>
    </div>
  )
}
