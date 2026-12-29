import gsap from 'gsap'
import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowDown, ArrowUp, ArrowUpRight, Compass, MapPin } from 'lucide-react'
import './about.css'

const chapters = [
  { label: 'About us' },
  {
    label: 'Our beginning',
    title: <>Remember your first day <em>somewhere new?</em></>,
    text: 'A stranger points you to the right bus. A shopkeeper fills your water bottle. Sometimes a whole trip turns on a small kindness.',
  },
  {
    label: 'Your diary',
    title: <>Keep the little things <em>you might forget.</em></>,
    text: 'Write down the name of the boatman, the sound of the rain, the way back to the jetty. Your diary starts private and works offline.',
  },
  {
    label: 'Travel companions',
    title: <>Go your own way. <em>Find company along it.</em></>,
    text: 'Maybe you only want company for a sunrise walk. Choose a trip, meet travellers with overlapping plans and invite someone along. You decide who to chat with and when to part ways.',
  },
  {
    label: 'Our community',
    title: <>Pass a little of that <em>kindness on.</em></>,
    text: 'Share the ferry fare, a step-free route or a refill point. A detail from your diary could make someone’s first trip a little easier.',
  },
  {
    label: 'Responsible travel',
    title: <>The places we visit are <em>somebody’s home.</em></>,
    text: 'Choose a locally run stay. Ask before taking a portrait. Pack out what you bring in, and let fragile places stay off the map.',
  },
  {
    label: 'An invitation',
    title: <>What will you leave for <em>the next traveller?</em></>,
    text: 'Join the travellers building Tredit, one diary and one helpful tip at a time.',
  },
]

function visibleChapter(viewport) {
  const centre = viewport.scrollTop + viewport.clientHeight / 2
  return Array.from(viewport.children).findIndex(section =>
    section.offsetTop + section.offsetHeight > centre)
}

export default function About() {
  const [current, setCurrent] = useState(0)
  const story = useRef(null)
  const last = current === chapters.length - 1

  useEffect(() => {
    document.title = 'About us | Tredit'
    const viewport = story.current
    function trackChapter() {
      const page = visibleChapter(viewport)
      if (page >= 0) setCurrent(page)
    }
    trackChapter()
    viewport.addEventListener('scroll', trackChapter)
    window.addEventListener('resize', trackChapter)
    return () => {
      viewport.removeEventListener('scroll', trackChapter)
      window.removeEventListener('resize', trackChapter)
    }
  }, [])

  const motion = useRef(null)
  const moveTo = useCallback(index => {
    const viewport = story.current
    const target = viewport.children[index]
    if (!target || motion.current) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      target.scrollIntoView({ block: 'start', behavior: 'instant' })
      return
    }

    // Suspend snapping only during a timed step. Touch and keyboard remain native.
    viewport.style.scrollSnapType = 'none'
    const finish = () => {
      viewport.style.removeProperty('scroll-snap-type')
      motion.current = null
    }
    motion.current = gsap.to(viewport, {
      scrollTop: target.offsetTop,
      duration: 1.25,
      ease: 'power2.inOut',
      onComplete: finish,
      onInterrupt: finish,
    })
  }, [])

  useEffect(() => {
    const viewport = story.current
    let lastWheel = 0
    function onWheel(event) {
      if (event.ctrlKey || !event.deltaY || Math.abs(event.deltaX) > Math.abs(event.deltaY)) return
      const page = visibleChapter(viewport)
      const section = viewport.children[page]
      if (!section || section.offsetHeight > viewport.clientHeight + 1) return
      event.preventDefault()
      const now = performance.now()
      const momentum = lastWheel && now - lastWheel < 160
      lastWheel = now
      if (!momentum) moveTo(page + Math.sign(event.deltaY))
    }
    const interrupt = () => motion.current?.kill()
    viewport.addEventListener('wheel', onWheel, { passive: false })
    viewport.addEventListener('pointerdown', interrupt)
    viewport.addEventListener('keydown', interrupt)
    return () => {
      viewport.removeEventListener('wheel', onWheel)
      viewport.removeEventListener('pointerdown', interrupt)
      viewport.removeEventListener('keydown', interrupt)
      interrupt()
    }
  }, [moveTo])

  return (
    <div className="about">
      <header>
        <a className="about-brand" href="/" aria-label="Tredit home"><Compass size={25}/>Tredit.</a>
        <a href="/">Open Tredit <ArrowUpRight size={18}/></a>
      </header>
      <main ref={story} className="about-story" tabIndex={0} aria-label="Our story">
        {chapters.map(({ label, title, text }, index) => (
          <section key={label} data-chapter={index} data-current={index === current}>
            <div className="about-copy">
              {index === 0 ? (
                <h1 aria-label="Meet Tredit">Meet <button onClick={() => moveTo(1)}>About us</button> <em>Tredit.</em></h1>
              ) : (
                <>
                  <span>{label}</span>
                  <h2>{title}</h2>
                  <p>{text}</p>
                  {label === 'Travel companions' && <a className="about-join" href="/explore?view=companions">Find companions <ArrowUpRight size={18}/></a>}
                  {index === chapters.length - 1 && <a className="about-join" href="/trip">Start my diary <ArrowUpRight size={18}/></a>}
                </>
              )}
            </div>
          </section>
        ))}
      </main>
      <footer>
        <a href="/photo-credits.html#kerala" aria-label="Kerala backwaters photo credit"><MapPin size={15}/>Kerala<span>, India</span></a>
        <button onClick={() => moveTo(last ? 0 : current + 1)}>
          {last ? 'Back to top' : current ? 'Next' : 'Scroll'}
          {last ? <ArrowUp size={16}/> : <ArrowDown size={16}/>}
        </button>
        <div aria-label="Story progress">0{current + 1} <span>/ 0{chapters.length}</span></div>
      </footer>
    </div>
  )
}
