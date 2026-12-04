import { ClerkProvider, SignIn, useAuth, useUser } from '@clerk/react'
import { useEffect } from 'react'
import { useStore } from './store/useStore'

function Session({ children }) {
  const { isLoaded, isSignedIn, userId } = useAuth()
  const { user } = useUser()
  const open = useStore((s) => s.open)
  const reset = useStore((s) => s.reset)
  const ready = useStore((s) => s.ready && s.user?.id === userId)
  const error = useStore((s) => s.error)
  const notice = useStore((s) => s.notice)
  const name = user?.fullName || user?.username || 'Traveller'
  const avatarUrl = user?.imageUrl
  useEffect(() => {
    if (userId) open({ id: userId, name, avatarUrl })
    return reset
  }, [userId, name, avatarUrl, open, reset])
  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => useStore.setState({ notice: '' }), 5500)
    return () => clearTimeout(timer)
  }, [notice])
  if (isLoaded && !isSignedIn)
    return (
      <main className="grid min-h-screen place-content-center gap-5 px-4">
        <h1 className="text-3xl font-display font-bold">Your Tredit diary</h1>
        <SignIn routing="hash" />
      </main>
    )
  if (error)
    return (
      <main className="p-10">
        <p role="alert">{error}</p>
        <button
          onClick={() => open({ id: userId, name, avatarUrl })}
          className="text-primary underline"
        >
          Retry
        </button>
      </main>
    )
  if (!ready)
    return (
      <main role="status" className="mx-auto max-w-lg space-y-4 p-8">
        <p>Opening your diary…</p>
        <div className="h-44 animate-pulse rounded-lg bg-surface-container" />
      </main>
    )
  return (
    <>
      {children}
      {notice && (
        <div
          role="status"
          className="fixed bottom-28 left-1/2 z-[1200] w-max max-w-[90vw] -translate-x-1/2 rounded-md bg-on-surface px-5 py-3 text-white shadow-lg"
        >
          {notice}
        </div>
      )}
    </>
  )
}

export default function Account({ children }) {
  const key = import.meta.env.VITE_CLERK_PUBLISHABLE_KEY
  if (!key)
    return (
      <main className="mx-auto max-w-lg px-6 py-16">
        <h1 className="text-3xl font-bold">Connect Tredit to Clerk</h1>
        <p className="mt-4">
          Set VITE_CLERK_PUBLISHABLE_KEY in the frontend environment and restart the app to enable
          sign-in.
        </p>
      </main>
    )
  return (
    <ClerkProvider publishableKey={key}>
      <Session>{children}</Session>
    </ClerkProvider>
  )
}
