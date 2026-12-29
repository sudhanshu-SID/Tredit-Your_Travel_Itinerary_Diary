import { createRoot } from 'react-dom/client'
import { useEffect } from 'react'
import Guest from '../src/Guest.jsx'
import App from '../src/App.jsx'
import { useStore } from '../src/store/useStore.js'
import '../src/index.css'
import { AuthActions } from '../src/components/layout/authActions'
import { AccountOpening, AccountOpeningError } from '../src/components/layout/AccountOpening'
import SyncStatus from '../src/components/layout/SyncStatus'
import ConfirmProvider from '../src/components/common/ConfirmProvider'

const params=new URLSearchParams(location.search)
const view=params.get('view')
const root=createRoot(document.getElementById('root'))

// This development-only entry point never participates in the production build.
if(view==='visitor'){
  history.replaceState(null,'','/')
  root.render(<Guest login={<h1>Sign in required</h1>}/>)
}else if(view==='journey'){
  const id=params.get('account')
  if(!id||!/^journey-[a-z0-9-]+$/.test(id))throw new Error('Missing synthetic journey account.')
  const owner={id,name:params.get('name')||'Journey traveller'}
  const path=params.get('path')||'/'
  if(!path.startsWith('/')||path.startsWith('//'))throw new Error('Invalid fixture path.')
  history.replaceState(null,'',path)
  function JourneyShell(){
    const {ready,error,open}=useStore()
    useEffect(()=>{
      const stop=useStore.getState().watchConnection()
      void open(owner)
      return ()=>{stop();useStore.getState().reset()}
    },[open])
    if(error)return <AccountOpeningError error={error} onRetry={()=>open(owner)}/>
    if(!ready)return <AccountOpening/>
    return <><App/><SyncStatus/></>
  }
  root.render(<ConfirmProvider><JourneyShell/></ConfirmProvider>)
}else{
  history.replaceState(null, '', view === 'map' ? '/explore/map' : view === 'discovery' ? '/explore?view=destinations' : view === 'profile-phase3' ? '/profile?tab=about' : view === 'ux' ? '/onboarding' : '/profile?tab=moderation')
  await useStore.getState().open({ id: 'moderator-fixture', name: 'Demo reviewer' })
  root.render(<ConfirmProvider>{view === 'profile-phase3'
    ? <AuthActions.Provider value={{deleteAccount:async confirmation=>{document.documentElement.dataset.testDeletion=confirmation;return true}}}><App /></AuthActions.Provider>
    : <App />}</ConfirmProvider>)
}
