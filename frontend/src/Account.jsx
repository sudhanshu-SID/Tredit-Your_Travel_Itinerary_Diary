import { useConfirm } from './components/common/confirmContext'
import { ClerkProvider, SignIn, useAuth, useClerk, useUser, useReverification } from '@clerk/react'
import Guest from './Guest'
import PolicyLinks from './components/common/PolicyLinks'
import { useEffect, useState } from 'react'
import { Compass, CalendarDays, Camera, HandHeart } from 'lucide-react'
import { useStore } from './store/useStore'
import { forgetAccount, rememberedAccount, signOutMarker, eraseLocalAccount, deleteAccountMarker } from './store/offlineStorage'
import { AuthActions } from './components/layout/authActions'
import SyncStatus from './components/layout/SyncStatus'
import { AccountOpening, AccountOpeningError } from './components/layout/AccountOpening'

function confirmSignOut(confirm) {
  const count = useStore.getState().pendingCount + useStore.getState().spotQueue.length
  return confirm({title:'Sign out of Tredit?',description:count ? `You have ${count} unsynced changes. These stay on this device and sync when you sign in again.` : 'Local drafts stay on this device for your next sign-in.',confirmLabel:'Sign out'})
}

function DiaryShell({ children, actions }) {
  const notice = useStore(s => s.notice)
  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => useStore.setState({ notice: '' }), 5500)
    return () => clearTimeout(timer)
  }, [notice])
  return (
    <AuthActions.Provider value={actions}>
      {children}
      <SyncStatus />
      {notice && (
        <div role="status" className="fixed bottom-28 left-1/2 z-[1200] w-max max-w-[90vw] -translate-x-1/2 rounded-md bg-[#102b40] px-5 py-3 text-white shadow-lg">
          {notice}<button type="button" className="ml-3 inline-flex min-h-9 min-w-9 items-center justify-center rounded-md" aria-label="Dismiss message" onClick={()=>useStore.setState({notice:""})}>Close</button>
        </div>
      )}
    </AuthActions.Provider>
  )
}

function Session({ children, onUseOffline }) {
  const confirm = useConfirm()
  const { isLoaded, isSignedIn, userId } = useAuth()
  const { user } = useUser()
  const clerk = useClerk()
  const deleteIdentity = useReverification(async (id,confirmation) => fetch('/api/me/account',{
    method:'DELETE',credentials:'same-origin',headers:{'Content-Type':'application/json','X-Tredit-Account':id},body:JSON.stringify({confirmation})
  }))
  const open = useStore(s => s.open)
  const reset = useStore(s => s.reset)
  const ready = useStore(s => s.ready && s.user?.id === userId)
  const error = useStore(s => s.error)
  const [locked, setLocked] = useState(() => localStorage.getItem(signOutMarker) === '1')
  const name = user?.fullName || user?.username || 'Traveller'
  const avatarUrl = user?.imageUrl

  useEffect(() => {
    if (!isLoaded || locked) return reset
    if (isSignedIn && userId) {
      if (rememberedAccount() !== userId) forgetAccount()
      void open({ id: userId, name, avatarUrl })
    }
    else forgetAccount()
    return reset
  }, [isLoaded, isSignedIn, userId, name, avatarUrl, locked, open, reset])

  useEffect(() => {
    const onSignOut = event => {
      if (event.key===deleteAccountMarker && event.newValue) {
        reset()
        void eraseLocalAccount(event.newValue).catch(()=>{})
        setLocked(true)
      }
      if (event.key === signOutMarker && event.newValue === '1') {
        reset()
        setLocked(true)
      }
    }
    window.addEventListener('storage', onSignOut)
    return () => window.removeEventListener('storage', onSignOut)
  }, [reset])

  useEffect(() => {
    if (!isLoaded || !locked) return
    let active = true
    async function completeSignOut() {
      try {
        if (isSignedIn) await clerk.signOut()
        const deleted=localStorage.getItem(deleteAccountMarker)
        if(deleted){await eraseLocalAccount(deleted);localStorage.removeItem(deleteAccountMarker)}
        localStorage.removeItem(signOutMarker)
        if (active) setLocked(false)
      } catch {
        // The local account stays locked until Clerk is reachable.
      }
    }
    void completeSignOut()
    window.addEventListener('online', completeSignOut)
    return () => {
      active = false
      window.removeEventListener('online', completeSignOut)
    }
  }, [isLoaded, locked, clerk, isSignedIn])

  async function signOut() {
    if (!await confirmSignOut(confirm)) return
    forgetAccount()
    localStorage.setItem(signOutMarker, '1')
    reset()
    setLocked(true)
  }

  async function deleteAccount(confirmation) {
    const response=await deleteIdentity(userId,confirmation)
    if(!response)return false
    if(!response.ok && response.status!==410)throw new Error((await response.json().catch(()=>({}))).error || 'Account deletion could not be requested.')
    localStorage.setItem(deleteAccountMarker,userId)
    localStorage.setItem(signOutMarker,'1')
    forgetAccount()
    reset()
    setLocked(true)
    await eraseLocalAccount(userId)
    return true
  }

  if (locked) return <main className="p-10"><p role="status">Your local diary is locked. Connect to complete sign-out.</p><button className="action mt-3" onClick={() => window.location.reload()}>Retry</button></main>
  if (!isLoaded && !rememberedAccount())
    return <Guest login={<AccountOpening message="Connecting to sign in…"/>}/>
  if (isLoaded && !isSignedIn)
    return <Guest login={(
      <main className="mx-auto grid pb-32 min-h-[100dvh] w-full max-w-5xl items-center gap-8 px-5 py-8 sm:px-8 md:grid-cols-[minmax(0,1fr)_minmax(0,auto)] md:gap-12 md:py-16">
        <section aria-labelledby="welcome-heading" className="mx-auto w-full max-w-lg space-y-5">
          <div className="flex items-center gap-3">
            <div className="rounded-xl bg-primary p-2 text-white"><Compass size={24} aria-hidden="true" /></div>
            <span className="font-display text-2xl font-bold tracking-tight">Tredit.</span>
          </div>
          <h1 id="welcome-heading" className="font-display text-3xl font-extrabold leading-tight tracking-[-0.025em] sm:text-4xl lg:text-5xl">
            Plan trips. Keep memories. Help fellow travellers.
          </h1>
          <p className="text-base leading-relaxed text-on-surface-variant">
            Your private travel planner and diary, with a community that shares practical advice for more responsible journeys.
          </p>
          <ul className="space-y-3 text-sm font-medium text-on-surface">
            <li className="flex items-center gap-3"><CalendarDays size={19} className="shrink-0 text-primary" aria-hidden="true" /> Plan your trip day by day before departure.</li>
            <li className="flex items-center gap-3"><Camera size={19} className="shrink-0 text-primary" aria-hidden="true" /> Save places, photos and notes as you travel.</li>
            <li className="flex items-center gap-3"><HandHeart size={19} className="shrink-0 text-primary" aria-hidden="true" /> Share useful tips when you are ready.</li>
          </ul>
          <a href="/about" className="inline-flex min-h-11 items-center text-primary font-semibold underline underline-offset-4">About us</a>
          <p className="text-sm">Tredit’s pilot is for adults aged 18 and over. Review the terms and privacy policy before signing up.</p>
          <PolicyLinks/>
        </section>
        <div className="mx-auto flex w-full min-w-0 justify-center overflow-x-auto">
          <SignIn routing="hash" oauthFlow="popup" withSignUp />
        </div>
      </main>
    )}/>
  if (error) return <AccountOpeningError error={error} onRetry={()=>open({id:userId,name,avatarUrl})} onSignOut={signOut}/>
  if (!ready) return <AccountOpening onUseOffline={!isLoaded&&rememberedAccount()?onUseOffline:undefined}/>
  return <DiaryShell actions={{ signOut, deleteAccount, manage: () => clerk.openUserProfile() }}>{children}</DiaryShell>
}

function OfflineSession({ children, onReconnect }) {
  const confirm = useConfirm()
  const [account, setAccount] = useState(rememberedAccount)
  const ready = useStore(s => s.ready && s.user?.id === account)
  const error = useStore(s => s.error)
  useEffect(() => {
    if (account) void useStore.getState().openOffline(account)
    return () => useStore.getState().reset()
  }, [account])
  useEffect(() => {
    const changed = event => {
      if(event.key===deleteAccountMarker && event.newValue)void eraseLocalAccount(event.newValue).catch(()=>{})
      setAccount(current=>rememberedAccount()===current?current:null)
    }
    window.addEventListener('storage', changed)
    return () => window.removeEventListener('storage', changed)
  }, [])
  async function signOut() {
    if (!await confirmSignOut(confirm)) return
    forgetAccount()
    localStorage.setItem(signOutMarker, '1')
    useStore.getState().reset()
    setAccount(null)
  }
  if (!account || error) return <main className="p-10"><h1>Your diary is locked</h1><p>{error || 'Connect to sign in and open your diary.'}</p></main>
  if (!ready) return <AccountOpening message="Opening your saved diary…"/>
  return <DiaryShell actions={{ signOut, connect: onReconnect }}>{children}</DiaryShell>
}

export default function Account({ children }) {
  const key = import.meta.env.VITE_CLERK_PUBLISHABLE_KEY
  const [offlineBoot, setOfflineBoot] = useState(() => !navigator.onLine)
  useEffect(() => useStore.getState().watchConnection(), [])
  useEffect(() => {
    const connected = () => setOfflineBoot(false)
    window.addEventListener('online', connected)
    return () => window.removeEventListener('online', connected)
  }, [])
  if (offlineBoot) return <OfflineSession onReconnect={() => setOfflineBoot(false)}>{children}</OfflineSession>
  if (!key) return (
    <main className="mx-auto max-w-lg px-6 py-16">
      <h1 className="text-3xl font-bold">Connect Tredit to Clerk</h1>
      <p className="mt-4">Set VITE_CLERK_PUBLISHABLE_KEY in the frontend environment and restart the app to enable sign-in.</p>
    </main>
  )
  return <ClerkProvider publishableKey={key}><Session onUseOffline={() => setOfflineBoot(true)}>{children}</Session></ClerkProvider>
}
