export function AccountOpening({onUseOffline}) {
  return <main role="status" className="mx-auto max-w-lg space-y-4 p-8">
    <p>Opening your diary...</p>
    <div aria-hidden="true" className="h-44 animate-pulse rounded-lg bg-surface-container"/>
    {onUseOffline&&<button className="action" onClick={onUseOffline}>Open saved diary offline</button>}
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
