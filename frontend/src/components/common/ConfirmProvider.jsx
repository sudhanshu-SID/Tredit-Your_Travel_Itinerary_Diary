import { useEffect,useRef,useState,useCallback } from 'react'
import ModalDialog from './ModalDialog'
import { ConfirmContext } from './confirmContext'

export default function ConfirmProvider({children}){
  const [question,setQuestion]=useState(null)
  const pending=useRef(null)
  const cancelRef=useRef(null)
  const answer=useCallback(value=>{
    const resolve=pending.current
    pending.current=null
    setQuestion(null)
    resolve?.(value)
  },[])
  const confirm=useCallback(options=>new Promise(resolve=>{
    pending.current?.(false)
    pending.current=resolve
    setQuestion(options)
  }),[])
  useEffect(()=>{
    const cancel=()=>{if(pending.current)answer(false)}
    window.addEventListener('popstate',cancel)
    return ()=>{window.removeEventListener('popstate',cancel);pending.current?.(false);pending.current=null}
  },[answer])
  return <ConfirmContext.Provider value={confirm}>
    {children}
    {question&&<ModalDialog title={question.title} description={question.description} onClose={()=>answer(false)} initialFocusRef={cancelRef}>
      <div className="mt-6 flex flex-wrap justify-end gap-2">
        <button ref={cancelRef} type="button" className="action" onClick={()=>answer(false)}>{question.cancelLabel||'Cancel'}</button>
        <button type="button" className={question.danger?'action action-danger':'action action-primary'} onClick={()=>answer(true)}>{question.confirmLabel||'Continue'}</button>
      </div>
    </ModalDialog>}
  </ConfirmContext.Provider>
}
