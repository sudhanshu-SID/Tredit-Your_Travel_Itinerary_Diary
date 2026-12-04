import { Link, useParams } from 'react-router-dom'
import { useStore } from '../../store/useStore'
import TripCard from '../../components/common/TripCard'
import PinItem from '../../components/common/PinItem'

export default function Destination() {
  const { slug } = useParams()
  const { destinations, getPublishedTrips } = useStore()
  const dest = destinations.find((d) => d.slug === slug)
  if (!dest)
    return (
      <main className="page-shell">
        <h1>Destination unavailable</h1>
        <Link to="/explore">Explore diaries</Link>
      </main>
    )
  const trips = getPublishedTrips().filter((t) =>
    t.destination.toLowerCase().includes(dest.name.toLowerCase()),
  )
  const tips = trips.flatMap((t) =>
    t.pins.filter((p) => p.ethicalNote).map((pin) => ({ id: t.id, pin })),
  )
  return (
    <main className="page-shell">
      <Link className="text-primary" to="/explore">
        Back to Explore
      </Link>
      <header className="relative my-5 overflow-hidden rounded-lg">
        <img className="h-64 w-full object-cover" src={dest.image} alt="" />
        <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 to-transparent px-6 pb-5 pt-14 text-white">
          <h1>{dest.name}</h1>
          <p>{dest.region}</p>
        </div>
      </header>
      <h2>Insider pins</h2>
      <div className="grid gap-3 my-4">
        {tips.map(({ id, pin }) => (
          <Link key={pin.id} to={'/trip/' + id}>
            <PinItem pin={pin} />
          </Link>
        ))}
      </div>
      {!tips.length && <p>No traveller has published a tip here yet.</p>}
      <h2 className="mt-8">Community diaries</h2>
      <div className="grid gap-4 mt-4 sm:grid-cols-2">
        {trips.map((t) => (
          <TripCard key={t.id} trip={t} />
        ))}
      </div>
      {!trips.length && (
        <Link to="/trip" className="action">
          Start a diary
        </Link>
      )}
    </main>
  )
}
