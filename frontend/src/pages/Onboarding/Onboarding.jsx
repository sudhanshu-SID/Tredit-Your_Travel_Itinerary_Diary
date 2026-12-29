import { WelcomeInterests } from '../../components/common/Interests'
import { createElement } from 'react'
import { Link } from 'react-router-dom'
import { Compass, CalendarDays, Camera, HandHeart, ArrowRight, Shield } from 'lucide-react'
import { useStore } from '../../store/useStore'

export default function Onboarding() {
  const complete=useStore(state=>state.completeOnboarding)
  const steps=[
    {Icon:CalendarDays,title:'Plan before you go',text:'Choose travel dates and build a day-by-day itinerary.',to:'/plan/new',action:'Plan a trip'},
    {Icon:Camera,title:'Keep your memories',text:'Record places, photos and notes in your private diary, even offline.',to:'/trip',action:'Start a travel diary'},
    {Icon:HandHeart,title:'Help fellow travellers',text:'Find useful community advice and share your own discoveries when ready.',to:'/explore',action:'Explore shared diaries'},
  ]
  return <main className="min-h-[100dvh] bg-surface">
    <header className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-5 sm:px-8">
      <div className="flex items-center gap-2"><span className="rounded-xl bg-primary p-2 text-white"><Compass size={23} aria-hidden="true"/></span><span className="text-2xl font-extrabold tracking-tight">Tredit.</span></div>
      <Link to="/" onClick={complete} className="action">Go to Home</Link>
    </header>
    <div className="mx-auto grid max-w-6xl items-start gap-4 px-4 pb-10 pt-2 sm:px-8 md:grid-cols-[1fr_1fr] md:gap-12 md:pt-14">
      <section className="relative isolate overflow-hidden rounded-2xl bg-[#102b40] p-5 text-white sm:p-8 lg:min-h-[420px] lg:flex lg:flex-col lg:justify-end">
        <div className="absolute inset-0 -z-10 bg-gradient-to-b from-[#102b40] via-[#102b40]/85 to-black/90"/>
        <h1 className="sm:max-w-[16ch] text-[1.625rem] font-extrabold leading-tight sm:text-4xl lg:text-5xl">Plan trips. Keep memories. Help fellow travellers.</h1>
        <p className="mt-3 max-w-md text-sm leading-relaxed text-white/90 sm:text-base">Your travel planner and private diary, plus community advice for easier, more responsible journeys.</p>
        <p className="mt-3 flex items-start gap-2 text-sm text-primary-fixed"><Shield size={18} className="shrink-0" aria-hidden="true"/> You choose what to share and when GPS tracking starts.</p>
      </section>
      <section aria-labelledby="get-started" className="space-y-2">
        <h2 id="get-started" className="text-xl sm:text-2xl font-extrabold">What would you like to do?</h2>
        <ol className="divide-y divide-outline-variant/50 border-y border-outline-variant/50">
          {steps.map(({Icon: StepIcon,title,text,to,action})=><li key={to} className="py-3 sm:py-5 flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">{createElement(StepIcon,{size:21,"aria-hidden":true})}</span>
            <div className="min-w-0"><h3 className="font-bold">{title}</h3><p className="mt-1 text-sm leading-relaxed text-on-surface-variant">{text}</p><Link to={to} onClick={complete} className="mt-2 inline-flex items-center gap-1.5 py-2 text-sm font-semibold text-primary underline-offset-4 hover:underline">{action}<ArrowRight size={16} aria-hidden="true"/></Link></div>
          </li>)}
        </ol>
        <WelcomeInterests/>
      </section>
    </div>
  </main>
}
