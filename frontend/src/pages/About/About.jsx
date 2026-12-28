import { useEffect, useRef, useState } from 'react'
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

export default function About() {
  const [current, setCurrent] = useState(0)
  const story = useRef(null)
  const last = current === chapters.length - 1

  useEffect(() => {
    document.title = 'About us | Tredit'
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (entry.isIntersecting) setCurrent(Number(entry.target.dataset.chapter))
      }
    }, { root: story.current, rootMargin: '0px', threshold: 0.5 })
    for (const section of story.current.children) observer.observe(section)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    // A short mouse-wheel notch can otherwise snap straight back to the same screen.
    const viewport = story.current
    let lastMove = 0
    function onWheel(event) {
      if (event.ctrlKey || !event.deltaY || Math.abs(event.deltaX) > Math.abs(event.deltaY)) return
      const page = Array.from(viewport.children).findIndex(section =>
        section.offsetTop + section.offsetHeight / 2 >= viewport.scrollTop)
      const section = viewport.children[page]
      if (!section || section.offsetHeight > viewport.clientHeight + 1) return
      event.preventDefault()
      const now = performance.now()
      if (now - lastMove < 650 && lastMove) return
      const next = viewport.children[page + Math.sign(event.deltaY)]
      if (!next) return
      lastMove = now
      next.scrollIntoView({ block: 'start' })
    }
    viewport.addEventListener('wheel', onWheel, { passive: false })
    return () => viewport.removeEventListener('wheel', onWheel)
  }, [])

  function moveTo(index) {
    story.current.children[index].scrollIntoView({ block: 'start' })
  }

  return (
    <div className="about">
      <header>
        <a className="about-brand" href="/" aria-label="Tredit home"><Compass size={25}/>Tredit.</a>
        <a href="/">Open Tredit <ArrowUpRight size={18}/></a>
      </header>
      <main ref={story} className="about-story" tabIndex={0} aria-label="Our story">
        {chapters.map(({ label, title, text }, index) => (
          <section key={label} data-chapter={index}>
            <div className="about-copy">
              {index === 0 ? (
                <h1 aria-label="Meet Tredit">Meet <button onClick={() => moveTo(1)}>About us</button> <em>Tredit.</em></h1>
              ) : (
                <>
                  <span>{label}</span>
                  <h2>{title}</h2>
                  <p>{text}</p>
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
