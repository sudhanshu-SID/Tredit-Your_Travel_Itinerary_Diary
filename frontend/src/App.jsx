import SiteHeader from './components/layout/SiteHeader'
import { BrowserRouter, Routes, Route, Navigate, useLocation, useNavigationType } from 'react-router-dom'
import BottomNav from './components/layout/BottomNav'
import { useStore } from './store/useStore'
import { rememberedWelcome } from './store/offlineStorage'
import HomePage from './pages/Home/HomePage'
import Onboarding from './pages/Onboarding/Onboarding'
import TripDetail from './pages/TripDetail/TripDetail'
import Ledger from './pages/Ledger/Ledger'
import { lazy, Suspense, useEffect, useRef } from 'react'
const ActiveTrip = lazy(() => import('./pages/Trip/Trip'))
const CommunityMap = lazy(() => import('./pages/CommunityMap/CommunityMap'))
import Explore from './pages/Explore/Explore'
import Destination from './pages/Destination/Destination'
const Profile = lazy(() => import('./pages/Profile/Profile'))
const PublicProfile = lazy(() => import('./pages/Profile/PublicProfile'))
const ShareLinkPage = lazy(() => import('./pages/ShareLinkPage'))
import PlanNew from './pages/PlanNew/PlanNew'

export default function App() {
  const userId = useStore((state) => state.user?.id)
  if (!userId) return <main role="status" className="p-8">Opening your diary...</main>
  return (
    <BrowserRouter>
      <RouteFocus />
      <Routes>
        <Route path="/explore/map" element={<WithNav><Suspense fallback={<p role="status" className="p-8">Opening community map...</p>}><CommunityMap /></Suspense></WithNav>} />
        <Route path="/traveller/:id" element={<WithNav><Suspense fallback={<p role="status" className="p-8">Opening profile...</p>}><PublicProfile /></Suspense></WithNav>} />
        <Route path="/share/:token" element={<WithNav><Suspense fallback={<p role="status" className="p-8">Opening shared diary...</p>}><ShareLinkPage /></Suspense></WithNav>} />
        <Route path="/onboarding" element={<Onboarding />} />
        <Route path="/" element={<HomeEntry userId={userId} />} />
        <Route
          path="/trip"
          element={
            <WithNav>
              <Suspense
                fallback={
                  <p role="status" className="p-8 animate-pulse">
                    Opening trip map...
                  </p>
                }
              >
                <ActiveTrip />
              </Suspense>
            </WithNav>
          }
        />
        <Route
          path="/trip/:id"
          element={
            <WithNav>
              <TripDetail />
            </WithNav>
          }
        />
        <Route
          path="/ledger"
          element={
            <WithNav>
              <Ledger />
            </WithNav>
          }
        />
        <Route
          path="/plan/new"
          element={<WithNav><PlanNew /></WithNav>}
        />
        <Route
          path="/explore"
          element={
            <WithNav>
              <Explore />
            </WithNav>
          }
        />
        <Route
          path="/destination/:slug"
          element={
            <WithNav>
              <Destination />
            </WithNav>
          }
        />
        <Route
          path="*"
          element={
            <WithNav>
              <main className="page-shell">
                <h1>Page unavailable</h1>
                <a className="action mt-4" href="/">
                  Go home
                </a>
              </main>
            </WithNav>
          }
        />
        <Route
          path="/profile"
          element={
            <WithNav>
              <Suspense fallback={<p role="status" className="p-8">Opening profile...</p>}><Profile /></Suspense>
            </WithNav>
          }
        />
      </Routes>
    </BrowserRouter>
  )
}

function HomeEntry({ userId }) {
  const complete=useStore(state=>state.onboardingComplete)
  return complete || rememberedWelcome(userId) ? (
    <WithNav>
      <HomePage />
    </WithNav>
  ) : (
    <Navigate to="/onboarding" replace />
  )
}

function RouteFocus() {
  const {pathname,hash}=useLocation()
  const navigation=useNavigationType()
  const previous=useRef(pathname)
  useEffect(()=>{
    const labels={'/onboarding':'Welcome','/':'Home','/explore':'Explore','/explore/map':'Community map','/trip':'Diary','/ledger':'My trips','/plan/new':'Plan a trip','/profile':'Profile'}
    document.title=(labels[pathname]|| (pathname.startsWith('/trip/')?'Diary details':pathname.startsWith('/destination/')?'Destination':pathname.startsWith('/traveller/')?'Traveller profile':'Tredit'))+' | Tredit'
    if(previous.current===pathname)return
    previous.current=pathname
    if(hash)return
    if(navigation!=='POP')window.scrollTo({top:0,behavior:'instant'})
    document.getElementById('main-content')?.focus({preventScroll:true})
  },[pathname,hash,navigation])
  return null
}

function WithNav({children}) {
  return <>
    <a className="skip-link" href="#main-content">Skip to content</a>
    <SiteHeader/>
    <div id="main-content" tabIndex={-1} className="app-content">{children}</div>
    <BottomNav />
  </>
}
