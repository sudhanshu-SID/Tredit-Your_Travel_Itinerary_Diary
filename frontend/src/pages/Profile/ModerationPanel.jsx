import { useState } from 'react'
import { RefreshCw } from 'lucide-react'
import { useStore } from '../../store/useStore'
import { reportLabel, reviewDate, reviewLabel } from '../../utils/trust'
import { useReviewData } from './useReviewData'
import TravellerReview from './TravellerReview'

function DecisionForm({ label, path, options = [], fields, onSaved, refreshState }) {
  const reviewAction = useStore(state => state.reviewAction)
  const [decision, setDecision] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  async function submit(event) {
    event.preventDefault()
    setBusy(true)
    try {
      const payload = { ...fields, note, ...(options.length ? { decision } : {}) }
      const saved = await reviewAction(path, 'PUT', payload, 'Review decision recorded.', refreshState)
      if (saved) await onSaved()
    } finally { setBusy(false) }
  }
  const validDecision = !options.length || options.some(option => option[0] === decision)
  return (
    <form onSubmit={submit} aria-label={label} className="mt-4 space-y-3 rounded-md bg-surface-container-low p-4">
      {options.length > 0 && <label className="block text-sm font-semibold">Review decision
        <select required value={validDecision ? decision : ''} onChange={event => setDecision(event.target.value)} className="mt-1 block w-full rounded-md border-outline-variant bg-surface-container-lowest text-on-surface">
          <option value="">Choose a decision</option>
          {options.map(([value, text]) => <option key={value} value={value}>{text}</option>)}
        </select>
      </label>}
      <label className="block text-sm font-semibold">{options.length ? 'Reason for decision' : 'Review notes'}
        <textarea required maxLength={1000} rows={2} value={note} onChange={event => setNote(event.target.value)} className="mt-1 block w-full rounded-md" />
      </label>
      {options.length > 0 && <p className="text-xs leading-relaxed text-on-surface-variant">The decision reason is visible to the people involved. Keep it factual and avoid personal or sensitive information.</p>}
      <button className="action" disabled={busy || !note.trim() || !validDecision}>{busy ? 'Saving…' : options.length ? 'Record decision' : 'Mark reviewed'}</button>
    </form>
  )
}

function CurrentEntry({ item, reportId }) {
  if (!item.version) return <p className="rounded-md bg-surface-container-low p-3 text-sm text-on-surface-variant">The entry is unavailable for review.</p>
  return (
    <details className="rounded-md border border-outline-variant/40 p-3" open>
      <summary className="cursor-pointer text-sm font-semibold">Current entry · {reviewLabel(item.moderationState)}</summary>
      <div className="mt-3 space-y-2 text-sm leading-relaxed">
        <p className="break-words font-bold">{item.title || 'Travel entry'}</p>
        <p className="break-words text-on-surface-variant">{[item.place, item.destination].filter(Boolean).join(' · ')}</p>
        {item.observedOn && <p className="text-on-surface-variant">Visited or checked {reviewDate(item.observedOn, true)}</p>}
        {item.note && <p className="whitespace-pre-wrap break-words">{item.note}</p>}
        {item.advice && <p className="whitespace-pre-wrap break-words font-medium">{item.advice}</p>}
        {Number.isFinite(item.directionLat) && Number.isFinite(item.directionLng) && <p className="text-on-surface-variant">Shared directions point {item.directionLat}, {item.directionLng}</p>}
        {item.hasPhoto && <a href={`/api/moderation/reports/${reportId}/photo`} target="_blank" rel="noopener noreferrer" className="inline-flex font-semibold text-primary underline underline-offset-4">View reported photo</a>}
      </div>
    </details>
  )
}

function ReportItem({ report, refresh }) {
  const options = [['dismissed', 'Close report']]
  if (report.version && report.moderationState !== 'hidden') options.push(['correction_requested', 'Request an update'], ['hidden', 'Hide entry from other travellers'])
  return (
    <li className="space-y-3 py-5">
      <h4 className="break-words text-base font-bold">{report.title || 'Reported entry'} · {reportLabel(report.kind)}</h4>
      <p className="text-xs text-on-surface-variant">Submitted {reviewDate(report.createdAt)}</p>
      <p className="whitespace-pre-wrap break-words text-sm">{report.details}</p>
      {report.version && report.reportedVersion !== report.version && <p className="text-sm font-semibold text-secondary">The entry has changed since this report was submitted. Review its current content.</p>}
      <CurrentEntry item={report} reportId={report.id} />
      <DecisionForm key={`${report.id}:${report.version}`} label={`Review report: ${report.title || 'entry'}`} path={`/moderation/reports/${report.id}`} options={options} fields={{ expectedVersion: report.version }} onSaved={refresh} refreshState />
    </li>
  )
}

function AppealItem({ appeal, refresh }) {
  const options = [['rejected', 'Keep the decision']]
  if (appeal.version) options.unshift(['accepted', 'Accept appeal and restore visibility'])
  return (
    <li className="space-y-3 py-5">
      <h4 className="break-words text-base font-bold">{appeal.title || 'Appeal for an unavailable entry'}</h4>
      <p className="text-xs text-on-surface-variant">Submitted {reviewDate(appeal.createdAt)} · {reviewLabel(appeal.decision)}</p>
      <p className="whitespace-pre-wrap break-words text-sm"><strong>Original decision:</strong> {appeal.originalDecision}</p>
      <p className="whitespace-pre-wrap break-words text-sm"><strong>Appeal:</strong> {appeal.details}</p>
      <CurrentEntry item={appeal} reportId={appeal.reportId} />
      <DecisionForm key={`${appeal.id}:${appeal.version}`} label={`Review appeal: ${appeal.title || 'entry'}`} path={`/moderation/appeals/${appeal.id}`} options={options} fields={{ expectedVersion: appeal.version }} onSaved={refresh} refreshState />
    </li>
  )
}

function signalDescription(signal) {
  const details = signal.details
  switch (signal.kind) {
    case 'duplicate-tip': return ['Repeated advice', `${details.matches} matching contributions by one author at the same place.`]
    case 'vote-burst': return ['Concentrated helpful votes', `${details.votes} votes from ${details.readers} readers within ${details.windowMinutes} minutes.`]
    case 'repeated-action': return ['Repeated response changes', `${details.changes} ${details.kind} changes within ${details.windowMinutes} minutes.`]
    case 'action-rate': return ['Response rate limit reached', `${details.additions} additions within ${details.windowMinutes} minutes.`]
    default: return ['Recognition signal', 'Review the recorded activity.']
  }
}

function SignalItem({ signal, refresh }) {
  const [title, description] = signalDescription(signal)
  return (
    <li className="space-y-2 py-5">
      <h4 className="text-base font-bold">{signal.details.demo ? 'Demo · ' : ''}{title}</h4>
      <p className="text-sm">{description}</p>
      <p className="break-all text-xs text-on-surface-variant">Reference {signal.subject} · {reviewDate(signal.lastSeen)}</p>
      <DecisionForm key={`${signal.kind}:${signal.subject}:${signal.lastSeen}`} label={`Review ${title}`} path="/moderation/signals" fields={{ kind: signal.kind, subject: signal.subject, expectedLastSeen: signal.lastSeen }} onSaved={refresh} />
    </li>
  )
}

export default function ModerationPanel() {
  const load = useStore(state => state.loadModeration)
  const { data, online, busy, error, refresh } = useReviewData(load)
  const [view, setView] = useState('reports')
  return (
    <section aria-labelledby="moderation-heading" className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="max-w-xl"><h2 id="moderation-heading" className="font-extrabold">Moderation queue</h2><p className="mt-2 text-sm text-on-surface-variant">Review reported entries, appeals and recognition signals. Decisions apply to other travellers' content and remain recorded for accountability.</p></div>
        <button className="action gap-2" disabled={!online || busy} onClick={refresh}><RefreshCw size={16} aria-hidden="true" /> {busy ? 'Loading…' : 'Refresh'}</button>
      </div>
      {error && <p role="alert" className="rounded-md bg-surface-container-low p-4 text-sm">{error}</p>}
      {!data && !error ? <p className="rounded-md bg-surface-container-low p-4 text-sm text-on-surface-variant">{busy && online ? 'Loading the moderation queue…' : 'Connect to review reports and appeals.'}</p> : data && <>
        <div role="group" aria-label="Moderation queue sections" className="flex flex-wrap gap-2 border-b border-outline-variant/40 pb-3">
          {['reports', 'appeals', 'signals', 'decisions'].map(section => (
            <button key={section} type="button" aria-pressed={view === section} onClick={() => setView(section)} className={`rounded-md px-3 py-2 text-sm font-semibold capitalize transition-colors ${view === section ? 'bg-primary text-white' : 'bg-surface-container-low text-on-surface-variant hover:bg-surface-container-high'}`}>
              {section}{section !== 'decisions' && ` (${data[section].length})`}
            </button>
          ))}
        </div>
        {view === 'reports' && <section aria-label="Pending reports" className="space-y-2"><h3 className="text-lg font-bold">Pending reports ({data.reports.length})</h3>{data.reports.length ? <ul className="divide-y divide-outline-variant/40 border-y border-outline-variant/40">{data.reports.map(report => <ReportItem key={report.id} report={report} refresh={refresh} />)}</ul> : <p className="text-sm text-on-surface-variant">No reports awaiting your review.</p>}</section>}
        {view === 'appeals' && <section aria-label="Pending appeals" className="space-y-2"><h3 className="text-lg font-bold">Pending appeals ({data.appeals.length})</h3>{data.appeals.length ? <ul className="divide-y divide-outline-variant/40 border-y border-outline-variant/40">{data.appeals.map(appeal => <AppealItem key={appeal.id} appeal={appeal} refresh={refresh} />)}</ul> : <p className="text-sm text-on-surface-variant">No appeals awaiting your review.</p>}</section>}
        {view === 'signals' && <section aria-label="Recognition signals" className="space-y-2"><h3 className="text-lg font-bold">Recognition signals ({data.signals.length})</h3><p className="text-sm text-on-surface-variant">These patterns warrant investigation. Use review notes to record your findings.</p>{data.signals.length ? <ul className="divide-y divide-outline-variant/40 border-y border-outline-variant/40">{data.signals.map(signal => <SignalItem key={`${signal.kind}:${signal.subject}`} signal={signal} refresh={refresh} />)}</ul> : <p className="text-sm text-on-surface-variant">No unreviewed signals.</p>}</section>}
        {view === 'decisions' && <section aria-label="Recent decisions" className="space-y-2"><h3 className="text-lg font-bold">Recent decisions</h3>{data.decisions.length ? <ul className="divide-y divide-outline-variant/40 border-y border-outline-variant/40">{data.decisions.map((item, index) => <li key={`${item.reviewedAt}:${index}`} className="py-3 text-sm"><p className="font-semibold">{item.kind} · {reviewLabel(item.decision)}</p><p className="mt-1 whitespace-pre-wrap break-words">{item.note}</p><p className="mt-1 text-xs text-on-surface-variant">{reviewDate(item.reviewedAt)}</p></li>)}</ul> : <p className="text-sm text-on-surface-variant">Recorded decisions will appear here.</p>}</section>}
      </>}
      <TravellerReview />
    </section>
  )
}
