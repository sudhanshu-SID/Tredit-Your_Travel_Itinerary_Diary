import { useEffect } from 'react'
import { useMap } from 'react-leaflet'

export default function MapSize() {
  const map=useMap()
  useEffect(()=>{
    let frame
    const update=()=>{
      cancelAnimationFrame(frame)
      frame=requestAnimationFrame(()=>map.invalidateSize({pan:false,debounceMoveend:true}))
    }
    const observer=typeof ResizeObserver==='undefined'?null:new ResizeObserver(update)
    observer?.observe(map.getContainer())
    if(!observer)window.addEventListener('resize',update)
    return ()=>{observer?.disconnect();window.removeEventListener('resize',update);cancelAnimationFrame(frame)}
  },[map])
  return null
}
