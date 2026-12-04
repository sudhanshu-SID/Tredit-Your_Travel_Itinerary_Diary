import { useState } from 'react'
import { useStore } from '../../store/useStore'

export default function DiaryActions({ trip }) {
  const { user, change } = useStore()
  const [recipient, setRecipient] = useState('')
  const base = '/trips/' + trip.id
  const own = trip.createdByUserId === user.id
  const published = trip.visibility === 'published'
  return (
    <section aria-label="Diary sharing" className="space-y-4 my-5">
      <p className="text-sm text-on-surface-variant">
        {trip.author} · {published ? 'Published diary' : 'Private diary'}
      </p>
      <div className="flex flex-wrap gap-2">
        {published && !own && (
          <button
            className="action"
            onClick={() =>
              change(
                base + '/import',
                'POST',
                {},
                'Itinerary copied to upcoming plans in your Ledger.',
              )
            }
          >
            Use as a trip plan
          </button>
        )}
        {own && trip.status === 'draft' && (
          <button
            className="action"
            onClick={() => change(base + '/start', 'POST', {}, 'Your trip is active.')}
          >
            Start this trip
          </button>
        )}
        {own && trip.status === 'archived' && (
          <button
            className="action"
            onClick={() =>
              change(
                base + '/visibility',
                'PUT',
                { published: !published },
                published ? 'Diary made private.' : 'Diary published.',
              )
            }
          >
            {published ? 'Make private' : 'Publish diary'}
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
              trip.saved ? 'Bookmark removed.' : 'Saved to your profile.',
            )
          }
        >
          {trip.saved ? 'Remove bookmark' : 'Bookmark diary'}
        </button>
      </div>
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
              Recipient’s traveller ID (from their profile)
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
