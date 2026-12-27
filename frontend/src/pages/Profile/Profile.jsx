import ProfileHeader from './ProfileHeader'
import { useState, useEffect, lazy, Suspense } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useAuthActions } from '../../components/layout/authActions'
import { useStore } from '../../store/useStore'
import DiaryCollection from '../../components/common/DiaryCollection'
import ContributionHistory from './ContributionHistory'
import TrustPanel from './TrustPanel'
import ModerationPanel from './ModerationPanel'
import SavedPlaces from './SavedPlaces'
import AboutProfile from './AboutProfile'
const PersonalTravelMap = lazy(() => import('./PersonalTravelMap'))
import PrivacyAndData from './PrivacyAndData'

export default function Profile() {
  const { user, trips, unreadHelpful, isModerator, loadDiscoveryData, accountVerified } = useStore()
  const { signOut, manage } = useAuthActions()
  const [person,setPerson]=useState(null)
  useEffect(()=>{
    if (!accountVerified) return
    const controller=new AbortController()
    loadDiscoveryData('/me/profile',controller.signal).then(data=>{
      if(data&&!controller.signal.aborted)setPerson({...data,id:user.id})
    }).catch(()=>{})
    return ()=>controller.abort()
  },[accountVerified,user.id,loadDiscoveryData])
  const [params, setParams] = useSearchParams()
  const groups = {
    Published: trips.filter((t) => t.createdByUserId === user.id && t.visibility === 'published'),
    Saved: trips.filter((t) => t.saved),
    Following: trips.filter((t) => t.following && t.visibility === 'published'),
    'Shared with me': trips.filter(
      (t) => t.createdByUserId !== user.id && t.visibility === 'private',
    ),
  }
  const personalTabs=['About','Travel map','Privacy & data']
  const tabs = ['Contributions', 'Saved places', ...Object.keys(groups), 'Trust', ...(isModerator ? ['Moderation'] : [])]
  const tab = [...personalTabs,...tabs].find(label => label.toLowerCase().replaceAll(' ', '-') === params.get('tab')) || 'Published'
  const setTab = label => setParams({ tab: label.toLowerCase().replaceAll(' ', '-') })
  return (
    <main className="page-shell">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1>Your profile</h1>
        <div className="flex flex-wrap gap-2">
          {manage && <button className="action" onClick={manage}>Manage account</button>}
          <button className="action" onClick={signOut}>Sign out</button>
        </div>
      </div>
      <section className="my-6 rounded-md bg-surface-container-low p-5">
        <ProfileHeader person={person?.id===user.id?{...user,...person}:user} avatar={user.avatarUrl}/>
        {tab !== 'Contributions' && <button type="button" className="mt-2 text-sm font-semibold text-primary underline underline-offset-4" onClick={() => setTab('Contributions')}>{user.treditScore} Tredit Score · View contributions{unreadHelpful > 0 && ` (${unreadHelpful} new)`}</button>}

        <div role="group" aria-label="Personal profile tools" className="mt-4 flex flex-wrap gap-2">
          {personalTabs.map(label=><button key={label} className={`action ${tab===label?'bg-primary text-white':''}`} aria-pressed={tab===label} onClick={()=>setTab(label)}>{label}</button>)}
        </div>
      </section>

      <div role="group" aria-label="Profile sections" className="flex gap-2 mb-6 border-b border-outline-variant/40 pb-4 overflow-x-auto sm:flex-wrap">
        {tabs.map((label) => (
          <button
            key={label}
            className={`shrink-0 whitespace-nowrap rounded-md px-4 py-3 text-sm font-semibold transition-colors ${tab === label ? 'bg-primary text-white' : 'bg-surface-container-low text-on-surface-variant hover:bg-surface-container-high'}`}
            aria-pressed={label === tab}
            onClick={() => setTab(label)}
          >
            {label === 'Saved' ? 'Saved diaries & copies' : label === 'Trust' ? 'Reports & appeals' : label}{label === 'Contributions' && unreadHelpful > 0 && <span className="ml-2 rounded-full bg-secondary px-2 py-0.5 text-xs text-white" aria-label={`${unreadHelpful} unread helpful votes`}>{unreadHelpful > 99 ? '99+' : unreadHelpful}</span>}
          </button>
        ))}
      </div>
      {tab === 'About' ? <AboutProfile key={user.id} onSaved={setPerson} /> : tab === 'Travel map' ? <Suspense fallback={<p role="status">Opening private map...</p>}><PersonalTravelMap key={user.id} /></Suspense> : tab === 'Privacy & data' ? <PrivacyAndData key={user.id} /> : tab === 'Saved places' ? <SavedPlaces key={user.id} /> : tab === 'Contributions' ? <ContributionHistory key={user.id} /> : tab === 'Saved' ? (
        <section className="space-y-4">
          <h2>Saved diaries</h2>
          <p className="text-sm text-on-surface-variant">Bookmarks open the traveller?s original diary. Find individual stops and tips in <button className="font-semibold text-primary underline" onClick={()=>setTab('Saved places')}>Saved places</button>.</p>
          <DiaryCollection filters={{scope:'saved'}} trips={groups.Saved} empty="Bookmark a public diary to keep it here."/>
          <h2 className="pt-4">Copied itineraries</h2>
          <p className="text-sm text-on-surface-variant">Your own versions of other travellers? trips. Open a copy to see your changes.</p>
          <DiaryCollection filters={{scope:'copies'}} trips={trips.filter(t=>t.createdByUserId===user.id && t.source)} empty="No copied itineraries yet."/>
        </section>
      ) : tab === 'Trust' ? <TrustPanel key={user.id} /> : tab === 'Moderation' ? <ModerationPanel key={user.id} /> : (
        <DiaryCollection key={tab} filters={{scope:({Published:"my-published",Following:"following","Shared with me":"shared"})[tab]}} trips={groups[tab]} empty="No diaries here yet."/>
      )}
    </main>
  )
}
