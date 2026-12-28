import { lazy, Suspense } from 'react'
import ConfirmProvider from './components/common/ConfirmProvider'

const Account = lazy(() => import('./Account.jsx'))
const App = lazy(() => import('./App.jsx'))

export default function DiaryApp() {
  return (
    <Suspense fallback={<main role="status" className="p-8">Opening Tredit…</main>}>
      <ConfirmProvider><Account><App /></Account></ConfirmProvider>
    </Suspense>
  )
}
