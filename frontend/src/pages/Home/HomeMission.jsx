import { ArrowRight, CalendarDays, Camera, HandHeart, Droplets, Bus, Leaf } from 'lucide-react'
import { Link } from 'react-router-dom'

const examples = [
  { Icon: Droplets, text: 'A place to refill drinking water' },
  { Icon: Bus, text: 'A public bus route or a locally run stay' },
  { Icon: Leaf, text: 'Local customs and ways to respect nature' },
]

export default function HomeMission({ activeTrip }) {
  const steps = [
    {
      Icon: CalendarDays,
      title: 'Before you travel',
      description: 'Choose your dates and plan places day by day. Discover shared diaries or adapt an itinerary with credit to its original traveller.',
      action: 'Plan a trip',
      to: '/plan/new',
    },
    {
      Icon: Camera,
      title: 'While you travel',
      description: 'Save notes, photos, places and routes in your own travel diary. Keep recording even when your internet connection drops.',
      action: activeTrip ? 'Continue your diary' : 'Start a travel diary',
      to: '/trip',
    },
    {
      Icon: HandHeart,
      title: 'After your trip',
      description: 'Relive your memories and share practical tips when you choose. Your diary starts private, and you decide who gets to see it.',
      action: 'Open your trip history',
      to: '/ledger',
    },
  ]

  return (
    <section id="how-tredit-works" aria-labelledby="mission-heading" className="mx-auto max-w-6xl scroll-mt-24 px-6 py-14 sm:py-20">
      <div className="grid items-end gap-4 pb-8 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] md:gap-12" data-home-reveal>
        <h2 id="mission-heading" className="max-w-[17ch] font-display text-3xl font-extrabold leading-tight tracking-[-0.03em] text-on-surface sm:text-4xl lg:text-5xl">
          Every journey can help the next.
        </h2>
        <p className="max-w-xl text-base leading-relaxed text-on-surface-variant">
          Tredit connects the joy of travelling with the knowledge we gain along the way.
          Our aim is to make trips easier to plan, memories easier to keep and responsible
          travel easier for everyone.
        </p>
      </div>

      <ol aria-label="How Tredit works" className="grid divide-y divide-outline-variant/40 border-y border-outline-variant/40 md:grid-cols-3 md:divide-x md:divide-y-0" data-home-steps>
        {steps.map((step, index) => (
          <li key={step.title} className={`flex flex-col gap-3 py-6 ${index > 0 ? 'md:pl-6' : ''} ${index < steps.length - 1 ? 'md:pr-6' : ''}`}>
            <div className="flex items-center gap-3">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                <step.Icon size={23} strokeWidth={1.8} aria-hidden="true" />
              </span>
              <h3 className="font-display text-lg font-bold text-on-surface">{step.title}</h3>
            </div>
            <p className="flex-1 text-sm leading-relaxed text-on-surface-variant sm:text-base">{step.description}</p>
            <Link to={step.to} className="group inline-flex w-fit items-center gap-2 rounded-sm py-1 text-sm font-semibold text-primary underline-offset-4 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary">
              {step.action}
              <ArrowRight size={15} className="transition-transform duration-200 group-hover:translate-x-1 motion-reduce:transform-none" aria-hidden="true" />
            </Link>
          </li>
        ))}
      </ol>

      <div className="mt-8 grid gap-7 mission-tips bg-primary px-6 py-7 text-[#203d30] sm:p-9 md:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] md:items-center md:gap-12" data-home-reveal>
        <div>
          <h3 className="font-display text-2xl font-bold leading-tight tracking-[-0.025em] sm:text-3xl">
            Small tips make a difference.
          </h3>
          <p className="mt-3 max-w-lg text-sm leading-relaxed text-[#315746] sm:text-base">
            A useful observation from your trip can help someone else make a better choice.
            Helpful votes on your original published tips earn Tredit Score points, so you can see
            which advice other travellers find valuable.
          </p>
          <div className="mt-5 flex flex-wrap items-center gap-3">
            <Link to="/explore?view=tips" className="inline-flex items-center gap-2 rounded-full bg-[#ffffff] px-4 py-3 text-sm font-bold text-[#163e30] transition-colors hover:bg-primary-fixed focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#315746]">
              Find travel tips <ArrowRight size={16} aria-hidden="true" />
            </Link>
            <Link to="/explore/map" className="inline-flex rounded-sm px-2 py-3 text-sm font-semibold text-[#203d30] underline underline-offset-4">Find spots on the map</Link>
            <Link to="/explore" className="inline-flex rounded-sm px-2 py-3 text-sm font-semibold text-[#203d30] underline-offset-4 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#315746]">Explore community diaries</Link>
          </div>
        </div>
        <ul aria-label="Examples of responsible travel tips" className="space-y-4 border-t border-[#315746]/25 pt-6 md:border-l md:border-t-0 md:pl-8 md:pt-0">
          {examples.map(example => (
            <li key={example.text} className="flex items-center gap-3 text-sm font-medium leading-snug text-[#203d30] sm:text-base">
              <example.Icon size={22} strokeWidth={1.8} className="shrink-0 text-[#315746]" aria-hidden="true" />
              <span>{example.text}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}
