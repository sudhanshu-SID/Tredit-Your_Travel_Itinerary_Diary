import { lazy, Suspense, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, MapPin } from 'lucide-react'
import { useStore } from '../../store/useStore'
import PinItem from '../../components/common/PinItem'

import DiaryActions from '../../components/trip/DiaryActions'

const TripMap = lazy(() => import('../../components/map/TripMap'))

function RecordedRoute({ trip }) {
  const [points, setPoints] = useState(null)
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  async function toggle() {
    if (open || points) {
      setOpen(!open)
      return
    }
    setBusy(true)
    try {
      const response = await fetch('/api/trips/' + trip.id + '/route')
      if (!response.ok) throw new Error('Could not load your recorded route.')
      setPoints(await response.json())
      setOpen(true)
    } catch {
      useStore.setState({ notice: 'Could not load your route. Check your connection and retry.' })
    } finally {
      setBusy(false)
    }
  }
  return (
    <section className="my-5">
      <button className="action" aria-expanded={open} disabled={busy} onClick={toggle}>
        {busy ? 'Loading route...' : open ? 'Hide private route' : 'View private route'}
      </button>
      {open &&
        (points.length || trip.pins.some((p) => Number.isFinite(p.lat)) ? (
          <div className="mt-3 h-64">
            <Suspense fallback={<p role="status">Opening map...</p>}>
              <TripMap isRecording={false} route={points} pins={trip.pins} />
            </Suspense>
          </div>
        ) : (
          <p className="mt-2">This diary has no recorded locations.</p>
        ))}
    </section>
  )
}

export default function TripDetail() {
  const { id } = useParams()
  const { user, change, trips } = useStore()
  const trip = trips.find((item) => item.id === id)

  if (!trip) {
    return (
      <main className="mx-auto max-w-lg px-6 py-16">
        <h1 className="mb-4 text-3xl font-bold">Diary unavailable</h1>
        <Link to="/ledger" className="text-primary underline">
          Open your Ledger
        </Link>
      </main>
    )
  }

  const groups = new Map(trip.days.map((day) => [day.day, { ...day, pins: [] }]))
  for (const pin of trip.pins) {
    const day = pin.day ?? 0
    if (!groups.has(day)) groups.set(day, { day, pins: [] })
    groups.get(day).pins.push(pin)
  }

  return (
    <main className="mx-auto max-w-2xl px-6 pt-8 pb-32">
      <Link to="/ledger" className="inline-flex items-center gap-2 text-primary font-semibold">
        <ArrowLeft size={16} /> Ledger
      </Link>
      <header className="py-8">
        <h1 className="text-4xl font-display font-extrabold break-words">{trip.title}</h1>
        <p className="mt-3 flex items-center gap-2 text-on-surface-variant">
          <MapPin size={16} />
          {trip.destination}
        </p>
      </header>
      <DiaryActions trip={trip} />
      {trip.createdByUserId === user.id && trip.status === 'archived' && (
        <RecordedRoute key={trip.id} trip={trip} />
      )}
      {trip.coverImage && (
        <img src={trip.coverImage} alt="" className="w-full h-52 object-cover rounded-2xl mb-8" />
      )}
      {[...groups.values()]
        .sort((a, b) => (a.day || Infinity) - (b.day || Infinity))
        .map((group) => (
          <section key={group.day} className="mb-8 space-y-3">
            <h2 className="text-2xl font-serif font-semibold">
              {group.day ? `Day ${group.day}` : 'Trip pins'}
              {group.title && ` · ${group.title}`}
            </h2>
            {group.summary && <p>{group.summary}</p>}
            {group.pins.map((pin) => (
              <div key={pin.id}>
                <PinItem pin={pin} />
                {!pin.sourceAuthor &&
                  pin.ethicalNote &&
                  trip.visibility === 'published' &&
                  (trip.createdByUserId === user.id ? (
                    <p className="text-sm mt-2">{pin.votes} helpful votes</p>
                  ) : (
                    <button
                      className="action mt-2"
                      aria-pressed={pin.voted}
                      onClick={() =>
                        change('/pins/' + pin.id + '/helpful', 'PUT', { enabled: !pin.voted })
                      }
                    >
                      {pin.voted ? 'Remove helpful vote' : 'Mark tip helpful'} ({pin.votes})
                    </button>
                  ))}
              </div>
            ))}
          </section>
        ))}
      {groups.size === 0 && (
        <p className="text-on-surface-variant">This diary has no entries yet.</p>
      )}
      {trip.status === 'active' && (
        <Link to="/trip" className="text-primary underline">
          Continue your diary
        </Link>
      )}
    </main>
  )
}
