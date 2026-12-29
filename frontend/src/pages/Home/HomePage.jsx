import { destinationPhoto } from '../../utils/destinationPhoto'
import MediaImage from '../../components/common/MediaImage'
import { useEffect, useRef, useState } from 'react'
import { Search, ArrowRight, ArrowDown, Plane, Leaf, Camera, Footprints, MapPin, ArrowUpRight, Heart } from 'lucide-react'
import { useStore } from '../../store/useStore'
import TripCard from '../../components/common/TripCard'
import gsap from 'gsap'
import { Link, useNavigate } from 'react-router-dom'
import './home.css'
import HomeMission from './HomeMission'
import PolicyLinks from '../../components/common/PolicyLinks'
import { CompanionLink } from '../Explore/Companions'

const postcards = [
  ['jaipur','Jaipur','India'],
  ['kyoto','Kyoto','Japan'],
  ['paris','Paris','France'],
  ['agra','Agra','India'],
  ['kerala','Kerala','India']
]

export default function HomePage({guestDiaries}) {
  const { getPublishedTrips, activeTrip:currentTrip, user, unreadHelpful } = useStore()
  const activeTrip=guestDiaries?null:currentTrip
  const publishedTrips = guestDiaries?[]:getPublishedTrips()

  const [query, setQuery] = useState('')
  const navigate = useNavigate()
  const heroRef = useRef(null)
  const contentRef = useRef(null)

  useEffect(() => {
    const motion = gsap.matchMedia()
    motion.add('(prefers-reduced-motion: no-preference)', context => {
      gsap.fromTo(
        heroRef.current.querySelector('[data-hero-media]'),
        { scale: 1.035 },
        { scale: 1, duration: 1.3, ease: 'power3.out' },
      )
      gsap.fromTo(
        heroRef.current.querySelectorAll('[data-hero-reveal]'),
        { y: 14, opacity: 0.8 },
        { y: 0, opacity: 1, duration: 0.65, stagger: 0.09, ease: 'power3.out' },
      )
      if (!('IntersectionObserver' in window)) return
      context.add('reveal', target => {
        const elements = target.hasAttribute('data-home-steps') ? target.children : target
        gsap.fromTo(elements, { y: 18, opacity: 0.8 }, {
          y: 0, opacity: 1, duration: 0.55, stagger: 0.1, ease: 'power3.out',
        })
      })
      const observer = new IntersectionObserver(entries => {
        entries.forEach(entry => {
          if (entry.isIntersecting) {
            context.reveal(entry.target)
            observer.unobserve(entry.target)
          }
        })
      }, { threshold: 0.12 })
      contentRef.current.querySelectorAll('[data-home-reveal], [data-home-steps], .stagger-fade-in').forEach(target => observer.observe(target))
      return () => observer.disconnect()
    })
    return () => motion.revert()
  }, [])

  return (
    <>
      <main className="home-page" ref={contentRef}>
        <section ref={heroRef} className="travel-hero">
          <div className="hero-stage">
            <div className="hero-copy">
              <h1 data-hero-reveal>Your travels.<br/><em>Your diary.</em></h1>
              <p data-hero-reveal>
                Pin the places you loved, add a photo and keep the stories behind each stop. Share a tip when it might help the next traveller.
              </p>
              <div className="hero-actions" data-hero-reveal>
                <Link to="/trip">{activeTrip ? 'Continue my diary' : 'Start my diary'} <ArrowUpRight size={19}/></Link>
                <a href="#how-tredit-works">How Tredit works <ArrowDown size={16}/></a>
              </div>
            </div>
            <div className="postcards" data-hero-media>
              {postcards.slice(0,3).map(([slug,city,country])=><Link key={slug} to={'/destination/'+slug} className="postcard">
                <img src={destinationPhoto(city)} alt="" loading="eager"/>
                <span>{city}<small>{country}</small></span>
              </Link>)}
              <svg className="flight-path" viewBox="0 0 220 90" aria-hidden="true"><path d="M3 78C35 22 91 65 99 31C106 -12 48 13 74 44S165 70 213 9" fill="none" stroke="currentColor" strokeWidth="2.3" strokeDasharray="6 6"/></svg>
              <Plane className="flight-plane" fill="currentColor" aria-hidden="true"/>
            </div>
          </div>
          <div className="hero-base">
            <form
              data-hero-reveal
              onSubmit={(event) => {
                event.preventDefault()
                navigate('/explore?view=destinations&q=' + encodeURIComponent(query))
              }}
              className="home-search flex items-center gap-1 rounded-full bg-white p-1"
            >
              <div className="flex-grow min-w-0 flex items-center gap-2 px-2 sm:px-4">
                <Search size={20} className="shrink-0 text-primary" />
                <input
                  className="bg-transparent border-none focus:ring-0 w-full text-on-surface font-medium placeholder:text-on-surface-variant dark:placeholder:text-slate-300 outline-none"
                  aria-label="Search destinations or travel diaries"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Where to next?"
                  type="text"
                />
              </div>
              <button className="bg-primary hover:bg-primary-container text-white px-4 sm:px-6 py-3 rounded-full font-bold transition-all active:scale-95 whitespace-nowrap">
                Explore
              </button>
            </form>
            <Link to="/plan/new" className="plan-link">Start planning <ArrowRight size={16}/></Link>
            <a href="/photo-credits.html#ladakh" className="hero-credit"><MapPin size={16}/>Zanskar, Ladakh</a>
          </div>
        </section>
        <section className="care-strip" aria-label="Responsible travel tips">
          <h2>Travel with care</h2>
          <p><Leaf/>Carry your litter back.</p>
          <p><Camera/>Ask before taking portraits.</p>
          <p><Footprints/>Stay on marked trails.</p>
        </section>
        {!guestDiaries&&<CompanionLink onlyUpdates/>}
        <HomeMission activeTrip={activeTrip} />

        {!guestDiaries&&<section className="home-tools mx-auto grid max-w-6xl px-6 md:grid-cols-3">
          <Link to="/trip">
            <h2 className="text-2xl">{activeTrip?.title || 'Start a travel diary'}</h2>
            <p className="mt-2 text-on-surface-variant">
              {activeTrip
                ? `Day ${activeTrip.currentDay} · ${activeTrip.destination} · ${activeTrip.pins.length} pins`
                : 'Start a private diary and record your first stop.'}
            </p>
            <span className="mt-4 inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-3 text-sm font-bold text-white">{activeTrip ? 'Continue diary' : 'Start diary'} <ArrowRight size={16}/></span>
          </Link>
          <Link to="/profile?tab=contributions">
            <h2 className="text-2xl">Tredit Score</h2>
            <p className="mt-2"><span className="font-bold">{user.treditScore}</span> helpful votes on your tips and spots</p>
            <p className="mt-2 text-sm font-semibold text-primary">{unreadHelpful > 0 ? `${unreadHelpful} new helpful ${unreadHelpful === 1 ? 'vote' : 'votes'}` : 'View contribution history'} <ArrowRight size={14} className="inline" aria-hidden="true" /></p>
          </Link>
          <Link to="/plan/new">
            <h2 className="text-2xl">Plan your next trip</h2>
            <p className="mt-2 text-on-surface-variant">Choose your travel dates and build a day-by-day itinerary before departure.</p>
            <span className="mt-4 inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-3 text-sm font-bold text-white">Build itinerary <ArrowRight size={16}/></span>
          </Link>
        </section>}
        {/* Dynamic Destinations (Bento Grid) */}
        <section className="destinations px-6 py-16 max-w-6xl mx-auto">
          <div className="flex justify-between items-end gap-4 flex-wrap mb-7 stagger-fade-in">
            <div>
              <h2 className="font-headline text-3xl font-extrabold text-on-surface tracking-tight mb-2">
                Destinations
              </h2>
              <p className="text-on-surface-variant text-sm font-medium">
                Find travel diaries and practical advice by destination
              </p>
            </div>
            <Link
              to="/explore?view=destinations"
              className="text-primary font-bold text-sm hover:underline flex min-h-6 items-center gap-1"
            >
              Explore All <ArrowRight size={16} />
            </Link>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-2 stagger-fade-in">
            {postcards.slice().reverse().map(([slug,city,country],i)=>(
              <Link key={slug} to={'/destination/'+slug} className={'relative group overflow-hidden rounded-sm '+(i===0?'col-span-2 h-60 md:row-span-2 md:h-full':'h-52')}>
                <MediaImage alt="" src={destinationPhoto(city)} className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-105"/>
                <div className="absolute inset-0 flex items-end justify-between bg-gradient-to-t from-black/80 via-transparent to-transparent p-3 sm:p-5 text-white">
                  <div><p className="text-xs font-semibold">{country}</p><h3 className="text-2xl">{city}</h3></div><ArrowRight/>
                </div>
              </Link>
            ))}
          </div>
        </section>

        <section className="community" aria-labelledby="community-heading">
          <div className="mx-auto max-w-7xl px-6">
            <div className="community-heading">
              <h2 id="community-heading">Community Diaries</h2>
              <p>See the places fellow travellers loved and the tips they brought home.</p>
              <Link to="/explore">Explore diaries <ArrowUpRight size={18}/></Link>
            </div>
            {guestDiaries||<div className="diary-grid">
              {publishedTrips.map(trip => <TripCard key={trip.id} trip={trip} featured />)}
            </div>}
            {!guestDiaries&&!publishedTrips.length && (
              <p>
                No published diaries yet. Share a trip from My trips to contribute the first one.
              </p>
            )}
          </div>
        </section>
      </main>
      <footer className="home-footer">
        <PolicyLinks/>
        <a href="/about">About us <ArrowUpRight className="inline" size={16}/></a>
        <p>made with love <Heart size={15} fill="currentColor" aria-hidden="true"/> <span>~A fellow traveller SID</span></p>
      </footer>
    </>
  )
}
