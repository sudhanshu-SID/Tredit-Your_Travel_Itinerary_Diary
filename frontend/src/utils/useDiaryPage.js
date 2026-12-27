import { useEffect, useState } from 'react'
import { useStore } from '../store/useStore'

// A query page is local to its view, so search results never accumulate in global state.
export function useDiaryPage(filters, enabled=true) {
  const {paging,accountVerified,loadDiaryPage,diaryDataVersion}=useStore()
  const online=Boolean(enabled&&paging&&accountVerified&&navigator.onLine)
  const key=new URLSearchParams(filters).toString()
  const [pagination,setPagination]=useState({key:'',offset:0})
  const [result,setResult]=useState(null)
  const offset=pagination.key===key?pagination.offset:0
  const requestKey=key+'&offset='+offset
  useEffect(()=>{
    if(!online)return
    const controller=new AbortController()
    const timer=setTimeout(()=>{
      loadDiaryPage(Object.fromEntries(new URLSearchParams(requestKey)),controller.signal).then(data=>{
        if(!controller.signal.aborted&&data)setResult({...data,key:requestKey,version:diaryDataVersion})
      }).catch(error=>{
        if(!controller.signal.aborted)setResult({key:requestKey,version:diaryDataVersion,error:error.message,trips:[]})
      })
    },150)
    return ()=>{clearTimeout(timer);controller.abort()}
  },[online,requestKey,loadDiaryPage,diaryDataVersion])
  const current=result?.key===requestKey&&result.version===diaryDataVersion?result:null
  return {
    online, loading:online&&!current, error:current?.error,
    trips:current?.trips||[], more:current?.more, offset,
    next:()=>setPagination({key,offset:current?.nextOffset??offset+24}),
    previous:()=>setPagination({key,offset:Math.max(0,offset-24)}),
  }
}
