import { CompanionLink } from '../Explore/Companions'
import { destinationPhoto } from '../../utils/destinationPhoto'
import MediaImage from '../../components/common/MediaImage'
import { Link, useSearchParams } from 'react-router-dom'
import { useEffect, useRef } from 'react'
import { Compass, ArrowUpRight } from 'lucide-react'
import { useStore } from '../../store/useStore'
import gsap from 'gsap'
import { useDiaryPage } from '../../utils/useDiaryPage'
import { DiaryPageControls } from '../../components/common/DiaryCollection'
import { pinPhotoUrl,stopPhotoUrl } from '../../utils/pinPhotoUrl'
import { planSummary } from '../../utils/planDates'

export default function Ledger() {
  const { user, getPastTrips, getFutureTrips, pendingTripIds } = useStore()
  const [params, setParams] = useSearchParams()
  const activeTab = params.get('tab') === 'future' ? 'future' : 'past'
  const setActiveTab = tab => setParams(tab === 'future' ? { tab: 'future' } : {})

  const headerRef = useRef(null)

  const pastTrips = getPastTrips()
  const futureTrips = [...getFutureTrips()].sort((a, b) => (a.planStart || '9999').localeCompare(b.planStart || '9999'))

  const page=useDiaryPage({scope:activeTab})
  const local=activeTab==='past'?pastTrips:futureTrips
  const remote=page.trips.filter(trip=>!pendingTripIds.includes(trip.id)||local.some(item=>item.id===trip.id)).map(trip=>local.find(item=>item.id===trip.id)||trip)
  const displayTrips=page.online&&!page.loading&&!page.error?[...local.filter(trip=>page.offset===0&&pendingTripIds.includes(trip.id)&&!remote.some(item=>item.id===trip.id)),...remote]:local

  useEffect(() => {
    const motion=gsap.matchMedia()
    motion.add('(prefers-reduced-motion: no-preference)',()=>{
    const tl = gsap.timeline()
    tl.fromTo(
      headerRef.current,
      { y: -20, opacity: 0 },
      { y: 0, opacity: 1, duration: 0.6, ease: 'power3.out' },
    )
    tl.fromTo(
      '.stagger-card',
      { y: 20, opacity: 0 },
      { y: 0, opacity: 1, duration: 0.5, stagger: 0.1, ease: 'power2.out' },
      '-=0.4',
    )
    return ()=>tl.revert()
    })
    return ()=>motion.revert()
  }, [activeTab])

  return (
    <div className="ledger-page">
      <main className="pb-32 space-y-8 max-w-4xl mx-auto px-5 sm:px-6">
        <header ref={headerRef} className="travel-heading">
          <h1>My trips</h1>
          <div className="flex gap-1 rounded-full bg-surface-container p-1">
            <button
              onClick={() => setActiveTab('past')}
              aria-pressed={activeTab === 'past'}
              className={`px-6 min-h-11 py-2 rounded-full text-sm font-bold transition-all ${activeTab === 'past' ? 'bg-white shadow-sm text-primary' : 'text-on-surface-variant hover:text-on-surface'}`}
            >
              Past
            </button>
            <button
              onClick={() => setActiveTab('future')}
              aria-pressed={activeTab === 'future'}
              className={`px-6 min-h-11 py-2 rounded-full text-sm font-bold transition-all ${activeTab === 'future' ? 'bg-white shadow-sm text-primary' : 'text-on-surface-variant hover:text-on-surface'}`}
            >
              Future
            </button>
          </div>
        </header>
        <CompanionLink/>
        <section className="trip-stats stagger-card">
          <div>
            <h2>Trip History</h2>
            <Link to="/profile?tab=contributions">View contribution history <ArrowUpRight size={16}/></Link>
          </div>
          <dl>
            <div><dt>Tredit Score</dt><dd>{user.treditScore}</dd></div>
            <div><dt>Total Trips</dt><dd>{pastTrips.length}</dd></div>
            <div><dt>Published diaries</dt><dd>{pastTrips.filter(t => t.visibility === 'published').length}</dd></div>
          </dl>
        </section>

        {/* List Section */}
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
            <h3 className="text-2xl tracking-tight">
              {activeTab === 'past' ? 'Completed Journeys' : 'Upcoming Plans'}
            </h3>
            <Link to="/plan/new" className="action action-primary">Plan a trip</Link>
          </div>

          {displayTrips.length > 0 ? (
            <div className="divide-y divide-outline-variant/50 border-y border-outline-variant/50">
              {displayTrips.map((trip) => (
                <Link
                  to={`/trip/${trip.id}`}
                  key={trip.id}
                  className="stagger-card group flex items-center gap-3 sm:gap-6 py-5 hover:bg-surface-container-low"
                >
                  <div className="w-20 h-24 sm:w-36 sm:h-28 shrink-0 rounded-sm overflow-hidden bg-surface-container relative">
                    <MediaImage
                      alt="" sizes="80px"
                      className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-700"
                      src={trip.coverImage||(trip.coverPin?pinPhotoUrl(trip.coverPin,true):trip.coverStop?stopPhotoUrl(trip.coverStop,true):undefined)||destinationPhoto(trip.destination)}
                    />
                    <div className="absolute inset-0 bg-black/10 group-hover:bg-transparent transition-colors"></div>
                  </div>

                  <div className="flex-grow min-w-0">
                    <h4 className="font-bold text-lg sm:text-2xl text-on-surface break-words">
                      {trip.title}
                    </h4>
                    <p className="text-sm font-medium text-on-surface-variant mt-1 [overflow-wrap:anywhere]">
                      <Compass size={14} className="inline text-primary" />{' '}
                      {trip.destination} · {trip.status === 'draft' ? (trip.summary?trip.stopCount:trip.plannedStops?.length || 0) + ' planned stops' : (trip.summary?trip.pinCount:trip.pins.length) + ' pins'}
                    </p>
                    {trip.status === 'draft' && <p className="mt-2 text-xs text-on-surface-variant">{planSummary(trip)}</p>}
                  </div>

                  {trip.status !== 'draft' && <div className="text-right shrink-0 px-1 flex flex-col justify-center items-end border-l border-outline-variant/20 pl-2">
                    <p className="text-xl font-black text-primary">+{trip.treditScore}</p>
                    <p className="text-[9px] font-bold text-on-surface-variant uppercase tracking-widest mt-0.5">
                      Score
                    </p>
                  </div>}
                </Link>
              ))}
            </div>
          ) : (
            <div className="text-center py-10 px-4 bg-surface-container-lowest rounded-lg border border-outline-variant/40 stagger-card">
              <Compass size={48} className="mx-auto text-outline-variant/50 mb-4" />
              <p className="text-on-surface-variant font-medium">{activeTab === 'future' ? 'No upcoming plans yet.' : 'No completed trips yet.'}</p>
              <p className="mt-2 text-sm text-on-surface-variant">{activeTab==='future'?'Create an itinerary for your next journey.':'Record a diary and finish it to keep it here.'}</p>
              <Link className="action action-primary mt-4" to={activeTab==='future'?'/plan/new':'/trip'}>{activeTab==='future'?'Create a plan':'Start a diary'}</Link>
            </div>
          )}
        </section>
        <DiaryPageControls page={page}/>
      </main>
    </div>
  )
}
