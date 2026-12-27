import { useEffect, useState } from 'react'
import { Bell, CheckCircle, RefreshCw, ArrowRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useStore } from '../../store/useStore'
import { cachedContributions, contributionSummary } from '../../utils/recognition'
import { tipCategoryLabel } from '../../utils/tipCategories'

function dateLabel(value) {
  if (!value) return ''
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '' : new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(date)
}

function tipLink(tip) {
  return tip.isSpot ? `/explore/map?spot=${tip.pinId}` : `/trip/${tip.tripId}#pin-${tip.pinId}`
}

export default function ContributionHistory() {
  const { user, trips, loadRecognition, markHelpfulRead, unreadHelpful, pendingCount, syncStatus, accountVerified } = useStore()
  const [data, setData] = useState(null)
  const [busy, setBusy] = useState(true)
  const [error, setError] = useState('')
  const online = accountVerified && syncStatus !== 'offline' && navigator.onLine
  const current = online && !pendingCount && data
  const contributions = current ? data.contributions : cachedContributions(trips, user.id)
  const summary = contributionSummary(contributions)

  useEffect(() => {
    let mounted = true
    const loading = online ? loadRecognition() : Promise.resolve(null)
    loading.then(result => {
      if (mounted) { setData(result); setError(''); setBusy(false) }
    }).catch(error => {
      if (mounted) { setError(error.message); setBusy(false) }
    })
    return () => { mounted = false }
  }, [loadRecognition, user.id, online, unreadHelpful, pendingCount])

  async function update(markRead = false) {
    setBusy(true)
    setError('')
    try {
      setData(await (markRead ? markHelpfulRead() : loadRecognition()))
    } catch (error) {
      setError(error.message)
    } finally {
      setBusy(false)
    }
  }

  const notifications = online && data ? data.notifications : []
  return (
    <section className="space-y-7" aria-labelledby="contribution-heading">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="max-w-xl">
          <h2 id="contribution-heading" className="font-extrabold">Your contributions</h2>
          <p className="mt-2 text-sm leading-relaxed text-on-surface-variant">Every helpful vote from another traveller on your original published advice earns one point. Confirmations show when someone has found the advice still useful.</p>
        </div>
        <button type="button" className="action gap-2" disabled={busy || !online} onClick={() => update()}><RefreshCw size={16} aria-hidden="true" /> {busy ? 'Loading…' : 'Refresh'}</button>
      </div>
      {error && <p role="alert" className="rounded-md bg-surface-container-low p-3 text-sm text-on-surface">Could not refresh your contribution activity. {error}</p>}
      {!current && !busy && <p className="text-sm text-on-surface-variant">Showing saved diary contribution totals. Connect for map spot history.</p>}

      <div className="grid grid-cols-3 gap-2 rounded-md bg-primary px-4 py-5 text-white sm:gap-6 sm:p-6">
        <div><p className="text-xs text-primary-fixed sm:text-sm">Tredit Score</p><p className="mt-1 text-3xl font-extrabold tabular-nums">{summary.score}</p></div>
        <div><p className="text-xs text-primary-fixed sm:text-sm">Published tips</p><p className="mt-2 text-2xl font-bold tabular-nums">{contributions.length}</p></div>
        <div><p className="text-xs text-primary-fixed sm:text-sm">Confirmations</p><p className="mt-2 text-2xl font-bold tabular-nums">{summary.confirmations}</p></div>
      </div>

      <section aria-labelledby="helpful-activity-heading" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 id="helpful-activity-heading" className="flex items-center gap-2 text-lg font-bold"><Bell size={20} className="text-primary" aria-hidden="true" /> Helpful vote activity</h3>
          {online && data?.unread > 0 && <button type="button" disabled={busy} className="text-sm font-semibold text-primary underline underline-offset-4 disabled:opacity-60" onClick={() => update(true)}>Mark all read</button>}
        </div>
        {online && data?.unread > 0 && <p role="status" className="text-sm font-semibold text-primary">{data.unread} new helpful {data.unread === 1 ? 'vote' : 'votes'}</p>}
        {notifications.length > 0 ? (
          <ul className="divide-y divide-outline-variant/40 border-y border-outline-variant/40">
            {notifications.map(item => (
              <li key={item.pinId} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div className="min-w-0 flex-1">
                  <p className="break-words font-semibold text-on-surface">{item.title}</p>
                  <p className="mt-1 break-words text-sm text-on-surface-variant">{item.unread > 0 ? `${item.unread} new helpful ${item.unread === 1 ? 'vote' : 'votes'}` : `${item.votes} helpful ${item.votes === 1 ? 'vote' : 'votes'}`} · {dateLabel(item.latest)}</p>
                </div>
                <Link to={tipLink(item)} className="inline-flex items-center gap-1.5 text-sm font-semibold text-primary">View tip <ArrowRight size={15} aria-hidden="true" /></Link>
              </li>
            ))}
          </ul>
        ) : <p className="rounded-md bg-surface-container-low p-4 text-sm text-on-surface-variant">{busy ? 'Loading helpful vote activity…' : online && data ? 'New helpful votes will appear here.' : 'Connect to see helpful vote activity.'}</p>}
      </section>

      {contributions.length > 0 && (
        <section aria-labelledby="recognition-heading" className="space-y-3">
          <h3 id="recognition-heading" className="text-lg font-bold">Recognition</h3>
          <div className="flex flex-wrap gap-x-5 gap-y-3 rounded-md border border-outline-variant/40 p-4">
            <p className="inline-flex items-center gap-2 text-sm font-semibold"><CheckCircle size={19} className="text-primary shrink-0" aria-hidden="true" /> First tip shared</p>
            {summary.confirmations > 0 && <p className="inline-flex items-center gap-2 text-sm font-semibold"><CheckCircle size={19} className="text-primary shrink-0" aria-hidden="true" /> Advice confirmed by a traveller</p>}
          </div>
        </section>
      )}

      <section aria-labelledby="category-breakdown-heading" className="space-y-3">
        <h3 id="category-breakdown-heading" className="text-lg font-bold">Score by category</h3>
        {summary.categories.length ? (
          <table className="w-full table-auto border-collapse text-left text-sm">
            <thead><tr className="border-b border-outline-variant/50 text-on-surface-variant"><th className="pb-2 pr-2 font-semibold" scope="col">Category</th><th className="pb-2 px-2 text-right font-semibold" scope="col">Tips</th><th className="pb-2 pl-2 text-right font-semibold" scope="col">Points</th></tr></thead>
            <tbody>{summary.categories.map(group => <tr key={group.label} className="border-b border-outline-variant/30"><th scope="row" className="py-3 pr-2 font-medium">{group.label}</th><td className="py-3 px-2 text-right tabular-nums">{group.tips}</td><td className="py-3 pl-2 text-right font-semibold text-primary tabular-nums">{group.points}</td></tr>)}</tbody>
          </table>
        ) : <p className="text-sm text-on-surface-variant">Your category breakdown will appear after you share practical advice.</p>}
      </section>

      <section aria-labelledby="contribution-history-heading" className="space-y-3">
        <h3 id="contribution-history-heading" className="text-lg font-bold">Published tip history</h3>
        {contributions.length ? (
          <ul className="divide-y divide-outline-variant/40 border-y border-outline-variant/40">
            {contributions.map(tip => (
              <li key={tip.pinId} className="grid items-start gap-2 py-4 sm:grid-cols-[minmax(0,1fr)_auto]">
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-primary">{tipCategoryLabel(tip.category)}</p>
                  <Link to={tipLink(tip)} className="mt-1 block w-fit break-words font-bold text-on-surface underline-offset-4 hover:underline">{tip.title}</Link>
                  <p className="mt-1 break-words text-sm text-on-surface-variant">{tip.destination} · {tip.tripTitle}{dateLabel(tip.timestamp) && ` · Recorded ${dateLabel(tip.timestamp)}`}</p>
                </div>
                <p className="text-sm text-on-surface-variant sm:text-right"><span className="font-semibold text-primary tabular-nums">{tip.votes || 0} points</span><span className="block mt-1">{tip.confirmations || 0} {tip.confirmations === 1 ? 'confirmation' : 'confirmations'}</span></p>
              </li>
            ))}
          </ul>
        ) : <div className="rounded-md bg-surface-container-low p-5"><p className="font-semibold">Your first contribution starts with a trip.</p><p className="mt-2 text-sm text-on-surface-variant">Add practical advice to a diary, then publish it whenever you are ready.</p><Link to="/ledger" className="mt-3 inline-flex text-sm font-semibold text-primary underline underline-offset-4">Open your trip history</Link></div>}
      </section>
    </section>
  )
}
