import { useState } from 'react'
import { UserButton } from '@clerk/react'
import { useStore } from '../../store/useStore'
import TripCard from '../../components/common/TripCard'

export default function Profile() {
  const { user, trips } = useStore()
  const [dark, setDark] = useState(() => document.documentElement.classList.contains('dark'))
  const [tab, setTab] = useState('Published')
  const groups = {
    Published: trips.filter((t) => t.createdByUserId === user.id && t.visibility === 'published'),
    Saved: trips.filter((t) => t.saved),
    Following: trips.filter((t) => t.following && t.visibility === 'published'),
    'Shared with me': trips.filter(
      (t) => t.createdByUserId !== user.id && t.visibility === 'private',
    ),
  }
  return (
    <main className="page-shell">
      <div className="flex items-center justify-between">
        <h1>Your profile</h1>
        <UserButton />
      </div>
      <section className="my-8 rounded-lg bg-white p-6 shadow-ambient">
        <h2>{user.name}</h2>
        <p className="my-3">{user.treditScore} helpful votes on your published tips</p>
        <p className="text-sm text-on-surface-variant">
          Give this traveller ID to someone who wants to share a private diary with you.
        </p>
        <code className="block break-all mt-2 select-all">{user.id}</code>
      </section>
      <label className="mb-6 flex items-center gap-3">
        <input
          type="checkbox"
          checked={dark}
          onChange={(event) => {
            const enabled = event.target.checked
            document.documentElement.classList.toggle('dark', enabled)
            localStorage.setItem('tredit-theme', enabled ? 'dark' : 'light')
            setDark(enabled)
          }}
        />
        Dark appearance
      </label>
      <div className="flex flex-wrap gap-2 mb-5">
        {Object.keys(groups).map((label) => (
          <button
            key={label}
            className="action"
            aria-pressed={label === tab}
            onClick={() => setTab(label)}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        {groups[tab].map((trip) => (
          <TripCard key={trip.id} trip={trip} />
        ))}
      </div>
      {!groups[tab].length && <p>No diaries here yet.</p>}
    </main>
  )
}
