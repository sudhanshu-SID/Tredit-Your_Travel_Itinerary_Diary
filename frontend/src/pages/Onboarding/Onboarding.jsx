import { Compass, ChevronsDown, Shield, Map, Share2, ArrowRight } from 'lucide-react'
import { useNavigate } from 'react-router-dom'

import { useStore } from '../../store/useStore'

export default function Onboarding() {
  const navigate = useNavigate()

  const userId = useStore((s) => s.user.id)
  const handleGetStarted = (path = '/') => {
    localStorage.setItem('tredit-welcome-' + userId, '1')
    navigate(path)
  }

  return (
    <div className="h-screen w-full overflow-y-auto scroll-snap-type-y snap-y snap-mandatory bg-background text-on-surface antialiased scroll-smooth">
      {/* FULL SCREEN IMMERSIVE (Snap Section 1) */}
      <section className="relative h-screen w-full flex flex-col justify-end p-8 overflow-hidden snap-start">
        <div className="absolute inset-0 z-0 bg-surface-container">
          <img
            alt="Modern traveler looking at a sunset"
            className="w-full h-full object-cover opacity-90 mix-blend-overlay"
            src="https://images.unsplash.com/photo-1522881451255-f59ad836fdfb?q=80&w=2000"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-black/10"></div>
        </div>

        <header className="absolute top-0 left-0 w-full p-6 flex justify-between items-center z-20">
          <div className="flex items-center gap-2">
            <div className="bg-primary p-1.5 rounded-lg text-white">
              <Compass size={24} strokeWidth={2.5} />
            </div>
            <h1 className="text-2xl font-extrabold tracking-tighter text-white">Tredit.</h1>
          </div>
          <button
            onClick={() => handleGetStarted()}
            className="text-white/80 hover:text-white font-medium text-sm transition-colors"
          >
            Skip
          </button>
        </header>

        <div className="relative z-10 space-y-6 mb-12">
          <h2 className="font-headline text-5xl md:text-6xl font-black text-white leading-tight drop-shadow-md">
            Your world,
            <br />
            archived.
          </h2>
          <p className="text-white/90 text-lg md:text-xl font-medium max-w-sm drop-shadow-sm">
            Keep a private travel diary and share the tips that could help the next visitor.
          </p>
          <div className="flex justify-center pt-8">
            <ChevronsDown size={32} className="text-white/60" />
          </div>
        </div>
      </section>

      {/* BENTO VALUE PROPS (Snap Section 2) */}
      <section className="h-screen w-full bg-surface p-6 md:p-12 flex flex-col justify-center gap-6 snap-start">
        <div className="space-y-2 mb-2 max-w-lg mx-auto w-full text-center md:text-left">
          <span className="text-primary font-black text-xs uppercase tracking-[0.2em]">
            Why Tredit?
          </span>
          <h3 className="text-4xl font-headline font-black tracking-tight text-on-surface">
            Thoughtful Exploration.
          </h3>
        </div>
        <div className="grid grid-cols-2 md:grid-cols-3 gap-4 flex-grow max-h-[60vh] max-w-4xl mx-auto w-full">
          <div className="col-span-2 bg-gradient-primary rounded-[2rem] p-8 flex flex-col justify-between shadow-lg shadow-primary/20 text-white relative overflow-hidden group">
            <div className="absolute -right-10 -top-10 opacity-10 group-hover:scale-110 transition-transform duration-700">
              <Shield size={200} strokeWidth={1} />
            </div>
            <div className="bg-white/20 w-fit p-3 rounded-2xl backdrop-blur-sm mb-8 relative z-10">
              <Shield size={32} className="text-white" />
            </div>
            <div className="relative z-10">
              <h4 className="font-extrabold text-2xl mb-2">Zero Background Tracking</h4>
              <p className="text-sm text-white/80 font-medium max-w-xs">
                We only record when you tell us to. Your battery and privacy are yours.
              </p>
            </div>
          </div>
          <div className="bg-surface-container-low border border-outline-variant/10 rounded-[2rem] p-6 flex flex-col justify-between shadow-sm group hover:shadow-md transition-shadow">
            <div className="bg-secondary/10 w-fit p-3 rounded-2xl mb-4 group-hover:scale-110 transition-transform">
              <Map size={24} className="text-secondary" />
            </div>
            <p className="font-extrabold text-lg leading-tight text-on-surface">
              Beautifully Rendered Archives
            </p>
          </div>
          <div className="bg-surface-container-low border border-outline-variant/10 rounded-[2rem] p-6 flex flex-col justify-between shadow-sm md:col-span-1 col-span-2 group hover:shadow-md transition-shadow">
            <div className="bg-tertiary/10 w-fit p-3 rounded-2xl mb-4 group-hover:scale-110 transition-transform">
              <Share2 size={24} className="text-tertiary" />
            </div>
            <p className="font-extrabold text-lg leading-tight text-on-surface">
              Private Social Sharing
            </p>
          </div>
        </div>
        <div className="pt-4 flex justify-center pb-8">
          <div className="w-2 h-2 rounded-full bg-outline-variant/30 mx-1.5"></div>
          <div className="w-6 h-2 rounded-full bg-primary mx-1.5"></div>
          <div className="w-2 h-2 rounded-full bg-outline-variant/30 mx-1.5"></div>
        </div>
      </section>

      <section className="min-h-screen grid place-content-center gap-5 px-6 text-center snap-start">
        <h2 className="text-4xl">Start your travel diary</h2>
        <p>Collect your first pin on the road.</p>
        <button className="action" onClick={() => handleGetStarted('/trip')}>
          Start a trip <ArrowRight size={18} />
        </button>
      </section>
    </div>
  )
}
