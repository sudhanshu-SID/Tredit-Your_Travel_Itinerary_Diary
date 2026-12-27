import { useState } from 'react'
import { Link } from 'react-router-dom'
import { RefreshCw } from 'lucide-react'
import { useStore } from '../../store/useStore'
import { reportLabel, reviewDate, reviewLabel } from '../../utils/trust'
import { useReviewData } from './useReviewData'

function AppealForm({ report, onSaved }) {
  const reviewAction = useStore(state => state.reviewAction)
  const [details, setDetails] = useState('')
  const [busy, setBusy] = useState(false)
  async function submit(event) {
    event.preventDefault()
    setBusy(true)
    try {
      if (await reviewAction(`/trust/reports/${report.id}/appeal`, 'POST', { details }, 'Appeal submitted.')) await onSaved()
    } finally { setBusy(false) }
  }
  return (
    <details className="mt-3">
      <summary className="cursor-pointer text-sm font-semibold text-primary">Appeal this decision</summary>
      <form onSubmit={submit} aria-label={`Appeal ${report.title || 'decision'}`} className="mt-3 space-y-3 rounded-md bg-surface-container-low p-4">
        <label className="block text-sm font-semibold">Why should this decision be reconsidered?
          <textarea required rows={3} maxLength={1500} value={details} onChange={event => setDetails(event.target.value)} className="mt-1 block w-full rounded-md" />
        </label>
        <p className="text-xs leading-relaxed text-on-surface-variant">Submitting an appeal lets authorized reviewers inspect the current entry, including its photo and any intentionally shared location. Your private route remains private.</p>
        <button className="action" disabled={busy || !details.trim()}>{busy ? 'Submitting…' : 'Submit appeal'}</button>
      </form>
    </details>
  )
}

function ActivityItem({ item, received = false, refresh }) {
  return (
    <li className="space-y-2 py-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h4 className="break-words text-base font-bold">{item.title || 'Entry unavailable'}</h4>
          <p className="mt-1 text-sm text-on-surface-variant">{item.kind ? reportLabel(item.kind) : 'Appeal'} · {reviewDate(item.createdAt)}</p>
        </div>
        <span className="rounded-sm bg-surface-container-low px-2 py-1 text-xs font-semibold text-on-surface-variant">{reviewLabel(item.decision || item.status)}</span>
      </div>
      {item.details && <p className="whitespace-pre-wrap break-words text-sm">{item.details}</p>}
      {item.decisionNote && <p className="rounded-md bg-surface-container-low p-3 text-sm"><span className="font-semibold">Review decision</span><span className="mt-1 block whitespace-pre-wrap break-words">{item.decisionNote}</span></p>}
      {item.pinId && <Link to={item.isSpot ? `/explore/map?spot=${item.pinId}` : `/trip/${item.tripId}#pin-${item.pinId}`} className="inline-flex text-sm font-semibold text-primary underline underline-offset-4">Open entry</Link>}
      {received && item.canAppeal && <AppealForm report={item} onSaved={refresh} />}
    </li>
  )
}

export default function TrustPanel() {
  const load = useStore(state => state.loadTrust)
  const { data, busy, online, error, refresh } = useReviewData(load)
  const sections = [
    { title: 'Reports on your entries', items: data?.received, received: true, empty: 'Corrections and reviewed reports on your entries will appear here.' },
    { title: 'Reports you submitted', items: data?.sent, empty: 'You have not submitted a report.' },
    { title: 'Your appeals', items: data?.appeals, empty: 'You have not submitted an appeal.' },
  ]
  return (
    <section aria-labelledby="trust-heading" className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="max-w-xl"><h2 id="trust-heading" className="font-extrabold">Reports and appeals</h2><p className="mt-2 text-sm text-on-surface-variant">Track suggestions, review decisions and appeals. Update your advice if a fellow traveller identifies a change.</p></div>
        <button className="action gap-2" disabled={!online || busy} onClick={refresh}><RefreshCw size={16} aria-hidden="true" /> {busy ? 'Loading…' : 'Refresh'}</button>
      </div>
      {error && <p role="alert" className="rounded-md bg-surface-container-low p-4 text-sm">{error}</p>}
      {!data && !error ? <p className="rounded-md bg-surface-container-low p-4 text-sm text-on-surface-variant">{busy && online ? 'Loading your review activity…' : 'Connect to see reports and appeals.'}</p> : data && sections.map(section => (
        <section key={section.title} className="space-y-3">
          <h3 className="text-lg font-bold">{section.title}</h3>
          {section.items.length ? <ul className="divide-y divide-outline-variant/40 border-y border-outline-variant/40">{section.items.map(item => <ActivityItem key={item.id} item={item} received={section.received} refresh={refresh} />)}</ul> : <p className="rounded-md bg-surface-container-low p-4 text-sm text-on-surface-variant">{section.empty}</p>}
        </section>
      ))}
    </section>
  )
}
