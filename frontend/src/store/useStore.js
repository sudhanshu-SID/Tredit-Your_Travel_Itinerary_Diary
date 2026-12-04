import { create } from 'zustand'
import { destinations } from './destinations'

async function request(path, method = 'GET', body) {
  const response = await fetch('/api' + path, {
    method,
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  if (!response.ok) {
    const message = await response.json().catch(() => ({}))
    throw new Error(message.error || 'Could not reach your diary. Try again.')
  }
  if (response.headers.get('content-type')?.includes('application/json')) return response.json()
}

export const useStore = create((set, get) => {
  let generation = 0
  let queue = Promise.resolve()
  async function refresh(owner, version) {
    const { trips } = await request('/state')
    if (version !== generation) return
    const own = trips.filter((t) => t.createdByUserId === owner.id)
    const enriched = trips.map((t) => {
      const photo = t.pins.find((pin) => pin.hasPhoto)
      return {
        ...t,
        coverImage: photo
          ? '/api/pins/' + photo.id + '/photo'
          : destinations.find((d) => t.destination.toLowerCase().includes(d.name.toLowerCase()))
              ?.image || 'https://images.unsplash.com/photo-1488646953014-85cb44e25828?w=800&q=80',
      }
    })
    set({
      trips: enriched,
      activeTrip:
        enriched.find((t) => t.createdByUserId === owner.id && t.status === 'active') || null,
      user: {
        ...owner,
        treditScore: own.reduce((sum, t) => sum + t.treditScore, 0),
        savedTrips: trips.filter((t) => t.saved).map((t) => t.id),
      },
      ready: true,
    })
  }
  function change(path, method, body, message) {
    const version = generation
    const owner = get().user
    const perform = async () => {
      if (!owner || version !== generation) return false
      try {
        await request(path, method, body)
        await refresh(owner, version)
        if (version === generation && message) set({ notice: message })
        return version === generation
      } catch (error) {
        if (version === generation) set({ notice: error.message })
        return false
      }
    }
    queue = queue.then(perform, perform)
    return queue
  }
  return {
    user: null,
    trips: [],
    destinations,
    ready: false,
    error: '',
    notice: '',
    activeTrip: null,
    isRecording: false,
    reset() {
      generation++
      set({
        user: null,
        trips: [],
        activeTrip: null,
        isRecording: false,
        ready: false,
        error: '',
        notice: '',
      })
    },
    async open(owner) {
      get().reset()
      const version = generation
      try {
        await request('/profile', 'POST', { name: owner.name })
        await refresh(owner, version)
      } catch (error) {
        if (version === generation) set({ error: error.message })
      }
    },
    change,
    startTrip: (data) => change('/trips', 'POST', data, 'Trip diary started.'),
    pauseRecording: () => set({ isRecording: false }),
    resumeRecording: () => set({ isRecording: true }),
    endDay: () =>
      change(
        '/trips/' + get().activeTrip.id + '/day',
        'POST',
        { day: get().activeTrip.currentDay },
        'Your next day is open.',
      ),
    finishTrip() {
      get().pauseRecording()
      return change(
        '/trips/' + get().activeTrip.id + '/finish',
        'POST',
        {},
        'Trip saved to your Ledger.',
      )
    },
    async addRoutePoint([lat, lng]) {
      const tripId = get().activeTrip?.id
      if (!tripId || !get().isRecording) return
      try {
        await request('/trips/' + tripId + '/route', 'POST', { lat, lng })
        set((state) =>
          state.activeTrip?.id === tripId
            ? {
                activeTrip: { ...state.activeTrip, route: [...state.activeTrip.route, [lat, lng]] },
              }
            : {},
        )
      } catch {
        if (get().activeTrip?.id === tripId)
          set({
            isRecording: false,
            notice: 'Tracking paused. Check your connection and resume when ready.',
          })
      }
    },
    addPin: (pin) =>
      change('/trips/' + get().activeTrip.id + '/pins', 'POST', pin, 'Pin saved to your diary.'),
    getPublishedTrips: () => get().trips.filter((t) => t.visibility === 'published'),
    getPastTrips: () =>
      get().trips.filter((t) => t.status === 'archived' && t.createdByUserId === get().user?.id),
    getFutureTrips: () =>
      get().trips.filter((t) => t.status === 'draft' && t.createdByUserId === get().user?.id),
  }
})
