import { cataloguePhoto, destinationPhoto } from '../../utils/destinationPhoto'
import { publicRead } from '../../utils/publicRead'
import Highlights from './Highlights'
import MediaImage from '../../components/common/MediaImage'
import { useEffect,useState } from 'react'
import { visitSeason } from '../../utils/visitSeason'
import { Link, useParams, useLocation } from 'react-router-dom'
import { MapPin, ArrowRight } from 'lucide-react'
import { useStore } from '../../store/useStore'
import DiaryCollection from '../../components/common/DiaryCollection'
import TipSearch from '../../components/common/TipSearch'

export default function Destination({guestDiaries}) {
  const { slug } = useParams()
  const {state} = useLocation()
  const browse = state?.browse ? '/explore?'+state.browse : '/explore?view=destinations'
  const { destinations, getPublishedTrips, loadDiscoveryData:authenticatedRead, accountVerified } = useStore()
  const loadDiscoveryData=guestDiaries?publicRead:authenticatedRead
  const [result,setResult]=useState(null)
  const online=(guestDiaries||accountVerified) && navigator.onLine
  useEffect(()=>{
    if(!online) return
    const controller=new AbortController()
    loadDiscoveryData('/catalog/'+encodeURIComponent(slug),controller.signal).then(data=>{if(!controller.signal.aborted && data?.name && data.slug===slug)setResult({slug,data})}).catch(error=>{if(!controller.signal.aborted)setResult({slug,error:error.message})})
    return ()=>controller.abort()
  },[slug,online,loadDiscoveryData])
  const dest = result?.slug===slug && result.data ? result.data : destinations.find(d=>d.slug===slug)
  if (!dest) return <main className="page-shell"><h1>{online && result?.slug!==slug ? 'Opening destination…' : 'Destination unavailable'}</h1><Link className="action mt-4" to={browse}>Browse destinations</Link></main>
  const season=visitSeason(dest)
  const banner=cataloguePhoto(dest)
  const name=dest.name.toLowerCase()
  const matchingPin = pin => pin.moderationState !== 'hidden' && [pin.locationName,pin.title].some(value => value?.toLowerCase().includes(name))
  const matchingDestination = trip => trip.destination.toLowerCase().includes(name)
  const trips = guestDiaries?[]:getPublishedTrips().filter(trip => matchingDestination(trip) || trip.pins.some(matchingPin))
  const tipTrips = trips.map(trip => matchingDestination(trip) ? trip : { ...trip, pins:trip.pins.filter(matchingPin) })
  return <main className="journal-page page-shell space-y-6">
    <Link className="inline-flex min-h-6 items-center text-sm font-semibold text-primary underline-offset-4 hover:underline" to={browse}>Back to destinations</Link>
    <header className="relative overflow-hidden rounded-lg">
      {banner ? <><MediaImage loading="eager" className="h-64 w-full object-cover" src={banner} alt="" /><div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 to-transparent px-6 pb-5 pt-14 text-white"><h1>{dest.name}</h1><p>{[dest.region,dest.country].filter(Boolean).join(', ')}</p></div></> : <div className="bg-primary/10 px-6 py-10"><MapPin className="text-primary mb-3" size={28}/><h1>{dest.name}</h1><p className="mt-2">{dest.region}, {dest.country}</p></div>}
      {banner && banner === destinationPhoto(dest.name) && <a href={'/photo-credits.html#'+dest.slug} className="absolute right-3 top-3 rounded-md bg-black/70 px-3 py-2 text-xs text-white hover:underline">Photo credit</a>}
    </header>
    {season && <section className="journal-panel p-5 sm:p-7 space-y-2" aria-label="Best time to visit">
      <h2 className="text-sm font-bold uppercase tracking-widest">Best time to visit</h2>
      <p className="text-2xl font-semibold">{season.months}</p>
      <p className="text-on-surface-variant">{season.reason}</p>
    </section>}
    <Highlights dest={dest} />
    <div className="flex flex-wrap gap-2"><Link to={'/explore/map?place='+dest.slug} className="action gap-2"><MapPin size={18}/>Find practical spots</Link><Link to={'/plan/new?destination='+encodeURIComponent(dest.name)} className="action gap-2">Plan a trip <ArrowRight size={16}/></Link></div>
    <section className="space-y-3" aria-label="Responsible travel guide">
      <h2 className="text-2xl font-extrabold">Travel responsibly in {dest.name}</h2>
      {dest.guide?.length ? <div className="space-y-3">{dest.guide.map((guide,index)=><article key={index} className="travel-tip space-y-2"><h3 className="text-lg font-bold">{guide.title}</h3><p className="text-sm leading-relaxed">{guide.text}</p><p className="text-xs text-on-surface-variant">{guide.sourceName.startsWith('Wikipedia') ? 'Destination reference checked' : 'Source reviewed'} {guide.reviewedOn}</p><a className="inline-flex min-h-6 items-center text-sm font-semibold text-primary underline underline-offset-4" href={guide.source} target="_blank" rel="noreferrer">{guide.sourceName}</a></article>)}</div> : <p className="text-sm">Connect to see the latest destination guide.</p>}
      <p className="text-xs text-on-surface-variant">Check current access, schedules and facilities with the local source before visiting.</p>
    </section>
    <h2 className="text-2xl font-extrabold">Traveller itineraries in {dest.name}</h2>
    {guestDiaries?guestDiaries(dest.name):<><DiaryCollection filters={{scope:"published",destination:dest.name}} trips={trips} empty="No community diaries yet. Plan your own visit using the action above."/>
    <TipSearch trips={tipTrips} destination={dest.name} /></>}
  </main>
}
