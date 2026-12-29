import { useState, useEffect } from 'react'

export default function UpdateNotice() {
  const [ready, setReady] = useState(false)
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return
    let controlled = Boolean(navigator.serviceWorker.controller)
    const changed = () => {
      if (controlled) setReady(true)
      controlled = true
    }
    navigator.serviceWorker.addEventListener('controllerchange', changed)
    return () => navigator.serviceWorker.removeEventListener('controllerchange', changed)
  }, [])
  if (!ready) return null
  return <aside role="status" className="fixed inset-x-4 bottom-24 z-[1300] mx-auto flex max-w-md items-center gap-3 rounded-2xl bg-[#103b30] p-4 text-sm text-white shadow-lg">
    <span>Tredit update ready. Finish editing and pause GPS before reloading.</span>
    <button className="min-h-11 font-bold underline" onClick={()=>window.location.reload()}>Reload</button>
    <button className="min-h-11" onClick={()=>setReady(false)}>Later</button>
  </aside>
}
