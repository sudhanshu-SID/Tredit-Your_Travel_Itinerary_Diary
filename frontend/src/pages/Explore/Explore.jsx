import { useState, useEffect, useRef } from 'react'
import { Search } from 'lucide-react'
import { useStore } from '../../store/useStore'
import TripCard from '../../components/common/TripCard'
import TipSearch from '../../components/common/TipSearch'
import DestinationResults from './DestinationResults'
import EntryResults from './EntryResults'
import { useDiaryPage } from '../../utils/useDiaryPage'
import DiaryCollection, { DiaryPageControls } from '../../components/common/DiaryCollection'
import { filterDiaries } from '../../utils/discoveryFilters'
import { Link, useSearchParams } from 'react-router-dom'
import gsap from 'gsap'

export default function Explore() {
  const [activeFilter, setActiveFilter] = useState('All')
  const [params, setParams] = useSearchParams()
  const searchQuery = params.get('q') || ''
  const view = ['tips','destinations','entries'].includes(params.get('view')) ? params.get('view') : 'diaries'
  const duration = params.get('duration') || ''
  const season = params.get('season') || ''
  const style = params.get('style') || ''
  const resultsRef = useRef(null)

  const { getPublishedTrips } = useStore()
  const allPublishedTrips = getPublishedTrips()

  // Filter trips based on activeFilter and searchQuery
  const page=useDiaryPage({scope:"published",q:searchQuery,category:activeFilter,duration,season,style},view==="diaries")
  const filteredTrips = page.online?page.trips:filterDiaries(allPublishedTrips, {query:searchQuery,category:activeFilter,duration,season,style})
  function setFilter(name,value) {
    setParams(current=>{const next=new URLSearchParams(current);if(value)next.set(name,value);else next.delete(name);return next},{replace:true})
  }

  function setView(nextView) {
    setParams(current => {
      const next = new URLSearchParams(current)
      if (nextView !== 'diaries') next.set('view',nextView)
      else {
        next.delete('view')
        next.delete('category')
      }
      return next
    })
  }

  function setSearchQuery(value) {
    setParams(current => {
      const next = new URLSearchParams(current)
      if (value) next.set('q', value)
      else next.delete('q')
      return next
    }, { replace: true })
  }

  useEffect(() => {
    const motion = gsap.matchMedia()
    motion.add('(prefers-reduced-motion: no-preference)', () => {
      gsap.fromTo(resultsRef.current, { y: 8, opacity: 0.85 }, { y: 0, opacity: 1, duration: 0.35, ease: 'power3.out' })
    })
    return () => motion.revert()
  }, [view])

  return (
    <div className="bg-surface text-on-surface min-h-[100dvh] pb-32 font-body selection:bg-primary-container selection:text-on-surface">
      {/* Dynamic Background Blur */}
      <div className="fixed top-0 left-0 w-full h-96 bg-gradient-to-b from-primary/5 via-secondary/5 to-transparent pointer-events-none -z-10"></div>



      <main className="pt-8 pb-32 max-w-7xl mx-auto px-6 space-y-8">
        <h1 className="sr-only">Explore</h1>
        <div className="space-y-6">
          {view === 'diaries' && <div className="flex flex-col gap-2 max-w-2xl">
            <h2 className="text-4xl md:text-5xl font-extrabold font-headline tracking-tight leading-tight">
              Find your next
              <br />
              <span className="text-primary italic font-serif">adventure.</span>
            </h2>
            <p className="text-on-surface-variant text-base font-medium mt-2">
              Browse public diaries shared by travellers, including your own published trips. Find your private diaries in <Link className="font-bold text-primary underline" to="/ledger">My trips</Link>.
            </p>
          </div>}

          <div role="group" aria-label="Explore content" className="flex flex-wrap gap-2 border-b border-outline-variant/40 pb-3">
            {[{ value: 'diaries', label: 'Travel diaries' }, { value: 'destinations', label: 'Destinations' }, { value: 'tips', label: 'Practical tips' }, { value:'entries',label:'Places & entries' }].map(item => (
              <button key={item.value} aria-pressed={view === item.value} onClick={() => setView(item.value)} className={`rounded-md px-4 py-3 text-sm font-bold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${view === item.value ? 'bg-primary text-white' : 'bg-surface-container-low text-on-surface-variant hover:bg-surface-container-high'}`}>
                {item.label}
              </button>
            ))}
            <Link to="/explore/map" className="rounded-md bg-surface-container-low px-4 py-3 text-sm font-bold text-primary hover:bg-surface-container-high">Community map</Link>
          </div>
        </div>

        <div ref={resultsRef}>
          {view === 'tips' ? (
            <TipSearch trips={allPublishedTrips} />
          ) : (
            <div className="space-y-6">
              <div className="flex items-center gap-3 bg-white rounded-md p-3 border border-outline-variant/40 flex-nowrap focus-within:border-primary/50 focus-within:ring-2 focus-within:ring-primary/30 transition-all">
                <div className="flex-1 min-w-0 flex items-center gap-3 pl-2 sm:pl-5">
                  <Search size={22} className="text-primary shrink-0" aria-hidden="true" />
                  <input
                    className="bg-transparent border-none focus:ring-0 w-full text-base font-medium placeholder:text-on-surface-variant dark:placeholder:text-slate-300 outline-none"
                    aria-label={view === 'diaries' ? "Search travel diaries" : "Search places"}
                    placeholder={view === 'diaries' ? "Search destinations, diaries or contributors" : view === "destinations" ? "Search by destination or traveller name" : "Search destinations, places or notes"}
                    type="search"
                    value={searchQuery}
                    onChange={event => setSearchQuery(event.target.value)}
                  />
                </div>
              </div>
              {view === 'destinations' ? <>
                <DestinationResults key={searchQuery} query={searchQuery} />
                <section className="space-y-4">
                  <h2 className="text-2xl font-extrabold">Traveller itineraries</h2>
                  <DiaryCollection filters={{scope:'published',q:searchQuery}}
                    trips={filterDiaries(allPublishedTrips,{query:searchQuery})}
                    empty="No published itineraries found. Try another destination or traveller." />
                </section>
              </> : view === 'entries' ? <EntryResults key={searchQuery} query={searchQuery} /> : <>
              {searchQuery.trim() && <DestinationResults key={searchQuery} query={searchQuery} />}
              <div className="grid gap-2 sm:grid-cols-3" aria-label="Journey filters">
                <label className="text-sm font-semibold">Duration<select className="mt-1 block w-full rounded-md" value={duration} onChange={event=>setFilter('duration',event.target.value)}><option value="">Any length</option><option value="short">1-3 days</option><option value="week">4-7 days</option><option value="long">8+ days</option></select></label>
                <label className="text-sm font-semibold">Travel season<select className="mt-1 block w-full rounded-md" value={season} onChange={event=>setFilter('season',event.target.value)}><option value="">Any time</option><option value="winter">Dec-Feb</option><option value="spring">Mar-May</option><option value="summer">Jun-Aug</option><option value="autumn">Sep-Nov</option></select></label>
                <label className="text-sm font-semibold">Travel style<select className="mt-1 block w-full rounded-md" value={style} onChange={event=>setFilter('style',event.target.value)}><option value="">All styles</option><option value="food">Food & local businesses</option><option value="nature">Nature & wildlife</option><option value="culture">Culture & heritage</option><option value="transport">Public transport</option><option value="stay">Local stays</option></select></label>
              </div>
              <div className="flex flex-wrap gap-2" role="group" aria-label="Diary categories">
                {['All', 'Food', 'Spot', 'Stay', 'Transport'].map(filter => (
                  <button
                    key={filter}
                    onClick={() => setActiveFilter(filter)}
                    aria-pressed={activeFilter === filter}
                    className={`px-4 py-2 rounded-full text-sm font-semibold whitespace-nowrap transition-colors ${activeFilter === filter ? 'bg-secondary text-white' : 'bg-surface-container-low text-on-surface-variant hover:bg-surface-container-high'}`}
                  >
                    {filter}
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {filteredTrips.length ? filteredTrips.map(trip => (
                  <TripCard key={trip.id} trip={trip} />
                )) : !page.loading&&!page.error ? (
                  <div className="col-span-full rounded-md bg-surface-container-low p-6">
                    <h3 className="text-lg font-bold text-on-surface mb-2">No trips found</h3>
                    <p className="text-sm text-on-surface-variant">Try a different search or category. You can also search practical tips directly.</p>
                  </div>
                ) : null}
              </div>
              <DiaryPageControls page={page}/>
              </>}
            </div>
          )}
        </div>
      </main>
    </div>
  )
}
