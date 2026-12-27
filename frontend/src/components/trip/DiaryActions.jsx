import { useState } from 'react'
import { useStore } from '../../store/useStore'
import DiaryLinks from './DiaryLinks'
import TravellerSafetyActions from '../common/TravellerSafetyActions'
import { useNavigate,Link } from 'react-router-dom'

export default function DiaryActions({ trip, onPreview }) {
  const { user, change, activeTrip } = useStore()
  const navigate = useNavigate()
  const [recipient, setRecipient] = useState('')
  const base = '/trips/' + trip.id
  const own = trip.createdByUserId === user.id
  const published = trip.visibility === 'published'
  const [starting, setStarting] = useState(false)
  if (own && trip.status === 'draft') return (
    <section className="my-5 space-y-2">
      <button className="action bg-primary text-white" disabled={starting || Boolean(activeTrip)} onClick={async () => {
        setStarting(true)
        const saved = await change(base + '/start', 'POST', {}, 'Your trip is active.')
        setStarting(false)
        if (saved) navigate('/trip')
      }}>{starting ? 'Starting…' : 'Start this trip'}</button>
      {activeTrip && <p className="text-sm text-on-surface-variant">Finish your current trip before starting this plan.</p>}
    </section>
  )
  return (
    <section aria-label="Diary sharing" className="space-y-4 my-5">
      <p className="text-sm text-on-surface-variant">
        {trip.authorPublic && !own ? <Link className="font-semibold text-primary underline" to={'/traveller/'+encodeURIComponent(trip.authorHandle?'@'+trip.authorHandle:trip.createdByUserId)}>{trip.author} {trip.authorHandle && '@'+trip.authorHandle}</Link> : trip.author} · {published ? 'Published diary' : 'Private diary'}
      </p>
      <div className="flex flex-wrap gap-2">
        {published && !own && (
          <button
            className="action"
            onClick={async () => {
              if (await change(
                base + '/import',
                'POST',
                {},
                'Itinerary copied to upcoming plans in My trips.',
              )) navigate('/ledger?tab=future')
            }}
          >
            Use as a trip plan
          </button>
        )}
        {own && trip.status === 'archived' && (
          <button
            className="action"
            onClick={() =>
              published ? change(
                base + '/visibility',
                'PUT',
                { published: !published },
                'Diary made private.',
              ) : onPreview()
            }
          >
            {published ? 'Make private' : 'Preview and publish'}
          </button>
        )}
        {!own && (
          <button
            className="action"
            aria-pressed={trip.following}
            onClick={() =>
              change('/follows/' + trip.createdByUserId, 'PUT', { enabled: !trip.following })
            }
          >
            {trip.following ? 'Unfollow contributor' : 'Follow contributor'}
          </button>
        )}
        <button
          className="action"
          aria-pressed={trip.saved}
          onClick={() =>
            change(
              base + '/bookmark',
              'PUT',
              { enabled: !trip.saved },
              trip.saved ? 'Bookmark removed.' : 'Added to Saved diaries & copies.',
            )
          }
        >
          {trip.saved ? 'Remove bookmark' : 'Bookmark diary'}
        </button>
      </div>
      {!own && <TravellerSafetyActions id={trip.createdByUserId} name={trip.author} onBlocked={()=>navigate('/explore')} />}
      {own && <DiaryLinks trip={trip} />}
      {own && (
        <details>
          <summary className="cursor-pointer text-sm text-primary font-semibold">
            Share with a traveller
          </summary>
          <form
            className="mt-3 space-y-3"
            onSubmit={(e) => {
              e.preventDefault()
              change(
                base + '/share',
                'PUT',
                { recipient: recipient.trim(), enabled: true },
                'Diary shared.',
              )
            }}
          >
            <label className="block text-sm">
              Recipient’s @username (from their profile)
              <input
                required
                value={recipient}
                onChange={(e) => setRecipient(e.target.value)}
                className="mt-1 block w-full rounded-md"
              />
            </label>
            <div className="flex gap-2">
              <button className="action">Grant access</button>
              <button
                type="button"
                disabled={!recipient.trim()}
                className="action"
                onClick={() =>
                  change(
                    base + '/share',
                    'PUT',
                    { recipient: recipient.trim(), enabled: false },
                    'Private access removed.',
                  )
                }
              >
                Revoke access
              </button>
            </div>
          </form>
        </details>
      )}
    </section>
  )
}
