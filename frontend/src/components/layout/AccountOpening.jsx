import { useEffect, useState } from 'react'

export function AccountOpening({onUseOffline, message = 'Opening your diary…'}) {
  const [slow, setSlow] = useState(false)
  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), 6500)
    return () => clearTimeout(timer)
  }, [])
  return <main className="tredit-opening">
    <div role="status">
      <strong>Tredit</strong>
      <p>{message}</p>
      {slow && <p>This is taking longer than usual. Check your connection and try again.</p>}
    </div>
    {onUseOffline && <button onClick={onUseOffline}>Open saved diary offline</button>}
    {slow && <button onClick={() => window.location.reload()}>Reload Tredit</button>}
  </main>
}

export function AccountOpeningError({error,onRetry,onSignOut}) {
  return <main className="p-10 space-y-3">
    <h1 className="text-2xl font-bold">Could not open your diary</h1>
    <p role="alert">{error}</p>
    <div className="flex flex-wrap gap-2">
      <button className="action" onClick={onRetry}>Retry</button>
      {onSignOut&&<button className="action" onClick={onSignOut}>Sign out</button>}
    </div>
  </main>
}
