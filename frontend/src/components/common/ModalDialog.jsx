import { useEffect, useRef, useId } from 'react'

export default function ModalDialog({ title, label, description, children, onClose, busy=false, sheet=false, initialFocusRef }) {
  const dialogRef=useRef(null)
  const titleId=useId()
  const descriptionId=useId()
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
    onCancel={event=>{event.preventDefault();if(!busy)onClose()}} onClick={event=>{if(event.target===event.currentTarget&&!busy)onClose()}}>
    <div className="app-modal-content">
      {title&&<h2 id={titleId} className="text-xl font-extrabold">{title}</h2>}
      {description&&<p id={descriptionId} className="mt-2 text-sm text-on-surface-variant leading-relaxed">{description}</p>}
      {children}
    </div>
  </dialog>
}
