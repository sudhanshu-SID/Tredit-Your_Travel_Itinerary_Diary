import { lazy, Suspense } from 'react'
import { AccountOpening } from './components/layout/AccountOpening'
import ConfirmProvider from './components/common/ConfirmProvider'

const Account = lazy(() => import('./Account.jsx'))
const App = lazy(() => import('./App.jsx'))

export default function DiaryApp() {
  return (
    <Suspense fallback={<AccountOpening message="Opening Tredit…"/>}>
      <ConfirmProvider><Account><App /></Account></ConfirmProvider>
    </Suspense>
  )
}
