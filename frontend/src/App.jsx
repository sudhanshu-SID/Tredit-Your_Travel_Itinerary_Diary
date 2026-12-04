import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import BottomNav from './components/layout/BottomNav'
import { useStore } from './store/useStore'
import HomePage from './pages/Home/HomePage'
import Onboarding from './pages/Onboarding/Onboarding'
import TripDetail from './pages/TripDetail/TripDetail'
import Ledger from './pages/Ledger/Ledger'
import { lazy, Suspense } from 'react'
const ActiveTrip = lazy(() => import('./pages/Trip/Trip'))
import Explore from './pages/Explore/Explore'
import Destination from './pages/Destination/Destination'
import Profile from './pages/Profile/Profile'

export default function App() {
  const userId = useStore((state) => state.user.id)
  return (
    <BrowserRouter>
      <Routes>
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
              <Profile />
            </WithNav>
          }
        />
      </Routes>
    </BrowserRouter>
  )
}

function HomeEntry({ userId }) {
  return localStorage.getItem('tredit-welcome-' + userId) ? (
    <WithNav>
      <HomePage />
    </WithNav>
  ) : (
    <Navigate to="/onboarding" replace />
  )
}

function WithNav({ children }) {
  return (
    <>
      {children}
      <BottomNav />
    </>
  )
}
