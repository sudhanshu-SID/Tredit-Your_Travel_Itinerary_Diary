import { useState } from 'react'
import { Flag } from 'lucide-react'
import { useStore } from '../../store/useStore'
import { reportReasons } from '../../utils/trust'

export default function TipReport({ pin }) {
  const reviewAction = useStore(state => state.reviewAction)
  const [kind, setKind] = useState('')
  const [details, setDetails] = useState('')
  const [busy, setBusy] = useState(false)
  const [sent, setSent] = useState(false)

  async function submit(event) {
    event.preventDefault()
    setBusy(true)
    try {
      const saved = await reviewAction(`/pins/${pin.id}/report`, 'POST', { kind, details }, 'Report submitted for review.')
      if (saved) setSent(true)
    } finally {
      setBusy(false)
    }
  }

  if (sent) return <p role="status" className="text-sm font-medium text-primary">Report submitted. Track it under Profile → Reports &amp; appeals.</p>
  return (
    <details className="text-sm">
      <summary className="w-fit cursor-pointer rounded-sm py-2 font-semibold text-on-surface-variant focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"><Flag size={14} className="mr-1.5 inline" aria-hidden="true" /> Report or suggest a correction</summary>
      <form aria-label={`Report ${pin.title}`} onSubmit={submit} className="mt-2 max-w-xl space-y-3 rounded-md border border-outline-variant/50 bg-surface-container-lowest p-4">
        <label className="block text-sm font-semibold">Reason
          <select required value={kind} onChange={event => setKind(event.target.value)} className="mt-1 block w-full rounded-md border-outline-variant bg-surface-container-lowest text-on-surface">
            <option value="">Choose a reason</option>
            {reportReasons.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        <label className="block text-sm font-semibold">What should be reviewed?
          <textarea required maxLength={1500} rows={3} value={details} onChange={event => setDetails(event.target.value)} className="mt-1 block w-full rounded-md border-outline-variant" placeholder="Describe what changed or what needs correcting." />
        </label>
        <p className="text-xs leading-relaxed text-on-surface-variant">Reviewers receive your report. Outdated information and correction suggestions are also shared with the author. Avoid including personal information.</p>
        <button type="submit" className="action" disabled={busy || !kind || !details.trim()}>{busy ? 'Submitting…' : 'Submit report'}</button>
      </form>
    </details>
  )
}
