import { useState } from 'react'
import { ImageOff } from 'lucide-react'

function sourceSet(src) {
  if(typeof src!=='string'||!src.startsWith('https://images.unsplash.com/'))return undefined
  try {
    const url=new URL(src)
    return [320,640,960,1440,1920].map(width=>{
      url.searchParams.set('w',String(width))
      url.searchParams.set('auto','format')
      url.searchParams.set('fit','crop')
      return url.toString()+' '+width+'w'
    }).join(', ')
  }catch{return undefined}
}

export default function MediaImage({src,alt='',className='',sizes='(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw',loading='lazy',fetchPriority,fallbackClassName='',photo=false,onError}) {
  const [failed,setFailed]=useState(null)
  if (!src||failed===src) return <span role={alt?'img':undefined} aria-label={alt?'Image unavailable: '+alt:undefined} className={`${className} ${fallbackClassName||'bg-surface-container-low'} flex items-center justify-center overflow-hidden text-on-surface-variant`}>
    {photo&&<span className="flex flex-wrap items-center justify-center gap-1 px-3 py-2 text-xs font-medium"><ImageOff size={16} aria-hidden="true"/>Photo unavailable</span>}
  </span>
  const srcSet=sourceSet(src)
  return <img src={src} alt={alt} className={className} loading={loading} decoding="async" fetchPriority={fetchPriority} srcSet={srcSet} sizes={srcSet?sizes:undefined} onError={event=>{setFailed(src);onError?.(event)}}/>
}
