import { useEffect, useRef, useId } from 'react'

export default function ModalDialog({ title, label, description, children, onClose, busy=false, sheet=false, initialFocusRef }) {
  const dialogRef=useRef(null)
  const backdropPress=useRef(false)
  const titleId=useId()
  const descriptionId=useId()
  useEffect(()=>{
    const dialog=dialogRef.current
    const viewport=window.visualViewport
    if(!sheet||!viewport||!dialog)return
    function fit(){
      dialog.style.setProperty('--sheet-height',viewport.height+'px')
      dialog.style.setProperty('--sheet-top',viewport.offsetTop+'px')
      const input=document.activeElement
      if(!dialog.contains(input)||!input.matches('input,textarea,select'))return
      const bounds=input.getBoundingClientRect()
      if(bounds.top<viewport.offsetTop||bounds.bottom>viewport.offsetTop+viewport.height)
        input.scrollIntoView({block:'center',behavior:'instant'})
    }
    fit()
    viewport.addEventListener('resize',fit)
    viewport.addEventListener('scroll',fit)
    return ()=>{
      viewport.removeEventListener('resize',fit)
      viewport.removeEventListener('scroll',fit)
    }
  },[sheet])
  useEffect(()=>{
    const dialog=dialogRef.current
    const previous=document.activeElement
    if(!dialog || !dialog.isConnected)return
    dialog.showModal()
    const frame=requestAnimationFrame(()=>initialFocusRef?.current?.focus({preventScroll:true}))
    return ()=>{
      cancelAnimationFrame(frame)
      if(dialog.open)dialog.close()
      requestAnimationFrame(()=>{if(!dialog.open&&previous instanceof HTMLElement&&previous.isConnected)previous.focus({preventScroll:true})})
    }
  },[initialFocusRef])
  return <dialog ref={dialogRef} className={`app-modal ${sheet?'app-modal-sheet':''}`} aria-label={label} aria-labelledby={label?undefined:titleId} aria-describedby={description?descriptionId:undefined}
    onCancel={event=>{event.preventDefault();if(!busy)onClose()}}
    onPointerDown={event=>{backdropPress.current=event.target===event.currentTarget}}
    onClick={event=>{
      const dismiss=backdropPress.current && event.target===event.currentTarget
      backdropPress.current=false
      if(dismiss&&!busy)onClose()
    }}>
    <div className="app-modal-content">
      {title&&<h2 id={titleId} className="text-xl font-extrabold">{title}</h2>}
      {description&&<p id={descriptionId} className="mt-2 text-sm text-on-surface-variant leading-relaxed">{description}</p>}
      {children}
    </div>
  </dialog>
}
