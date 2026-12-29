import { createElement, useEffect, useRef, useState } from 'react'
import { Link,useLocation } from 'react-router-dom'
import { Compass, Menu, Moon, Bookmark, MapPinned, MapPin } from 'lucide-react'
import { useStore } from '../../store/useStore'

export default function SiteHeader({guest=false}){
  const user=useStore(state=>state.user)
  const {pathname,search}=useLocation()
  const [dark,setDark]=useState(()=>document.documentElement.classList.contains('dark'))
  const menu=useRef(null)
  useEffect(()=>{
    const el=menu.current
    el.open=false
    const outside=e=>{if(!el.contains(e.target))el.open=false}
    const escape=e=>{if(e.key==='Escape'&&el.open){el.open=false;el.querySelector('summary').focus()}}
    document.addEventListener('pointerdown',outside)
    document.addEventListener('keydown',escape)
    return ()=>{document.removeEventListener('pointerdown',outside);document.removeEventListener('keydown',escape)}
  },[pathname,search])
  function toggle(){
    document.documentElement.classList.toggle('dark',!dark)
    setDark(!dark)
    localStorage.setItem('tredit-theme',dark?'light':'dark')
  }
  return <header className="site-masthead relative z-[1001] border-b border-outline-variant/25 bg-surface">
    <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-3 px-5 sm:h-20 sm:px-8">
      <Link to="/" aria-label="Tredit home" className="flex items-center gap-2 font-display text-2xl font-extrabold tracking-tight">
        <Compass className="rotate-12 text-primary" size={31} strokeWidth={2.3}/>Tredit.
      </Link>
      <div className="flex items-center gap-3 sm:gap-5">
        <Link to="/profile?tab=saved" className="hidden items-center gap-2 text-sm font-semibold hover:underline sm:flex"><Bookmark size={17}/>Bookmarks</Link>
        <details ref={menu} className="relative">
          <summary aria-label="Menu" className="grid h-11 w-11 cursor-pointer list-none place-items-center rounded-full hover:bg-surface-container-low"><Menu size={23}/></summary>
          <div className="absolute -right-12 top-12 w-64 max-w-[90vw] max-h-[calc(100dvh-5rem)] overflow-y-auto space-y-1 text-on-surface rounded-2xl border border-outline-variant/40 bg-surface-container-lowest p-3 shadow-xl">
            {[[Bookmark,'Bookmarked diaries','/profile?tab=saved'],[MapPin,'Saved places','/profile?tab=saved-places'],[MapPinned,'Community map','/explore/map']].map(([Icon,label,to])=><Link key={to} to={to} onClick={()=>{menu.current.open=false}} className="flex items-center gap-3 rounded-lg p-3 text-sm font-semibold hover:bg-surface-container-low">{createElement(Icon,{size:17})}{label}</Link>)}
            <a className="block p-3 text-sm font-semibold hover:underline" href="/about">About us</a>
            <a className="block p-3 text-sm font-semibold hover:underline" href="/safety.html">Safety &amp; complaints</a>
            <a className="block p-3 text-sm font-semibold hover:underline" href="/photo-credits.html">Photo credits</a>
            <a className="block p-3 text-sm font-semibold hover:underline" href="/Tredit-preview.apk" download>Download Android APK</a>
            <button role="switch" aria-checked={dark} onClick={toggle} className="flex w-full items-center gap-3 border-t border-outline-variant/30 p-3 text-sm font-semibold"><Moon size={17}/>Dark appearance<span className={'ml-auto flex h-6 w-10 rounded-full p-1 '+(dark?'justify-end bg-primary':'bg-outline')}><span className="h-4 w-4 rounded-full bg-[#fff]"/></span></button>
          </div>
        </details>
        {guest?<Link className="rounded-full px-4 py-2.5 font-bold bg-primary text-white" to="/profile">Sign in</Link>:<Link aria-label="Open my profile" to="/profile" className="grid h-10 w-10 place-items-center overflow-hidden rounded-full bg-primary font-bold text-white ring-offset-2 hover:ring-2 hover:ring-primary">
          {user?.avatarUrl?<img className="h-full w-full object-cover" alt="" src={user.avatarUrl}/>:user?.name?.[0]?.toUpperCase()||'T'}
        </Link>}
      </div>
    </div>
  </header>
}
